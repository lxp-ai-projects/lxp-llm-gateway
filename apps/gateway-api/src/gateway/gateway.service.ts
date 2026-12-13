import {
  BadRequestException,
  BadGatewayException,
  HttpException,
  Injectable,
  NotImplementedException,
} from '@nestjs/common';
import type { ProviderId } from '@lxp/domain';
import type {
  GatewayChatReasoningRequest,
  GatewayChatRequest,
  GatewayChatResponse,
} from '@lxp/contracts';
import {
  ProviderHttpError,
  type ProviderExecutionContext,
  type ProviderModel,
} from '@lxp/provider-sdk';
import {
  lookupNativeChatReasoningCapability,
  resolveChatReasoningCapability,
  validateChatReasoningRequest,
} from '@lxp/model-family-capabilities';

import type {
  GatewayAuthContext,
  GatewayIntegrationClientAuthContext,
} from '../auth/auth.types';
import type { GatewayChatRequestDto } from './dto/gateway-chat-request.dto';
import { GatewayAuditService } from './gateway-audit.service';
import { GatewayTelemetryService } from './gateway-telemetry.service';
import type { ListModelsQueryDto } from './dto/list-models-query.dto';
import {
  ProviderCredentialService,
  ProviderCredentialUnavailableException,
} from './provider-credential.service';
import { IntegrationClientScopeService } from './integration-client-scope.service';
import {
  ModelAccessLimitException,
  ModelAccessPolicyException,
  TenantModelAccessRuleService,
} from './tenant-model-access-rule.service';
import {
  TenantPolicyLimitException,
  TenantPolicyService,
} from './tenant-policy.service';
import { ProviderRegistryService } from './provider-registry.service';
import { TenantProviderConfigurationService } from './tenant-provider-configuration.service';
import { TenantRlsService } from '../persistence/tenant-rls.service';
import type { UsageEventCredentialScopeUsed } from '../persistence/entities/usage-event.entity';

type MessageSummary = {
  messageCount?: number;
  messageCharacters?: number;
};

export type GatewayChatStreamSession = {
  requestId: string;
  providerId: string;
  model: string;
  startedAt: number;
  messageSummary: MessageSummary;
  credentialScopeUsed: UsageEventCredentialScopeUsed;
  stream: ReadableStream<Uint8Array>;
};

@Injectable()
export class GatewayService {
  constructor(
    private readonly gatewayAuditService: GatewayAuditService,
    private readonly gatewayTelemetryService: GatewayTelemetryService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerCredentialService: ProviderCredentialService,
    private readonly integrationClientScopeService: IntegrationClientScopeService,
    private readonly tenantModelAccessRuleService: TenantModelAccessRuleService,
    private readonly tenantProviderConfigurationService: TenantProviderConfigurationService,
    private readonly tenantRlsService: TenantRlsService,
    private readonly tenantPolicyService?: TenantPolicyService,
  ) {}

  async listModels(query: ListModelsQueryDto, authContext: GatewayAuthContext) {
    this.integrationClientScopeService.assertScope(authContext, 'models:list');
    const providerId = this.resolveProviderId(query.providerId, authContext);
    await this.tenantProviderConfigurationService.assertProviderEnabled(
      authContext.activeTenantId,
      providerId,
    );
    const provider = this.providerRegistry.getProvider(providerId);
    const requestId = crypto.randomUUID();

    if (!provider.listModels) {
      throw new NotImplementedException(
        `Provider ${provider.providerId} does not expose a model listing.`,
      );
    }

    try {
      const { providerAccess, credentialScopeUsed } =
        await this.providerCredentialService.resolveProviderAccessWithSource(
          authContext,
          provider.providerId,
        );

      const listedModels = await provider.listModels({
        requestId,
        userId: authContext.userId,
        tenantId: authContext.activeTenantId,
        providerAccess,
        metadata: { refreshDiscovery: query.refresh === 'true', credentialScopeUsed },
      });
      const models = this.projectReasoningCapabilities(
        provider.providerId,
        listedModels,
      );
      const filteredModels =
        await this.tenantModelAccessRuleService.filterDiscoveredModels(
          authContext.activeTenantId,
          provider.providerId,
          models,
        );

      return {
        providerId: provider.providerId,
        models: filteredModels.filter((model) =>
          (!query.inputModality || model.discovery?.inputModalities?.includes(query.inputModality)) &&
          (!query.outputModality || model.discovery?.outputModalities?.includes(query.outputModality)) &&
          (!query.operation || model.discovery?.supportedOperations?.includes(query.operation))),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw this.toBadGatewayException(error);
    }
  }

  async chat(
    request: GatewayChatRequestDto,
    authContext: GatewayAuthContext,
  ): Promise<GatewayChatResponse> {
    this.integrationClientScopeService.assertScope(
      authContext,
      'chat:completion',
    );
    return this.executeControlledChat(request, authContext, '/api/v1/chat');
  }

  async evaluateProfileChat(
    request: GatewayChatRequest,
    authContext: GatewayIntegrationClientAuthContext,
    signal?: AbortSignal,
  ): Promise<GatewayChatResponse> {
    return this.executeControlledChat(
      request,
      authContext,
      '/api/v1/evaluations',
      signal,
    );
  }

  private async executeControlledChat(
    request: GatewayChatRequest,
    authContext: GatewayIntegrationClientAuthContext,
    route: string,
    signal?: AbortSignal,
  ): Promise<GatewayChatResponse> {
    const providerId = this.resolveProviderId(request.providerId, authContext);
    const configuration =
      await this.tenantProviderConfigurationService.assertProviderEnabled(
        authContext.activeTenantId,
        providerId,
      );
    const model = this.tenantProviderConfigurationService.resolveTextModel(
      request.model,
      providerId,
      authContext,
      configuration,
    );
    this.canonicalizeLegacyReasoning(request, providerId);
    const provider = this.providerRegistry.getProvider(providerId);
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();

    if (!request.messages.length) {
      throw new BadRequestException('At least one message is required.');
    }

    const messageSummary = this.gatewayAuditService.summarizeMessages(
      request.messages,
    );
    const auditBase = {
      requestId,
      providerId: provider.providerId,
      model,
      principalKind: this.principalKind(authContext),
      integrationClientId: authContext.integrationClientId ?? null,
      apiKeyId: authContext.integrationClientKeyId ?? null,
      resolvedUserUuid: authContext.userUuid,
      userFingerprint: this.gatewayAuditService.fingerprint(
        authContext.emailHash,
      ),
      identitySource: authContext.identitySource,
      tenantId: authContext.activeTenantId,
      tenantSlug: authContext.activeTenantSlug,
      stream: false,
      ...messageSummary,
    };
    this.gatewayAuditService.logStarted(auditBase);

    try {
      const { modelAccessRule, tenantPolicy } =
        await this.tenantRlsService.withTenantLockContext(
          authContext.activeTenantId,
          async (manager) => {
            const resolvedModelAccessRule =
              await this.tenantModelAccessRuleService.assertTextModelAllowed(
                authContext.activeTenantId,
                providerId,
                model,
              );
            const resolvedTenantPolicy =
              await this.tenantPolicyService?.assertTextRequestAllowed(
                {
                  tenantId: authContext.activeTenantId,
                  providerId,
                  model,
                },
                manager,
              );

            return {
              modelAccessRule: resolvedModelAccessRule,
              tenantPolicy: resolvedTenantPolicy,
            };
          },
        );
      const { providerAccess, credentialScopeUsed } =
        await this.providerCredentialService.resolveProviderAccessWithSource(
          authContext,
          provider.providerId,
        );
      if (request.reasoning) {
        const nativeCapability = lookupNativeChatReasoningCapability(
          providerId,
          model,
        );
        let effectiveCapability = nativeCapability;
        if (
          provider.listModels &&
          (!effectiveCapability ||
            providerId === 'openrouter' ||
            providerId === 'nanogpt' ||
            providerId === 'ollama')
        ) {
          const models = this.projectReasoningCapabilities(
            providerId,
            await provider.listModels({
              requestId,
              userId: this.providerPrincipalId(authContext),
              tenantId: authContext.activeTenantId,
              providerAccess,
              metadata: { credentialScopeUsed },
              signal,
            }),
          );
          effectiveCapability = models.find((entry) => entry.id === model)
            ?.capabilities?.reasoning;
        }
        try {
          validateChatReasoningRequest(
            request.reasoning,
            effectiveCapability,
            `${providerId}/${model}`,
          );
        } catch (error) {
          throw new BadRequestException(
            error instanceof Error
              ? error.message
              : 'Invalid reasoning request.',
          );
        }
      }
      await this.assertMaxInputTokensIfSupported({
        request: {
          ...request,
          providerId,
          model,
        },
        authContext,
        provider,
        providerAccess,
        providerId,
        model,
        tenantPolicyMaxInputTokens: tenantPolicy?.maxInputTokens ?? null,
        ruleMaxInputTokens: modelAccessRule?.maxInputTokens ?? null,
        signal,
      });
      await this.tenantRlsService.withTenantLockContext(
        authContext.activeTenantId,
        async (manager) => {
          await this.gatewayTelemetryService.reserveChatUsageEvent(
            {
              authContext,
              requestId,
              providerId: provider.providerId,
              model,
              route,
              stream: false,
              messageSummary,
            },
            manager,
          );
        },
      );

      const response = await provider.chat(
        {
          ...request,
          providerId,
          model,
        },
        {
          requestId,
          userId: this.providerPrincipalId(authContext),
          providerAccess,
          signal,
        },
      );
      signal?.throwIfAborted();

      this.gatewayAuditService.logSucceeded({
        ...auditBase,
        durationMs: Date.now() - startedAt,
        outcome: 'success',
      });
      await this.recordTelemetrySafely(() =>
        this.gatewayTelemetryService.recordChatSuccess({
          authContext,
          requestId,
          providerId: provider.providerId,
          model,
          route,
          latencyMs: Date.now() - startedAt,
          stream: false,
          messageSummary,
          credentialScopeUsed,
          response,
        }),
      );

      return response;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown gateway error.';
      if (error instanceof ModelAccessPolicyException) {
        await this.recordTelemetrySafely(() =>
          this.gatewayTelemetryService.recordBlockedByPolicy({
            authContext,
            requestId,
            providerId: provider.providerId,
            model,
            operation: this.usageOperation(route),
            capability: 'text',
            route,
            latencyMs: Date.now() - startedAt,
            error: errorMessage,
            errorCode: 'model_access_denied',
            metadata: {
              stream: false,
            },
          }),
        );
        throw error;
      }
      if (error instanceof TenantPolicyLimitException) {
        await this.recordTelemetrySafely(() =>
          this.gatewayTelemetryService.recordBlockedByQuota({
            authContext,
            requestId,
            providerId: provider.providerId,
            model,
            operation: this.usageOperation(route),
            capability: 'text',
            route,
            latencyMs: Date.now() - startedAt,
            error: errorMessage,
            errorCode: error.errorCode,
            metadata: {
              stream: false,
              ...(error.metadata ?? {}),
            },
          }),
        );
        throw error;
      }
      this.gatewayAuditService.logFailed({
        ...auditBase,
        durationMs: Date.now() - startedAt,
        outcome: 'failure',
        error: errorMessage,
      });
      await this.recordTelemetrySafely(() =>
        this.gatewayTelemetryService.recordChatFailure({
          authContext,
          requestId,
          providerId: provider.providerId,
          model,
          route,
          latencyMs: Date.now() - startedAt,
          stream: false,
          messageSummary,
          errorCode: 'gateway_error',
          error: errorMessage,
        }),
      );
      if (error instanceof HttpException) {
        throw error;
      }

      throw this.toBadGatewayException(error);
    }
  }

  private projectReasoningCapabilities(
    providerId: ProviderId,
    models: ProviderModel[],
  ): ProviderModel[] {
    return models.map((model) => {
      const reasoning = resolveChatReasoningCapability(
        providerId,
        model.id,
        model.capabilities?.reasoning,
      );
      if (!reasoning) return model;
      return {
        ...model,
        capabilities: { ...model.capabilities, reasoning },
      };
    });
  }

  async chatStream(
    request: GatewayChatRequestDto,
    authContext: GatewayAuthContext,
  ): Promise<GatewayChatStreamSession> {
    this.integrationClientScopeService.assertScope(
      authContext,
      'chat:completion',
    );
    const providerId = this.resolveProviderId(request.providerId, authContext);
    const configuration =
      await this.tenantProviderConfigurationService.assertProviderEnabled(
        authContext.activeTenantId,
        providerId,
      );
    const model = this.tenantProviderConfigurationService.resolveTextModel(
      request.model,
      providerId,
      authContext,
      configuration,
    );
    this.canonicalizeLegacyReasoning(request, providerId);
    const provider = this.providerRegistry.getProvider(providerId);
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();

    if (!request.messages.length) {
      throw new BadRequestException('At least one message is required.');
    }

    if (!provider.supportsStreaming() || !provider.chatStream) {
      throw new NotImplementedException(
        `Provider ${provider.providerId} does not support streaming.`,
      );
    }

    const messageSummary = this.gatewayAuditService.summarizeMessages(
      request.messages,
    );
    const auditBase = {
      requestId,
      providerId: provider.providerId,
      model,
      resolvedUserUuid: authContext.userUuid,
      userFingerprint: this.gatewayAuditService.fingerprint(
        authContext.emailHash,
      ),
      identitySource: authContext.identitySource,
      tenantId: authContext.activeTenantId,
      tenantSlug: authContext.activeTenantSlug,
      stream: true,
      ...messageSummary,
    };
    this.gatewayAuditService.logStarted(auditBase);

    try {
      const { modelAccessRule, tenantPolicy } =
        await this.tenantRlsService.withTenantLockContext(
          authContext.activeTenantId,
          async (manager) => {
            const resolvedModelAccessRule =
              await this.tenantModelAccessRuleService.assertTextModelAllowed(
                authContext.activeTenantId,
                providerId,
                model,
              );
            const resolvedTenantPolicy =
              await this.tenantPolicyService?.assertTextRequestAllowed(
                {
                  tenantId: authContext.activeTenantId,
                  providerId,
                  model,
                },
                manager,
              );

            return {
              modelAccessRule: resolvedModelAccessRule,
              tenantPolicy: resolvedTenantPolicy,
            };
          },
        );
      const { providerAccess, credentialScopeUsed } =
        await this.providerCredentialService.resolveProviderAccessWithSource(
          authContext,
          provider.providerId,
        );
      if (request.reasoning) {
        let effectiveCapability = lookupNativeChatReasoningCapability(
          providerId,
          model,
        );
        if (
          provider.listModels &&
          (!effectiveCapability ||
            providerId === 'openrouter' ||
            providerId === 'nanogpt' ||
            providerId === 'ollama')
        ) {
          const models = this.projectReasoningCapabilities(
            providerId,
            await provider.listModels({
              requestId,
              userId: this.providerPrincipalId(authContext),
              tenantId: authContext.activeTenantId,
              providerAccess,
              metadata: { credentialScopeUsed },
            }),
          );
          effectiveCapability = models.find((entry) => entry.id === model)
            ?.capabilities?.reasoning;
        }
        try {
          validateChatReasoningRequest(
            request.reasoning,
            effectiveCapability,
            `${providerId}/${model}`,
          );
        } catch (error) {
          throw new BadRequestException(
            error instanceof Error
              ? error.message
              : 'Invalid reasoning request.',
          );
        }
      }
      await this.assertMaxInputTokensIfSupported({
        request: {
          ...request,
          providerId,
          model,
        },
        authContext,
        provider,
        providerAccess,
        providerId,
        model,
        tenantPolicyMaxInputTokens: tenantPolicy?.maxInputTokens ?? null,
        ruleMaxInputTokens: modelAccessRule?.maxInputTokens ?? null,
      });
      await this.tenantRlsService.withTenantLockContext(
        authContext.activeTenantId,
        async (manager) => {
          await this.gatewayTelemetryService.reserveChatUsageEvent(
            {
              authContext,
              requestId,
              providerId: provider.providerId,
              model,
              route: '/api/v1/chat',
              stream: true,
              messageSummary,
            },
            manager,
          );
        },
      );

      const stream = await provider.chatStream(
        {
          ...request,
          providerId,
          model,
        },
        {
          requestId,
          userId: authContext.userId,
          providerAccess,
        },
      );

      return {
        requestId,
        providerId: provider.providerId,
        model,
        startedAt,
        messageSummary,
        credentialScopeUsed,
        stream,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown gateway error.';
      if (error instanceof ModelAccessPolicyException) {
        await this.recordTelemetrySafely(() =>
          this.gatewayTelemetryService.recordBlockedByPolicy({
            authContext,
            requestId,
            providerId: provider.providerId,
            model,
            operation: 'chat',
            capability: 'text',
            route: '/api/v1/chat',
            latencyMs: Date.now() - startedAt,
            error: errorMessage,
            errorCode: 'model_access_denied',
            metadata: {
              stream: true,
            },
          }),
        );
        throw error;
      }
      if (error instanceof TenantPolicyLimitException) {
        await this.recordTelemetrySafely(() =>
          this.gatewayTelemetryService.recordBlockedByQuota({
            authContext,
            requestId,
            providerId: provider.providerId,
            model,
            operation: 'chat',
            capability: 'text',
            route: '/api/v1/chat',
            latencyMs: Date.now() - startedAt,
            error: errorMessage,
            errorCode: error.errorCode,
            metadata: {
              stream: true,
              ...(error.metadata ?? {}),
            },
          }),
        );
        throw error;
      }
      this.gatewayAuditService.logFailed({
        ...auditBase,
        durationMs: Date.now() - startedAt,
        outcome: 'failure',
        error: errorMessage,
      });
      await this.recordTelemetrySafely(() =>
        this.gatewayTelemetryService.recordChatFailure({
          authContext,
          requestId,
          providerId: provider.providerId,
          model,
          route: '/api/v1/chat',
          latencyMs: Date.now() - startedAt,
          stream: true,
          messageSummary,
          errorCode: 'gateway_error',
          error: errorMessage,
        }),
      );
      if (error instanceof HttpException) {
        throw error;
      }

      throw this.toBadGatewayException(error);
    }
  }

  async recordChatStreamSuccess(
    authContext: GatewayAuthContext,
    session: Pick<
      GatewayChatStreamSession,
      | 'requestId'
      | 'providerId'
      | 'model'
      | 'startedAt'
      | 'messageSummary'
      | 'credentialScopeUsed'
    >,
    response: GatewayChatResponse,
  ): Promise<void> {
    this.gatewayAuditService.logSucceeded({
      requestId: session.requestId,
      providerId: session.providerId,
      model: session.model,
      resolvedUserUuid: authContext.userUuid,
      userFingerprint: this.gatewayAuditService.fingerprint(
        authContext.emailHash,
      ),
      identitySource: authContext.identitySource,
      tenantId: authContext.activeTenantId,
      tenantSlug: authContext.activeTenantSlug,
      stream: true,
      messageCount: session.messageSummary.messageCount ?? 0,
      messageCharacters: session.messageSummary.messageCharacters ?? 0,
      durationMs: Date.now() - session.startedAt,
      outcome: 'success',
    });

    await this.recordTelemetrySafely(() =>
      this.gatewayTelemetryService.recordChatSuccess({
        authContext,
        requestId: session.requestId,
        providerId: session.providerId,
        model: session.model,
        route: '/api/v1/chat',
        latencyMs: Date.now() - session.startedAt,
        stream: true,
        messageSummary: session.messageSummary,
        credentialScopeUsed: session.credentialScopeUsed,
        response,
      }),
    );
  }

  async recordChatStreamFailure(
    authContext: GatewayAuthContext,
    session: Pick<
      GatewayChatStreamSession,
      | 'requestId'
      | 'providerId'
      | 'model'
      | 'startedAt'
      | 'messageSummary'
      | 'credentialScopeUsed'
    >,
    errorMessage: string,
  ): Promise<void> {
    this.gatewayAuditService.logFailed({
      requestId: session.requestId,
      providerId: session.providerId,
      model: session.model,
      resolvedUserUuid: authContext.userUuid,
      userFingerprint: this.gatewayAuditService.fingerprint(
        authContext.emailHash,
      ),
      identitySource: authContext.identitySource,
      tenantId: authContext.activeTenantId,
      tenantSlug: authContext.activeTenantSlug,
      stream: true,
      messageCount: session.messageSummary.messageCount ?? 0,
      messageCharacters: session.messageSummary.messageCharacters ?? 0,
      durationMs: Date.now() - session.startedAt,
      outcome: 'failure',
      error: errorMessage,
    });

    await this.recordTelemetrySafely(() =>
      this.gatewayTelemetryService.recordChatFailure({
        authContext,
        requestId: session.requestId,
        providerId: session.providerId,
        model: session.model,
        route: '/api/v1/chat',
        latencyMs: Date.now() - session.startedAt,
        stream: true,
        messageSummary: session.messageSummary,
        credentialScopeUsed: session.credentialScopeUsed,
        error: errorMessage,
      }),
    );
  }

  private resolveProviderId(
    requestedProviderId: ProviderId | undefined,
    authContext: GatewayIntegrationClientAuthContext,
  ): ProviderId {
    if (requestedProviderId) {
      return requestedProviderId;
    }

    if (authContext.defaultProviderId) {
      return authContext.defaultProviderId;
    }

    throw new BadRequestException(
      'No provider was supplied and no default provider is configured for the authenticated user.',
    );
  }

  private canonicalizeLegacyReasoning(
    request: GatewayChatRequest,
    providerId: ProviderId,
  ): void {
    if (request.reasoning) {
      request.providerOptions = undefined;
      return;
    }

    const options = request.providerOptions;
    let reasoning: GatewayChatReasoningRequest | undefined;
    if (providerId === 'anthropic' && options?.anthropic?.extendedThinking) {
      const thinking = options.anthropic.extendedThinking;
      reasoning =
        thinking.mode === 'disabled'
          ? { enabled: false }
          : thinking.mode === 'adaptive'
            ? { enabled: true }
            : { budgetTokens: thinking.budgetTokens };
    } else if (providerId === 'zai' && options?.zai?.thinking) {
      reasoning = {
        enabled: options.zai.thinking.type === 'enabled',
        ...(options.zai.thinking.clearThinking === false
          ? { preserveReasoning: true }
          : {}),
      };
    } else if (providerId === 'ollama' && options?.ollama?.thinking) {
      reasoning = { enabled: options.ollama.thinking.enabled };
    } else if (providerId === 'openrouter' && options?.openrouter?.reasoning) {
      const routeReasoning = options.openrouter.reasoning;
      reasoning = {
        ...(routeReasoning.effort === 'none'
          ? { enabled: false }
          : routeReasoning.effort
            ? { effort: routeReasoning.effort }
            : {}),
        ...(typeof routeReasoning.enabled === 'boolean'
          ? { enabled: routeReasoning.enabled }
          : {}),
        ...(routeReasoning.maxTokens !== undefined
          ? { budgetTokens: routeReasoning.maxTokens }
          : {}),
        ...(typeof routeReasoning.exclude === 'boolean'
          ? { includeOutput: !routeReasoning.exclude }
          : {}),
      };
    } else if (providerId === 'nanogpt' && options?.nanogpt?.reasoning) {
      reasoning =
        options.nanogpt.reasoning.effort === 'none'
          ? { enabled: false }
          : { effort: options.nanogpt.reasoning.effort };
    } else if (providerId === 'openai' && options?.openai?.reasoning) {
      reasoning =
        options.openai.reasoning.effort === 'none'
          ? { enabled: false }
          : { effort: options.openai.reasoning.effort };
    } else if (providerId === 'xai' && options?.xai?.reasoning) {
      reasoning =
        options.xai.reasoning.effort === 'none'
          ? { enabled: false }
          : { effort: options.xai.reasoning.effort };
    }

    if (reasoning) {
      request.reasoning = reasoning;
      request.providerOptions = undefined;
    }
  }

  private async assertMaxInputTokensIfSupported(params: {
    request: GatewayChatRequestDto;
    authContext: GatewayIntegrationClientAuthContext;
    provider: ReturnType<ProviderRegistryService['getProvider']>;
    providerAccess: ProviderExecutionContext['providerAccess'];
    providerId: ProviderId;
    model: string;
    tenantPolicyMaxInputTokens: number | null;
    ruleMaxInputTokens: number | null;
    signal?: AbortSignal;
  }): Promise<void> {
    const maxInputTokens = this.resolveEffectiveMaxInputTokens([
      params.tenantPolicyMaxInputTokens,
      params.ruleMaxInputTokens,
    ]);

    if (
      maxInputTokens === null ||
      maxInputTokens === undefined ||
      !params.provider.countTextTokens
    ) {
      return;
    }

    const tokenCount = await params.provider.countTextTokens(
      {
        ...params.request,
        providerId: params.providerId,
        model: params.model,
      },
      {
        requestId: crypto.randomUUID(),
        userId: this.providerPrincipalId(params.authContext),
        providerAccess: params.providerAccess,
        signal: params.signal,
      },
    );

    if (tokenCount.inputTokens > maxInputTokens) {
      throw new ModelAccessLimitException(
        `Text requests for ${params.providerId}/${params.model} cannot exceed ${maxInputTokens} input token(s) for this tenant.`,
      );
    }
  }

  private principalKind(
    authContext: GatewayIntegrationClientAuthContext,
  ): 'USER' | 'SERVICE' {
    return authContext.identitySource === 'integration-client-service'
      ? 'SERVICE'
      : 'USER';
  }

  private providerPrincipalId(
    authContext: GatewayIntegrationClientAuthContext,
  ): string {
    return authContext.userId ?? `service:${authContext.integrationClientId}`;
  }

  private usageOperation(route: string): 'chat' | 'evaluation' {
    return route === '/api/v1/evaluations' ? 'evaluation' : 'chat';
  }

  private resolveEffectiveMaxInputTokens(
    candidates: Array<number | null | undefined>,
  ): number | null {
    const numericCandidates = candidates.filter(
      (candidate): candidate is number =>
        typeof candidate === 'number' && Number.isFinite(candidate),
    );

    if (!numericCandidates.length) {
      return null;
    }

    return Math.min(...numericCandidates);
  }

  private async recordTelemetrySafely(
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (error) {
      console.warn('Gateway telemetry write failed.', error);
    }
  }

  private toBadGatewayException(error: unknown): BadGatewayException {
    if (error instanceof ProviderHttpError) {
      return new BadGatewayException({
        statusCode: 502,
        code: 'provider_request_failed',
        message: error.message,
        ...(error.providerMetadata
          ? { providerMetadata: error.providerMetadata }
          : {}),
      });
    }

    return new BadGatewayException(
      error instanceof Error ? error.message : 'Unknown gateway error.',
    );
  }

  async getEvaluationReadiness(
    providerId: ProviderId,
    model: string,
    authContext: GatewayIntegrationClientAuthContext,
  ) {
    const readiness = {
      profileConfigured: true,
      providerId,
      model,
      tenantProviderEnabled: false,
      modelAllowed: false,
      credentialPath: null as 'tenant' | 'platform' | null,
      ready: false,
      reason: null as string | null,
    };
    try {
      await this.tenantProviderConfigurationService.assertProviderEnabled(
        authContext.activeTenantId,
        providerId,
      );
      readiness.tenantProviderEnabled = true;
    } catch {
      return { ...readiness, reason: 'tenant_provider_disabled' };
    }
    try {
      await this.tenantModelAccessRuleService.assertTextModelAllowed(
        authContext.activeTenantId,
        providerId,
        model,
      );
      readiness.modelAllowed = true;
    } catch (error) {
      if (error instanceof ModelAccessPolicyException) {
        return { ...readiness, reason: 'model_not_allowed' };
      }
      throw error;
    }
    try {
      const credential =
        await this.providerCredentialService.resolveProviderAccessWithSource(
          authContext,
          providerId,
        );
      readiness.credentialPath =
        credential.credentialScopeUsed === 'platform' ? 'platform' : 'tenant';
      return { ...readiness, ready: true };
    } catch (error) {
      if (error instanceof ProviderCredentialUnavailableException) {
        return { ...readiness, reason: 'provider_credential_unavailable' };
      }
      throw error;
    }
  }
}
