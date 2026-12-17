import type {
  GatewayImageEditRequest,
  GatewayImageGenerationRequest,
} from '@lxp/contracts';
import { ProviderHttpError } from '@lxp/provider-sdk';

const storagePrefix =
  /^gs:\/\/[a-z0-9][a-z0-9._-]{1,221}[a-z0-9]\/(?:[a-z0-9_-]+\/)*$/i;
const storageObject =
  /^gs:\/\/[a-z0-9][a-z0-9._-]{1,221}[a-z0-9]\/(?:[a-z0-9_-]+\/)*[a-z0-9_-][a-z0-9._-]*$/i;
const outputMimeTypes = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
} as const;

function requireOption(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ProviderHttpError(message, 400);
}

export function isNanoBanana3CustomSize(size: string) {
  const dimensions = /^(\d{3,4})x(\d{3,4})$/.exec(size);
  if (!dimensions) return false;
  const width = Number(dimensions[1]);
  const height = Number(dimensions[2]);
  return (
    width * height >= 512 ** 2 &&
    width * height <= 2048 ** 2 &&
    width / height >= 1 / 8 &&
    width / height <= 8
  );
}

export function resolveNanoBanana3Options(
  request: GatewayImageGenerationRequest | GatewayImageEditRequest,
) {
  const options = request.providerOptions?.google ?? {};
  requireOption(
    typeof options === 'object' &&
      !Array.isArray(options) &&
      Object.keys(options).every((key) =>
        [
          'outputUriPrefix',
          'task',
          'maskUri',
          'baseImageIndex',
          'video',
        ].includes(key),
      ),
    'Invalid Nano Banana 3 options.',
  );
  const { outputUriPrefix, task, maskUri, baseImageIndex, video } = options;
  const images = 'images' in request ? request.images : [];
  const size = request.resolution;
  const format = request.outputFormat?.toLowerCase();
  const background = request.background?.toUpperCase();
  const outputMimeType =
    outputMimeTypes[format as keyof typeof outputMimeTypes];
  requireOption(
    request.n === undefined || request.n === 1,
    'Nano Banana 3 supports one candidate.',
  );
  requireOption(
    !request.quality &&
      !request.moderation &&
      !('inputFidelity' in request && request.inputFidelity),
    'Nano Banana 3 does not accept quality, moderation or input fidelity options.',
  );
  requireOption(
    !size || !isNanoBanana3CustomSize(size) || !request.aspectRatio,
    'Nano Banana 3 custom dimensions are mutually exclusive with aspectRatio.',
  );
  requireOption(
    background === undefined ||
      ['AUTO', 'OPAQUE', 'TRANSPARENT'].includes(background),
    'Invalid Nano Banana 3 background.',
  );
  requireOption(
    !format ||
      (Object.hasOwn(outputMimeTypes, format) &&
        (background !== 'TRANSPARENT' || format === 'png')),
    'Nano Banana 3 output must be PNG or JPEG. Transparency requires PNG.',
  );
  requireOption(
    request.outputCompression === undefined ||
      (outputMimeType === 'image/jpeg' &&
        Number.isInteger(request.outputCompression) &&
        request.outputCompression >= 0 &&
        request.outputCompression <= 100),
    'Nano Banana 3 compression requires JPEG and an integer quality from 0 to 100.',
  );
  requireOption(
    outputUriPrefix === undefined ||
      (typeof outputUriPrefix === 'string' &&
        storagePrefix.test(outputUriPrefix)),
    'Nano Banana 3 outputUriPrefix must be a gs:// bucket prefix ending in /.',
  );
  requireOption(
    !outputUriPrefix || request.responseFormat !== 'b64_json',
    'Cloud Storage delivery is mutually exclusive with b64_json.',
  );
  requireOption(
    request.responseFormat !== 'url' || outputUriPrefix,
    'Nano Banana 3 url delivery requires outputUriPrefix.',
  );
  requireOption(
    task === undefined || task === 'UPSCALE' || task === 'SVG_LAYERING',
    'Invalid Nano Banana 3 task.',
  );
  requireOption(
    (!['4K', '8K'].includes(size ?? '') && task !== 'SVG_LAYERING') ||
      outputUriPrefix,
    'Nano Banana 3 requires Cloud Storage delivery for 4K, 8K and editable SVG.',
  );
  requireOption(
    task !== 'UPSCALE' ||
      (images.length > 0 &&
        ['2K', '4K', '8K'].includes(size ?? '') &&
        !request.aspectRatio &&
        !background &&
        !video &&
        !maskUri),
    'Nano Banana 3 upscale requires image inputs, a 2K/4K/8K target and no conditioning options.',
  );
  requireOption(
    task !== 'SVG_LAYERING' || (!format && !background && !maskUri && !video),
    'Editable SVG uses provider-defined formats and does not accept background, mask or video options.',
  );
  requireOption(
    maskUri === undefined ||
      (typeof maskUri === 'string' &&
        storageObject.test(maskUri) &&
        images.length > 0 &&
        images.length < 14 &&
        !task &&
        !video &&
        !size &&
        !request.aspectRatio),
    'A Cloud Storage PNG mask requires an image edit and uses the source dimensions.',
  );
  requireOption(
    baseImageIndex === undefined ||
      (maskUri &&
        Number.isInteger(baseImageIndex) &&
        baseImageIndex >= 0 &&
        baseImageIndex < images.length),
    'Invalid Nano Banana 3 baseImageIndex.',
  );
  requireOption(
    video === undefined ||
      (video &&
        typeof video.uri === 'string' &&
        storageObject.test(video.uri) &&
        ['video/mp4', 'video/webm', 'video/quicktime'].includes(
          video.mimeType,
        )),
    'Nano Banana 3 video input requires a Cloud Storage URI and a supported video MIME type.',
  );

  return {
    outputUriPrefix,
    task,
    maskUri,
    baseImageIndex,
    video,
    background,
    outputMimeType,
  };
}
