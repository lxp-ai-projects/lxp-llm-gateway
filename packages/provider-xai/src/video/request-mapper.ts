import type { XAiVideoProviderOptions } from '@lxp/contracts';
import {
  ProviderHttpError,
  type CanonicalVideoGenerationRequest,
} from '@lxp/provider-sdk';
import { mapXAiImageMentions } from '../reference-prompt.js';
import {
  XAI_VIDEO_15,
  XAI_VIDEO_ASPECT_RATIOS,
  XAI_VIDEO_LEGACY,
  XAI_VIDEO_LITE,
} from './catalog.js';

function requireOption(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ProviderHttpError(message, 400);
}

export async function buildXAiVideoGenerationRequest(
  request: CanonicalVideoGenerationRequest,
  validateInput?: (value: string, kind: 'image' | 'video') => Promise<void>,
) {
  const {
    model,
    durationSeconds: duration,
    resolution,
    aspectRatio,
    generateAudio,
  } = request;
  requireOption(
    model === XAI_VIDEO_15 ||
      model === XAI_VIDEO_LITE ||
      model === XAI_VIDEO_LEGACY,
    'xAI video execution constraints are unavailable for this model.',
  );
  requireOption(
    request.seed === undefined && request.size === undefined,
    'xAI video does not support seed or size.',
  );

  const raw = request.providerOptions?.xai ?? {};
  requireOption(
    Object.keys(request.providerOptions ?? {}).every((key) => key === 'xai'),
    'Invalid provider options for xAI video.',
  );
  requireOption(
    raw && typeof raw === 'object' && !Array.isArray(raw),
    'Invalid xAI video options.',
  );
  requireOption(
    Object.keys(raw).every((key) =>
      [
        'mode',
        'videoUrl',
        'referenceImageUrls',
        'presetVoiceIds',
        'keyframes',
      ].includes(key),
    ),
    'Unknown xAI video option.',
  );
  const { mode, videoUrl, referenceImageUrls, presetVoiceIds, keyframes } =
    raw as XAiVideoProviderOptions;
  requireOption(
    mode === undefined ||
      ['reference-to-video', 'edit-video', 'extend-video'].includes(mode),
    'Invalid xAI video mode.',
  );

  const frames = request.frameImages ?? [];
  if (mode === 'edit-video' || mode === 'extend-video') {
    requireOption(
      model === XAI_VIDEO_LEGACY,
      'xAI video editing and extension require grok-imagine-video.',
    );
    requireOption(
      typeof videoUrl === 'string' && videoUrl.length > 0,
      'This xAI operation requires videoUrl.',
    );
    requireOption(
      !frames.length &&
        !request.referenceImages?.length &&
        !referenceImageUrls &&
        !presetVoiceIds &&
        !keyframes &&
        !resolution &&
        !aspectRatio &&
        generateAudio === undefined,
      'The selected xAI video operation does not support generation parameters.',
    );
    requireOption(
      duration === undefined ||
        (mode === 'extend-video' &&
          Number.isInteger(duration) &&
          duration >= 2 &&
          duration <= 10),
      'Invalid xAI edit or extension duration.',
    );
    await validateInput?.(videoUrl, 'video');
    return {
      endpoint: mode === 'edit-video' ? '/videos/edits' : '/videos/extensions',
      body: {
        model,
        prompt: request.prompt,
        video: { url: videoUrl },
        ...(duration !== undefined && { duration }),
      },
    } as const;
  }

  requireOption(
    videoUrl === undefined,
    'videoUrl requires xAI editing or extension mode.',
  );
  requireOption(
    referenceImageUrls === undefined ||
      (Array.isArray(referenceImageUrls) &&
        referenceImageUrls.every(
          (url) => typeof url === 'string' && url.length > 0,
        )),
    'Invalid xAI referenceImageUrls.',
  );
  requireOption(
    !(request.referenceImages?.length && referenceImageUrls?.length),
    'Use one xAI reference image input field.',
  );
  requireOption(
    !frames.length ||
      (model === XAI_VIDEO_15 &&
        frames.length <= 2 &&
        frames.every((frame) => frame.frameType === 'first_frame' || frame.frameType === 'last_frame') &&
        new Set(frames.map((frame) => frame.frameType)).size === frames.length),
    'xAI frame conditioning requires Video 1.5 and distinct frame types.',
  );
  requireOption(
    presetVoiceIds === undefined ||
      (model === XAI_VIDEO_15 &&
        generateAudio !== false &&
        Array.isArray(presetVoiceIds) &&
        presetVoiceIds.length <= 3 &&
        presetVoiceIds.every(
          (id) => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/i.test(id),
        )),
    'xAI preset voices require Video 1.5 with audio enabled and at most three voice IDs.',
  );

  const referenceCount = request.referenceImages?.length || referenceImageUrls?.length || 0;
  requireOption(
    referenceCount <= (model === XAI_VIDEO_15 ? 14 : model === XAI_VIDEO_LEGACY ? 7 : 1),
    'Too many xAI video references for this model.',
  );
  const resolveImage = (image: NonNullable<typeof request.referenceImages>[number]) => {
    requireOption(image && image.type !== 'asset' && typeof image.url === 'string' && image.url.length,
      'xAI requires a resolved image reference.');
    return { url: image.url };
  };
  const references = request.referenceImages?.length
    ? request.referenceImages.map(resolveImage)
    : (referenceImageUrls ?? []).map((url) => ({ url }));
  const first = frames.find((frame) => frame.frameType === 'first_frame');
  const last = frames.find((frame) => frame.frameType === 'last_frame');
  const referenceMode =
    mode === 'reference-to-video' ||
    references.length > 1 ||
    Boolean(
      presetVoiceIds?.length ||
      last ||
      keyframes?.length ||
      (first && references.length),
    );
  requireOption(
    !referenceMode || model !== XAI_VIDEO_LITE,
    'xAI Video 1.5 Lite supports text and single-image generation.',
  );
  requireOption(
    !referenceMode ||
      references.length > 0 ||
      presetVoiceIds?.length ||
      last ||
      keyframes?.length,
    'xAI reference generation requires at least one reference or pinned frame.',
  );
  requireOption(
    duration === undefined ||
      (Number.isInteger(duration) &&
        duration >= 1 &&
        duration <= (referenceMode && model === XAI_VIDEO_LEGACY ? 10 : 15)),
    'Invalid xAI video duration.',
  );
  requireOption(
    resolution === undefined ||
      ['480p', '720p'].includes(resolution) ||
      (resolution === '1080p' && model !== XAI_VIDEO_LEGACY && !referenceMode),
    'Invalid xAI video resolution for this operation.',
  );
  const image = first
    ? resolveImage(first.image)
    : referenceMode
      ? undefined
      : references[0];
  requireOption(
    aspectRatio === undefined ||
      ((!image || referenceMode) &&
        XAI_VIDEO_ASPECT_RATIOS.includes(aspectRatio)),
    'The selected xAI operation does not accept this aspect ratio. Single-image generation uses the input aspect ratio.',
  );

  requireOption(
    keyframes === undefined ||
      (model === XAI_VIDEO_15 &&
        Array.isArray(keyframes) &&
        keyframes.length <= 4 &&
        keyframes.every(
          (frame) =>
            frame &&
            typeof frame.imageUrl === 'string' && frame.imageUrl.length > 0 &&
            Object.keys(frame).every((key) => ['imageUrl', 'timestampSeconds'].includes(key)) &&
            typeof frame.timestampSeconds === 'number' &&
            frame.timestampSeconds > 0 &&
            frame.timestampSeconds < (duration ?? 8),
        ) &&
        new Set(
          keyframes.map((frame) => Math.round(frame.timestampSeconds * 3)),
        ).size === keyframes.length),
    'xAI keyframes require Video 1.5 and at most four distinct timestamps inside the clip.',
  );

  const lastFrame = last ? resolveImage(last.image) : undefined;
  const inputs = [
    ...references.map((item) => item.url),
    ...(keyframes ?? []).map((frame) => frame.imageUrl),
  ];
  if (image) inputs.push(image.url);
  if (lastFrame) inputs.push(lastFrame.url);
  if (validateInput) {
    await Promise.all([...new Set(inputs)].map((url) => validateInput(url, 'image')));
  }

  return {
    endpoint: '/videos/generations',
    body: {
      model,
      prompt: referenceMode
        ? mapXAiImageMentions(request.prompt, references.length, first ? 1 : 0)
        : request.prompt,
      ...(duration !== undefined && { duration }),
      ...(resolution && { resolution }),
      ...(aspectRatio && { aspect_ratio: aspectRatio }),
      ...(generateAudio !== undefined && { generate_audio: generateAudio }),
      ...(image && { image }),
      ...(referenceMode &&
        references.length > 0 && { reference_images: references }),
      ...(lastFrame && { last_frame: lastFrame }),
      ...(presetVoiceIds?.length && {
        reference_audios: presetVoiceIds.map((voice_id) => ({ voice_id })),
      }),
      ...(keyframes?.length && {
        keyframes: keyframes.map((frame) => ({
          image: { url: frame.imageUrl },
          timestamp_s: frame.timestampSeconds,
        })),
      }),
    },
  } as const;
}
