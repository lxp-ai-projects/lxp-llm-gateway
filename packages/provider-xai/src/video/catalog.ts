import type { ProviderModel } from '@lxp/provider-sdk';
import type {
  CanonicalVideoProviderCatalog,
  VideoModelDescriptor,
} from '@lxp/provider-sdk';

export const XAI_VIDEO_ASPECT_RATIOS = [
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '21:9',
  '5:2',
];
export const XAI_VIDEO_15 = 'grok-imagine-video-1.5';
export const XAI_VIDEO_LITE = 'grok-imagine-video-1.5-lite';
export const XAI_VIDEO_LEGACY = 'grok-imagine-video';

// Operational constraints verified against the provider's November 2026 video overview.
const XAI_VIDEO_MODEL_DESCRIPTORS: VideoModelDescriptor[] = [
  {
    id: XAI_VIDEO_LEGACY,
    displayName: 'Grok Imagine Video',
    lifecycleStatus: 'active',
    capabilities: {
      supportsStreaming: false,
      supportsVideoGeneration: true,
      supportsVideoReferenceImages: true,
      singleImageInheritsAspectRatio: true,
      multiImageLimits: { resolutions: ['480p', '720p'], maxDurationSeconds: 10 },
      supportedVideoAspectRatios: XAI_VIDEO_ASPECT_RATIOS.map((value) => ({ value, label: value })),
      supportsVideoAudioGeneration: true,
      supportedVideoResolutions: [
        { value: '480p', label: '480p' },
        { value: '720p', label: '720p' },
      ],
      supportedVideoDurations: Array.from({ length: 15 }, (_, index) => ({
        value: index + 1,
        label: `${index + 1} seconds`,
      })),
      maxGeneratedVideosPerRequest: 1,
      maxReferenceImagesPerRequest: 7,
      videoDefaults: {
        durationSeconds: 8,
        resolution: '480p',
        videoCount: 1,
      },
      allowedVideoProviderParameters: ['xai'],
    },
  },
  ...[XAI_VIDEO_15, XAI_VIDEO_LITE].map((id): VideoModelDescriptor => ({
    id,
    displayName:
      id === XAI_VIDEO_15
        ? 'Grok Imagine Video 1.5'
        : 'Grok Imagine Video 1.5 Lite',
    lifecycleStatus: 'active',
    capabilities: {
      supportsStreaming: false,
      supportsVideoGeneration: true,
      supportsVideoReferenceImages: true,
      singleImageInheritsAspectRatio: true,
      supportsVideoAudioGeneration: true,
      multiImageLimits: id === XAI_VIDEO_15
        ? { resolutions: ['480p', '720p'], maxDurationSeconds: 15 }
        : undefined,
      supportedVideoFrameTypes:
        id === XAI_VIDEO_15 ? ['first_frame', 'last_frame'] : [],
      supportedVideoResolutions: [
        { value: '480p', label: '480p' },
        { value: '720p', label: '720p' },
        {
          value: '1080p',
          label: id === XAI_VIDEO_15 ? '1080p (native)' : '1080p (upscaled)',
        },
      ],
      supportedVideoAspectRatios: XAI_VIDEO_ASPECT_RATIOS.map((value) => ({
        value,
        label: value,
      })),
      supportedVideoDurations: Array.from({ length: 15 }, (_, index) => ({
        value: index + 1,
        label: `${index + 1} seconds`,
      })),
      maxGeneratedVideosPerRequest: 1,
      maxReferenceImagesPerRequest: id === XAI_VIDEO_15 ? 14 : 1,
      videoDefaults: { durationSeconds: 8, resolution: '480p', videoCount: 1 },
      allowedVideoProviderParameters: id === XAI_VIDEO_15 ? ['xai'] : [],
    },
  })),
];

const XAI_VIDEO_MODEL_MAP = new Map<string, VideoModelDescriptor>(
  XAI_VIDEO_MODEL_DESCRIPTORS.map((descriptor) => [descriptor.id, descriptor]),
);

export function getXAiVideoModelDescriptor(modelId: string) {
  return XAI_VIDEO_MODEL_MAP.get(modelId);
}

export function getXAiVideoDefaultModelId() {
  return XAI_VIDEO_MODEL_DESCRIPTORS[0]?.id ?? null;
}

export function buildXAiVideoCatalog(
  models: ProviderModel[],
): CanonicalVideoProviderCatalog {
  const visible = models
    .filter(isVideoCapableModel)
    .map(toVideoModelDescriptor);
  return {
    providerId: 'xai',
    defaultModelId:
      visible.find((model) => model.id === getXAiVideoDefaultModelId())?.id ??
      visible[0]?.id ??
      null,
    models: visible,
  };
}

function isVideoCapableModel(model: ProviderModel) {
  return Boolean(model.capabilities?.supportsVideoGeneration);
}

function toVideoModelDescriptor(model: ProviderModel): VideoModelDescriptor {
  return {
    id: model.id,
    displayName: model.displayName,
    lifecycleStatus:
      XAI_VIDEO_MODEL_MAP.get(model.id)?.lifecycleStatus ?? 'active',
    capabilities: {
      supportsStreaming: model.capabilities?.supportsStreaming ?? true,
      ...(model.capabilities ?? {}),
    },
  };
}
