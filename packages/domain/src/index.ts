export { parseMediaResolution } from './media-resolution.js';
export const PROVIDER_IDS = [
  'nanogpt',
  'openrouter',
  'ollama',
  'groq',
  'google',
  'xai',
  'openai',
  'anthropic',
  'mistral',
  'deepseek',
  'moonshot',
  'augure',
  'zai',
] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];

export const PROVIDER_DISPLAY_NAMES: Record<ProviderId, string> = {
  nanogpt: 'NanoGPT',
  openrouter: 'OpenRouter',
  ollama: 'Ollama',
  groq: 'Groq',
  google: 'Google Gemini',
  xai: 'xAI Grok',
  openai: 'OpenAI',
  anthropic: 'Anthropic Claude',
  mistral: 'Mistral',
  deepseek: 'DeepSeek',
  moonshot: 'Moonshot / Kimi',
  augure: 'Augure',
  zai: 'Z.ai',
};

export const SUPPORTED_PROVIDERS = PROVIDER_IDS.map((providerId) => ({
  providerId,
  displayName: PROVIDER_DISPLAY_NAMES[providerId],
})) as ReadonlyArray<{
  providerId: ProviderId;
  displayName: string;
}>;

export const IMAGE_PROVIDER_IDS = [
  'nanogpt',
  'openrouter',
  'google',
  'xai',
  'openai',
  'zai',
] as const satisfies readonly ProviderId[];

export type ImageProviderId = (typeof IMAGE_PROVIDER_IDS)[number];

export const VIDEO_PROVIDER_IDS = [
  'nanogpt',
  'openrouter',
  'google',
  'xai',
] as const satisfies readonly ProviderId[];

export type VideoProviderId = (typeof VIDEO_PROVIDER_IDS)[number];

export type TenantRole = 'tenant_admin' | 'operator' | 'user' | 'viewer';

export type GlobalRole = 'super_admin';

export const INTEGRATION_CLIENT_SCOPES = [
  'chat:completion',
  'image:generate',
  'image:edit',
  'video:generate',
  'evaluation:invoke',
  'models:list',
  'usage:read',
] as const;

export type IntegrationClientScope = (typeof INTEGRATION_CLIENT_SCOPES)[number];

export function resolveEffectiveIntegrationClientScopes(
  clientScopes: readonly string[] | null | undefined,
  apiKeyScopes: readonly string[] | null | undefined,
): IntegrationClientScope[] {
  const supportedScopes = new Set<string>(INTEGRATION_CLIENT_SCOPES);
  const clientScopeSet = new Set(
    (clientScopes ?? []).map(normalizeIntegrationClientScope),
  );

  return [
    ...new Set(
      (apiKeyScopes ?? [])
        .map(normalizeIntegrationClientScope)
        .filter(
          (scope): scope is IntegrationClientScope =>
            supportedScopes.has(scope) && clientScopeSet.has(scope),
        ),
    ),
  ];
}

export function findScopesOutsideIntegrationClientCeiling(
  clientScopes: readonly string[],
  delegatedScopes: readonly string[],
): string[] {
  const ceiling = new Set(clientScopes.map(normalizeIntegrationClientScope));
  return [
    ...new Set(
      delegatedScopes
        .map(normalizeIntegrationClientScope)
        .filter((scope) => !ceiling.has(scope)),
    ),
  ];
}

function normalizeIntegrationClientScope(scope: string): string {
  return scope === 'chat:complete' ? 'chat:completion' : scope;
}

export const TENANT_ROLE_VALUES: TenantRole[] = [
  'tenant_admin',
  'operator',
  'user',
  'viewer',
];

export const GLOBAL_ROLE_VALUES: GlobalRole[] = ['super_admin'];

export type StreamSupport = 'none' | 'server-sent-events' | 'chunked';

export interface ProviderCapabilities {
  chat: boolean;
  modelCatalog: boolean;
  imageGeneration: boolean;
  imageEditing: boolean;
  videoGeneration?: boolean;
}

export interface ImageAspectRatioOption {
  value: string;
  label: string;
  useCase?: string;
}

export interface ImageResolutionOption {
  value: string;
  label: string;
  requiresExternalStorage?: boolean;
}

export interface ImageOutputFormatOption {
  value: string;
  label: string;
}

export interface ImageBackgroundOption {
  value: string;
  label: string;
}

export interface ImageQualityOption {
  value: string;
  label: string;
}

export interface ImageModerationOption {
  value: string;
  label: string;
  description?: string;
}

export interface ImageInputFidelityOption {
  value: string;
  label: string;
  description?: string;
}

export interface ImageOutputCompressionRange {
  min: number;
  max: number;
  defaultValue?: number;
  step?: number;
}

export interface ImageModelDefaults {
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
}

export interface ImageModeCapabilityOptions {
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
  imageDefaults?: ImageModelDefaults;
}

export type ModelReasoningControl = 'adaptive' | 'budget' | 'effort' | 'toggle';

export type ModelReasoningEffort =
  'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface ModelReasoningCapability {
  supported: boolean;
  controls: ModelReasoningControl[];
  supportedEfforts?: ModelReasoningEffort[];
  defaultEffort?: ModelReasoningEffort;
  defaultEnabled?: boolean;
  mandatory?: boolean;
  supportsToggle?: boolean;
  disableForbiddenEfforts?: ModelReasoningEffort[];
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
    'reasoning-depth' | 'agent-count' | 'other-provider-specific-semantic';
  source: {
    kind: 'provider-api' | 'reviewed-registry' | 'route-intersection';
    providerId: ProviderId;
    modelId: string;
    url?: string;
    reviewedAt?: string;
  };
}

export interface ModelCapability {
  id: string;
  supportsStreaming: boolean;
  supportsImageGeneration?: boolean;
  supportsImageEditing?: boolean;
  supportsVideoGeneration?: boolean;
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
  imageDefaults?: ImageModelDefaults;
  imageGenerationOptions?: ImageModeCapabilityOptions;
  imageEditOptions?: ImageModeCapabilityOptions;
  reasoning?: ModelReasoningCapability;
}

export * from './media-generation.js';

export interface ImageProviderModelCatalogEntry {
  id: string;
  displayName: string;
  capabilities: Partial<ModelCapability>;
}

export interface ImageProviderCatalog {
  providerId: ProviderId;
  defaultModelId: string | null;
  models: ImageProviderModelCatalogEntry[];
}

export interface ImageReferenceLimitModel {
  id: string;
  displayName?: string;
  capabilities?: {
    maxReferenceImagesPerRequest?: number;
    imageEditOptions?: {
      maxReferenceImagesPerRequest?: number;
    };
  };
}

export interface GatewayRequestContext {
  requestId: string;
  callerId: string;
}

export type ReasoningModelFamily =
  'anthropic-claude' | 'openai-reasoning' | 'xai-grok' | 'zai-glm';

export type ThinkingRequestMapping =
  | 'anthropic-thinking'
  | 'nanogpt-reasoning'
  | 'nanogpt-zai-thinking'
  | 'ollama-thinking'
  | 'openrouter-reasoning'
  | 'zai-thinking';

export interface ThinkingTransportCompatibility {
  requestMapping: ThinkingRequestMapping;
  preservesReasoning: boolean;
}

export const THINKING_TRANSPORT_COMPATIBILITY = {
  'anthropic-claude': {
    anthropic: {
      requestMapping: 'anthropic-thinking',
      preservesReasoning: true,
    },
    nanogpt: {
      requestMapping: 'nanogpt-reasoning',
      preservesReasoning: true,
    },
    openrouter: {
      requestMapping: 'openrouter-reasoning',
      preservesReasoning: true,
    },
  },
  'openai-reasoning': {
    nanogpt: {
      requestMapping: 'nanogpt-reasoning',
      preservesReasoning: false,
    },
    openrouter: {
      requestMapping: 'openrouter-reasoning',
      preservesReasoning: false,
    },
  },
  'xai-grok': {
    nanogpt: {
      requestMapping: 'nanogpt-reasoning',
      preservesReasoning: true,
    },
    openrouter: {
      requestMapping: 'openrouter-reasoning',
      preservesReasoning: true,
    },
  },
  'zai-glm': {
    nanogpt: {
      requestMapping: 'nanogpt-zai-thinking',
      preservesReasoning: true,
    },
    ollama: {
      requestMapping: 'ollama-thinking',
      preservesReasoning: false,
    },
    openrouter: {
      requestMapping: 'openrouter-reasoning',
      preservesReasoning: false,
    },
    zai: {
      requestMapping: 'zai-thinking',
      preservesReasoning: true,
    },
  },
} as const satisfies Record<
  ReasoningModelFamily,
  Partial<Record<ProviderId, ThinkingTransportCompatibility>>
>;

const REASONING_MODEL_FAMILY_BY_ID = new Map<string, ReasoningModelFamily>([
  ['claude-3-7-sonnet-latest', 'anthropic-claude'],
  ['claude-sonnet-4-5-20250929', 'anthropic-claude'],
  ['anthropic/claude-opus-4.6', 'anthropic-claude'],
  ['nanogpt/anthropic/claude-haiku-4-5-20251001', 'anthropic-claude'],
  ['o1-preview', 'openai-reasoning'],
  ['openai/o3-mini', 'openai-reasoning'],
  ['openai/o4-mini-high', 'openai-reasoning'],
  ['gpt-5', 'openai-reasoning'],
  ['openai/gpt-5.2', 'openai-reasoning'],
  ['nanogpt/openai/gpt-5.6-sol', 'openai-reasoning'],
  ['grok-3-mini', 'xai-grok'],
  ['x-ai/grok-4', 'xai-grok'],
  ['x-ai/grok-4.1-fast', 'xai-grok'],
  ['nanogpt/x-ai/grok-4.5', 'xai-grok'],
  ['glm-4.5', 'zai-glm'],
  ['z-ai/glm-4.5', 'zai-glm'],
  ['z-ai/glm-4.6:thinking', 'zai-glm'],
  ['z-ai/glm-5', 'zai-glm'],
  ['zai-org/glm-5', 'zai-glm'],
  ['ollama/glm-5:cloud', 'zai-glm'],
]);

export function isGlmThinkingModel(modelId: string | undefined): boolean {
  if (!modelId) {
    return false;
  }

  return REASONING_MODEL_FAMILY_BY_ID.get(modelId) === 'zai-glm';
}

export function isAnthropicClaudeReasoningModel(
  modelId: string | undefined,
): boolean {
  return REASONING_MODEL_FAMILY_BY_ID.get(modelId ?? '') === 'anthropic-claude';
}

export function isOpenAiReasoningModel(modelId: string | undefined): boolean {
  return REASONING_MODEL_FAMILY_BY_ID.get(modelId ?? '') === 'openai-reasoning';
}

export function isXAiGrokReasoningModel(modelId: string | undefined): boolean {
  return REASONING_MODEL_FAMILY_BY_ID.get(modelId ?? '') === 'xai-grok';
}

export function detectReasoningModelFamily(
  modelId: string | undefined,
): ReasoningModelFamily | null {
  return REASONING_MODEL_FAMILY_BY_ID.get(modelId ?? '') ?? null;
}

export function supportsThinkingModelFamily(
  providerId: ProviderId | string,
  modelId: string | undefined,
): boolean {
  return getThinkingTransportCompatibility(providerId, modelId) !== null;
}

export function getThinkingTransportCompatibility(
  providerId: ProviderId | string,
  modelId: string | undefined,
): ThinkingTransportCompatibility | null {
  const family = detectReasoningModelFamily(modelId);
  if (!family || !PROVIDER_IDS.includes(providerId as ProviderId)) {
    return null;
  }

  return (
    THINKING_TRANSPORT_COMPATIBILITY[family][
      providerId as keyof (typeof THINKING_TRANSPORT_COMPATIBILITY)[typeof family]
    ] ?? null
  );
}

export function supportsPreservedThinking(
  providerId: ProviderId | string,
  modelId: string | undefined,
): boolean {
  return (
    getThinkingTransportCompatibility(providerId, modelId)
      ?.preservesReasoning ?? false
  );
}

export function resolveMaxReferenceImages(
  providerId: ProviderId | string | undefined,
  model: ImageReferenceLimitModel | undefined,
): number {
  const editOptions = model?.capabilities?.imageEditOptions;
  const catalogValue =
    editOptions?.maxReferenceImagesPerRequest ??
    model?.capabilities?.maxReferenceImagesPerRequest;

  if (providerId !== 'nanogpt' || !model) {
    return typeof catalogValue === 'number' && catalogValue > 0
      ? catalogValue
      : 5;
  }

  const normalizedModelId = normalizeModelToken(model.id);
  const normalizedDisplayName = normalizeModelToken(model.displayName);

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'seedream-4-0',
      'seedream-4-0-250828',
      'seedream-4-5',
      'seedream-4-5-251128',
      'seedream-5-0-lite',
      'seedream-5-0-lite-260128',
      'seedream-5-lite',
    )
  ) {
    return Math.max(catalogValue ?? 0, 10);
  }

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'nano-banana-2',
      'nano-banana-2-fast',
      'nano-banana-pro',
      'nano-banana-pro-edit',
      'nano-banana-pro-ultra',
    )
  ) {
    return Math.max(catalogValue ?? 0, 14);
  }

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'nano-banana-pro-edit-ultra',
    )
  ) {
    return Math.max(catalogValue ?? 0, 10);
  }

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'qwen-image',
      'qwen-image-edit',
      'qwen-image-img2img',
    )
  ) {
    return Math.max(catalogValue ?? 0, 3);
  }

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'wan-2-7-image-pro',
      'wan2-7-image-pro',
      'wan2-7-image-professional-edition',
    )
  ) {
    return Math.max(catalogValue ?? 0, 9);
  }

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'nano-banana',
      'nano-banana-edit',
      'gemini-flash-edit',
      'gpt-4o-image',
      'flux-kontext',
      'flux-kontext-dev',
    )
  ) {
    return Math.max(catalogValue ?? 0, 5);
  }

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'gpt-image-1',
      'gpt-image-1-5',
      'gpt-image-1-mini',
      'chatgpt-image-latest',
    )
  ) {
    return Math.max(catalogValue ?? 0, 16);
  }

  if (
    isOneOf(
      normalizedModelId,
      normalizedDisplayName,
      'seededit-3-0',
      'seededit-3-0-i2i',
      'seededit-3-0-i2i-250628',
    )
  ) {
    return 1;
  }

  return typeof catalogValue === 'number' && catalogValue > 0
    ? catalogValue
    : 5;
}

function normalizeModelToken(value: string | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_/\s.]+/g, '-')
    .replace(/-+/g, '-');
}

function isOneOf(
  valueA: string,
  valueB: string,
  ...candidates: string[]
): boolean {
  return candidates.includes(valueA) || candidates.includes(valueB);
}
