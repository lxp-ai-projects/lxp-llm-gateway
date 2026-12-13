import type {
  IntegrationClientScope,
  ModelFamilyProfile,
  UnsupportedFeatureReason,
} from '@lxp/domain';
export type {
  GatewayChatProviderOptions,
  GatewayChatReasoningRequest,
  GatewayReasoningEffort,
  GatewayVideoRetryRequest,
} from '@lxp/contracts';
import type {
  GatewayChatProviderOptions,
  GatewayVideoRetryRequest,
} from '@lxp/contracts';

export type RuntimeConfig = {
  registrationEnabled: boolean;
  verificationChannels: Array<'email'>;
  tenant?: { slug: string; displayName: string } | null;
  forgotPasswordEnabled: boolean;
  gatewayOnline: boolean;
  supportedProviders: Array<{ providerId: string; displayName: string }>;
};

export type AdminTenantRegistrationSettings = {
  tenantId: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminRegistrationEmailReadiness = {
  tenantRegistrationEnabled: boolean;
  globalRegistrationEnabled: boolean;
  provider: 'smtp' | 'mailersend';
  status: 'ready' | 'not_ready' | 'disabled';
  fromEmail: string | null;
};

export type AdminTenantPublicHost = {
  id: string;
  tenantId: string;
  hostname: string;
  isPrimary: boolean;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SessionTenantSummary = {
  id: string;
  slug: string;
  displayName: string;
  roles: string[];
  isDirectMember: boolean;
};

export type SessionUser = {
  userUuid: string;
  email: string;
  displayName: string;
  status: string;
  activeTenantId: string;
  activeTenantSlug: string;
  roles: string[];
  globalRoles: string[];
  availableTenants?: SessionTenantSummary[];
};

export type UpdateProfileInput = {
  displayName?: string;
};

export type ChangeOwnPasswordInput = {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
};

export type GatewayChatMessage = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  reasoningContent?: string;
  reasoningDetails?: unknown;
};

export type GatewayChatResponse = {
  requestId: string;
  providerId: string;
  model: string;
  message: {
    role: 'assistant';
    content: string;
    reasoning?: string;
    reasoningDetails?: unknown;
  };
  finishReason?: string | null;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    reasoningTokens?: number;
  };
};

export type GatewayChatStreamChunk = {
  requestId?: string;
  reasoningDelta?: string;
  reasoningDetailsDelta?: unknown;
  contentDelta?: string;
  finishReason?: string | null;
};

export type GatewayChatStreamResult = {
  requestId?: string;
  receivedReasoning: boolean;
  receivedContent: boolean;
  finishReason?: string | null;
};

export type GatewayImageReference =
  | {
      type: 'image_url';
      url: string;
    }
  | {
      type: 'data_url';
      url: string;
      mimeType?: string;
    }
  | {
      type: 'asset';
      assetId: string;
    };

export type GatewayVideoReference = GatewayImageReference;

export type GatewayVideoFrameImageReference = {
  image: GatewayVideoReference;
  frameType: 'first_frame' | 'last_frame';
};

export type GatewayVideoOutput = {
  assetId?: string;
  contentUrl?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  byteSize?: number;
  saved?: boolean;
  providerMetadata?: Record<string, unknown>;
};

export type GatewayVideoAssetSaveRequest = {
  saved: boolean;
};

export type GatewayVideoAssetSaveResponse = {
  asset: GatewayVideoOutput;
};

export type GatewayVideoGenerationJob = {
  canCancel?: boolean;
  id: string;
  requestId: string;
  providerId: string;
  model: string;
  prompt: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  failedAt?: string;
  cancelledAt?: string;
  durationMs?: number;
  error?: string;
  request?: GatewayVideoRetryRequest;
  outputs: GatewayVideoOutput[];
  providerMetadata?: Record<string, unknown>;
};

export type VideoAspectRatioOption = {
  value: string;
  label: string;
  useCase?: string;
};

export type VideoResolutionOption = {
  value: string;
  label: string;
};

export type VideoSizeOption = {
  value: string;
  label: string;
};

export type VideoDurationOption = {
  value: number;
  label: string;
  description?: string;
};

export type VideoModelSummary = {
  id: string;
  displayName: string;
  family?: ModelFamilyProfile;
  capabilities?: {
    supportsStreaming?: boolean;
    supportsVideoGeneration?: boolean;
    requiresPaidAccess?: boolean;
    supportedVideoAspectRatios?: VideoAspectRatioOption[];
    supportedVideoResolutions?: VideoResolutionOption[];
    supportedVideoSizes?: VideoSizeOption[];
    supportedVideoDurations?: VideoDurationOption[];
    supportedVideoFrameTypes?: Array<'first_frame' | 'last_frame'>;
    supportsVideoReferenceImages?: boolean;
    singleImageInheritsAspectRatio?: boolean;
    multiImageLimits?: { resolutions: string[]; maxDurationSeconds: number };
    supportsVideoAudioGeneration?: boolean;
    allowedVideoProviderParameters?: string[];
    maxGeneratedVideosPerRequest?: number;
    maxReferenceImagesPerRequest?: number;
    videoDefaults?: {
      durationSeconds?: number;
      aspectRatio?: string;
      resolution?: string;
      size?: string;
      generateAudio?: boolean;
      videoCount?: number;
    };
    pricingSkus?: Record<string, string>;
    capabilityDiagnostics?: UnsupportedFeatureReason[];
    family?: ModelFamilyProfile;
  };
};

export type GatewayVideoCatalogProvider = {
  providerId: string;
  displayName: string;
  defaultModelId: string | null;
  models: VideoModelSummary[];
};

export type GatewayVideoCatalogResponse = {
  providers: GatewayVideoCatalogProvider[];
};

export type GatewayVideoHistoryResponse = {
  items: GatewayVideoGenerationJob[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
};

export type GatewayGeneratedImage = {
  assetId?: string;
  contentUrl?: string;
  url?: string;
  b64Json?: string;
  mimeType?: string;
  revisedPrompt?: string;
  saved?: boolean;
  providerMetadata?: Record<string, unknown>;
};

export type GatewayImageGenerationResponse = {
  jobId?: string;
  requestId: string;
  providerId: string;
  model: string;
  images: GatewayGeneratedImage[];
  providerMetadata?: Record<string, unknown>;
};

export type ImageAspectRatioOption = {
  value: string;
  label: string;
  useCase?: string;
};

export type ImageResolutionOption = {
  value: string;
  label: string;
  requiresExternalStorage?: boolean;
};

export type ImageOutputFormatOption = {
  value: string;
  label: string;
};

export type ImageBackgroundOption = {
  value: string;
  label: string;
};

export type ImageQualityOption = {
  value: string;
  label: string;
};

export type ImageModerationOption = {
  value: string;
  label: string;
  description?: string;
};

export type ImageInputFidelityOption = {
  value: string;
  label: string;
  description?: string;
};

export type ImageOutputCompressionRange = {
  min: number;
  max: number;
  defaultValue?: number;
  step?: number;
};

export type ImageModeCapabilityOptions = {
  supportedImageAspectRatios?: ImageAspectRatioOption[];
  supportedImageResponseFormats?: Array<'url' | 'b64_json'>;
  supportedImageResolutions?: ImageResolutionOption[];
  supportedImageOutputFormats?: ImageOutputFormatOption[];
  supportedImageBackgrounds?: ImageBackgroundOption[];
  supportedImageQualities?: ImageQualityOption[];
  supportedImageModerations?: ImageModerationOption[];
  supportedImageInputFidelities?: ImageInputFidelityOption[];
  imageOutputCompressionRange?: ImageOutputCompressionRange;
  maxGeneratedImagesPerRequest?: number;
  maxReferenceImagesPerRequest?: number;
  imageDefaults?: {
    aspectRatio?: string;
    responseFormat?: 'url' | 'b64_json';
    resolution?: string;
    background?: string;
    quality?: string;
    moderation?: string;
    outputFormat?: string;
    outputCompression?: number;
    inputFidelity?: string;
    imageCount?: number;
  };
};

export type ProviderModelSummary = {
  id: string;
  displayName: string;
  capabilities?: {
    supportsStreaming?: boolean;
    supportsImageGeneration?: boolean;
    supportsImageEditing?: boolean;
    requiresPaidAccess?: boolean;
    supportedImageAspectRatios?: ImageAspectRatioOption[];
    supportedImageResponseFormats?: Array<'url' | 'b64_json'>;
    supportedImageResolutions?: ImageResolutionOption[];
    supportedImageOutputFormats?: ImageOutputFormatOption[];
    supportedImageBackgrounds?: ImageBackgroundOption[];
    supportedImageQualities?: ImageQualityOption[];
    supportedImageModerations?: ImageModerationOption[];
    supportedImageInputFidelities?: ImageInputFidelityOption[];
    imageOutputCompressionRange?: ImageOutputCompressionRange;
    maxGeneratedImagesPerRequest?: number;
    maxReferenceImagesPerRequest?: number;
    imageDefaults?: {
      aspectRatio?: string;
      responseFormat?: 'url' | 'b64_json';
      resolution?: string;
      background?: string;
      quality?: string;
      moderation?: string;
      outputFormat?: string;
      outputCompression?: number;
      inputFidelity?: string;
      imageCount?: number;
    };
    imageGenerationOptions?: ImageModeCapabilityOptions;
    imageEditOptions?: ImageModeCapabilityOptions;
    reasoning?: {
      supported: boolean;
      controls: Array<'adaptive' | 'budget' | 'effort' | 'toggle'>;
      supportedEfforts?: Array<
        'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
      >;
      defaultEffort?:
        | 'none'
        | 'minimal'
        | 'low'
        | 'medium'
        | 'high'
        | 'xhigh'
        | 'max';
      defaultEnabled?: boolean;
      mandatory?: boolean;
      supportsToggle?: boolean;
      disableForbiddenEfforts?: Array<
        'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
      >;
      supportsBudgetTokens?: boolean;
      minimumBudgetTokens?: number;
      supportsOutputExclusion?: boolean;
      outputKind?: 'reasoning-text' | 'summary' | 'opaque-signed' | 'none';
      replayRequirement?:
        | 'none'
        | 'reasoning-content'
        | 'reasoning-details'
        | 'opaque-signature'
        | 'full-assistant-message';
      semantic?:
        | 'reasoning-depth'
        | 'agent-count'
        | 'other-provider-specific-semantic';
      source: {
        kind: 'provider-api' | 'reviewed-registry' | 'route-intersection';
        providerId: string;
        modelId: string;
        url?: string;
        reviewedAt?: string;
      };
    };
  };
};

export type GatewayImageCatalogProvider = {
  providerId: string;
  displayName: string;
  defaultModelId: string | null;
  models: ProviderModelSummary[];
};

export type GatewayImageCatalogResponse = {
  providers: GatewayImageCatalogProvider[];
};

export type GatewayImageAssetSummary = {
  id: string;
  label: string | null;
  mimeType: string | null;
  contentUrl: string;
  sourceType: 'upload' | 'generated';
  saved: boolean;
  createdAt: string;
};

export type GatewayImageAssetListResponse = {
  items: GatewayImageAssetSummary[];
};

export type GatewayImageAssetUpdateRequest = {
  label: string;
};

export type GatewayImageHistoryItem = {
  id: string;
  requestId: string;
  providerId: string;
  model: string;
  prompt: string;
  mode: 'generation' | 'edit';
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  durationMs?: number;
  providerMetadata?: Record<string, unknown>;
  images: Array<
    GatewayImageAssetSummary & {
      revisedPrompt?: string;
      providerMetadata?: Record<string, unknown>;
    }
  >;
};

export type GatewayImageHistoryResponse = {
  items: GatewayImageHistoryItem[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
};

export type ProviderCredentialSummary = {
  id: string;
  userUuid: string | null;
  providerId: string;
  providerDisplayName: string;
  label: string;
  scope: 'tenant' | 'user';
  maskedHint: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
};

export type ProviderSettingsSummary = {
  userUuid: string;
  defaultProviderId: string | null;
  defaultModel: string | null;
  defaultImageProviderId: string | null;
  defaultImageModel: string | null;
  defaultVideoProviderId: string | null;
  defaultVideoModel: string | null;
};

export type AdminUserSummary = {
  userUuid: string;
  tenantId: string;
  displayName: string;
  email: string;
  status: 'active' | 'disabled';
  roles: string[];
  globalRoles?: string[];
  createdAt: string;
  updatedAt: string;
};

export type AdminTenantSummary = {
  id: string;
  slug: string;
  displayName: string;
  allowUserCredentialOverride: boolean;
  status: 'active' | 'disabled';
  membershipCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminTenantMembershipSummary = {
  tenantId: string;
  userUuid: string;
  displayName: string;
  email: string;
  status: 'active' | 'disabled';
  roles: string[];
  globalRoles: string[];
  createdAt: string;
};

export type AdminTenantProviderConfigurationSummary = {
  id: string | null;
  tenantId: string;
  providerId: string;
  providerDisplayName: string;
  providerStatus: 'active' | 'disabled';
  enabled: boolean;
  defaultTextModel: string | null;
  defaultImageModel: string | null;
  credentialMode: 'platform_default' | 'tenant_byok' | 'user_byok' | 'hybrid';
  preferUserCredentials: boolean;
  allowPlatformFallback: boolean;
  allowTenantFallback: boolean;
  createdAt: string | null;
  updatedAt: string | null;
};

export type AdminTenantProviderConfigurationTestResult = {
  tenantId: string;
  providerId: string;
  providerDisplayName: string;
  configuration: AdminTenantProviderConfigurationSummary;
  testedUserUuid: string | null;
  userCredentialAvailable: boolean;
  tenantCredentialAvailable: boolean;
  platformCredentialAvailable: boolean;
  canResolve: boolean;
  resolvedCredentialScope: 'user' | 'tenant' | 'platform' | null;
  message: string;
};

export type AdminTenantModelAccessRuleSummary = {
  id: string;
  tenantId: string;
  providerId: string;
  modelPattern: string;
  capability: 'text' | 'image' | 'video' | 'stt' | 'tts' | 'embedding';
  effect: 'allow' | 'deny';
  maxInputTokens: number | null;
  maxOutputTokens: number | null;
  maxImagesPerRequest: number | null;
  maxResolution: string | null;
  priority: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminTenantPolicySummary = {
  tenantId: string;
  monthlyBudgetUsd: string | null;
  dailyRequestLimit: number | null;
  monthlyRequestLimit: number | null;
  requestsPerMinute: number;
  tokensPerMinute: number;
  monthlyTokenLimit: number | null;
  imageRequestsPerMonth: number | null;
  videoRequestsPerMonth: number | null;
  maxConcurrentVideoJobs: number | null;
  maxInputTokens: number | null;
  maxOutputTokens: number | null;
  allowPromptLogging: boolean;
  allowResponseLogging: boolean;
  retentionDays: number;
  createdAt: string | null;
  updatedAt: string | null;
};

export type AdminTenantIntegrationClientSummary = {
  id: string;
  tenantId: string;
  clientId: string;
  displayName: string;
  applicationId: string;
  defaultUserUuid: string | null;
  defaultUserDisplayName: string | null;
  identityMode:
    | 'SERVICE_ONLY'
    | 'DEFAULT_USER'
    | 'FORWARDED_USER'
    | 'FORWARDED_USER_WITH_DEFAULT';
  scopes: IntegrationClientScope[];
  trustedForwardedIdentityEnabled: boolean;
  status: 'active' | 'disabled';
  apiKeyCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminTenantIntegrationApiKeySummary = {
  id: string;
  tenantId: string;
  integrationClientId: string;
  integrationClientClientId: string;
  label: string;
  keyHint: string | null;
  scopes: IntegrationClientScope[];
  status: 'active' | 'disabled';
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminTenantIntegrationApiKeySecretSummary = {
  apiKey: string;
  summary: AdminTenantIntegrationApiKeySummary;
};

export type AdminTenantIntegrationClientTestResult = {
  ready: boolean;
  checkedAt: string;
  gatewayReachable: boolean;
  clientId: string;
  identityMode: AdminTenantIntegrationClientSummary['identityMode'];
  principalKind: 'SERVICE' | 'USER' | null;
  scopes: string[];
  message: string;
};

export type AdminTenantUsageEventSummary = {
  id: string;
  requestId: string;
  userUuid: string | null;
  operation:
    | 'chat'
    | 'evaluation'
    | 'image_generation'
    | 'image_edit'
    | 'video_generation_submit'
    | 'video_generation_poll'
    | 'video_generation_download'
    | 'video_generation_cancel';
  capability: 'text' | 'image' | 'video' | 'stt' | 'tts' | 'embedding' | null;
  providerId: string;
  model: string;
  identitySource: string;
  integrationClientId: string | null;
  apiKeyId: string | null;
  credentialScopeUsed: 'platform' | 'tenant' | 'user' | null;
  status: 'success' | 'error' | 'blocked_by_policy' | 'blocked_by_quota';
  errorCode: string | null;
  totalTokens: number | null;
  imageCount: number | null;
  costEstimateUsd: string | null;
  latencyMs: number | null;
  createdAt: string;
};

export type AdminTenantUsageSummary = {
  tenantId: string;
  requests24h: number;
  requests7d: number;
  requests30d: number;
  distinctUsers24h: number;
  activeUsers30d: number;
  blockedRequests7d: number;
  estimatedCostUsd30d: string;
};

export type AdminTenantUsageByProviderSummary = {
  providerId: string;
  requests30d: number;
  blockedRequests30d: number;
  estimatedCostUsd30d: string;
  lastRequestAt: string | null;
};

export type AdminTenantUsageByModelSummary = {
  providerId: string;
  model: string;
  capability: 'text' | 'image' | 'video' | 'stt' | 'tts' | 'embedding' | null;
  requests30d: number;
  blockedRequests30d: number;
  estimatedCostUsd30d: string;
  lastRequestAt: string | null;
};

export type AdminCreateTenantInput = {
  slug: string;
  displayName: string;
  allowUserCredentialOverride?: boolean;
};

export type AdminUpdateTenantInput = {
  displayName?: string;
  allowUserCredentialOverride?: boolean;
  status?: 'active' | 'disabled';
};

export type AdminCreateUserInput = {
  email: string;
  password: string;
  displayName: string;
  roles?: string[];
};

export type AdminCreateTenantMembershipInput = {
  email: string;
  password?: string;
  displayName?: string;
  roles?: string[];
};

export type AdminUpdateUserInput = {
  displayName?: string;
  status?: 'active' | 'disabled';
  roles?: string[];
  password?: string;
};

export type AdminUpdateGlobalRolesInput = {
  globalRoles: string[];
};

export type AdminUpdateTenantProviderConfigurationInput = {
  enabled: boolean;
  defaultTextModel?: string;
  defaultImageModel?: string;
  credentialMode: 'platform_default' | 'tenant_byok' | 'user_byok' | 'hybrid';
  preferUserCredentials: boolean;
  allowPlatformFallback: boolean;
  allowTenantFallback: boolean;
};

export type AdminStoreTenantProviderCredentialInput = {
  providerId: string;
  label: string;
  apiToken?: string;
  baseUrl?: string;
};

export type AdminUpdateTenantProviderCredentialInput = {
  label?: string;
  apiToken?: string;
  baseUrl?: string;
  isActive?: boolean;
};

export type AdminUpdateTenantPolicyInput = {
  monthlyBudgetUsd?: string;
  dailyRequestLimit?: number;
  monthlyRequestLimit?: number;
  requestsPerMinute?: number;
  tokensPerMinute?: number;
  monthlyTokenLimit?: number;
  imageRequestsPerMonth?: number;
  videoRequestsPerMonth?: number;
  maxConcurrentVideoJobs?: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  allowPromptLogging?: boolean;
  allowResponseLogging?: boolean;
  retentionDays?: number;
};

export type AdminTestTenantProviderConfigurationInput = {
  userUuid?: string;
};

export type AdminCreateTenantModelAccessRuleInput = {
  providerId: string;
  modelPattern: string;
  capability: 'text' | 'image' | 'video' | 'stt' | 'tts' | 'embedding';
  effect: 'allow' | 'deny';
  maxInputTokens?: number;
  maxOutputTokens?: number;
  maxImagesPerRequest?: number;
  maxResolution?: string;
  maxDurationSeconds?: number;
  priority?: number;
};

export type AdminUpdateTenantModelAccessRuleInput =
  Partial<AdminCreateTenantModelAccessRuleInput>;

export type AdminCreateIntegrationClientInput = {
  clientId: string;
  displayName: string;
  applicationId: string;
  defaultUserUuid?: string | null;
  scopes: IntegrationClientScope[];
  trustedForwardedIdentityEnabled: boolean;
};

export type AdminUpdateIntegrationClientInput = {
  displayName?: string;
  applicationId?: string;
  defaultUserUuid?: string | null;
  scopes?: IntegrationClientScope[];
  trustedForwardedIdentityEnabled?: boolean;
  status?: 'active' | 'disabled';
};

export type AdminCreateIntegrationApiKeyInput = {
  label: string;
  scopes?: IntegrationClientScope[];
  expiresAt?: string;
};

export type AdminUpdateIntegrationApiKeyInput = {
  label?: string;
  scopes?: IntegrationClientScope[];
  status?: 'active' | 'disabled';
  expiresAt?: string;
};

export type ChatTransferConversation = {
  id: string;
  title: string;
  model: string;
  providerId: string;
  maxOutputTokens?: number;
  providerOptions?: GatewayChatProviderOptions;
  systemPrompt?: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    reasoning?: string;
    createdAt: string;
  }>;
  updatedAt: string;
};
