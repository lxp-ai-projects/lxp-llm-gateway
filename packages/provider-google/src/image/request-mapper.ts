import {
  parseDataUrlReference,
  resolveGatewayImageReference,
} from '@lxp/provider-sdk';
import { NANO_BANANA_3 } from '../cloud-access.js';
import { resolveNanoBanana3Options } from './nano-banana-3-options.js';
import type {
  CanonicalImageEditRequest,
  CanonicalImageGenerateRequest,
  ImageModelDescriptor,
} from '@lxp/provider-sdk';

const GOOGLE_SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export async function buildGoogleImageGenerationRequest(
  request: CanonicalImageGenerateRequest,
  model: ImageModelDescriptor,
) {
  if (model.id === NANO_BANANA_3) return buildNanoBanana3Request(request, []);
  return buildGoogleGenerateContentRequest({
    prompt: request.prompt,
    images: [],
    n: request.n,
    aspectRatio: request.aspectRatio,
    resolution: request.resolution,
  });
}

export async function buildGoogleImageEditRequest(
  request: CanonicalImageEditRequest,
  model: ImageModelDescriptor,
  policy: {
    lookupHostname: (
      hostname: string,
    ) => Promise<Array<{ address: string; family: number }>>;
    fetchWithTimeout: (
      url: string,
      init: RequestInit,
      timeoutMs: number | null,
    ) => Promise<Response>;
    timeoutMs: number;
    maxInlineReferenceBytes: number;
  },
) {
  if (model.id === NANO_BANANA_3) {
    resolveNanoBanana3Options(request);
    const images = await Promise.all(
      request.images.map((image) =>
        mapGoogleImageReference(image, {
          ...policy,
          maxInlineReferenceBytes: Math.min(
            policy.maxInlineReferenceBytes,
            Math.floor((12 * 1024 * 1024) / request.images.length),
          ),
        }),
      ),
    );
    return buildNanoBanana3Request(request, images);
  }
  return buildGoogleGenerateContentRequest({
    prompt: request.prompt,
    images: request.images,
    n: request.n,
    aspectRatio: request.aspectRatio,
    resolution: request.resolution,
    ...policy,
  });
}

function buildNanoBanana3Request(
  request: CanonicalImageGenerateRequest | CanonicalImageEditRequest,
  images: Awaited<ReturnType<typeof mapGoogleImageReference>>[],
) {
  const options = resolveNanoBanana3Options(request);
  const { task, outputUriPrefix, maskUri, video, background, outputMimeType } =
    options;
  const parts = [
    ...(task !== 'UPSCALE' ? [{ text: request.prompt }] : []),
    ...images.map((image, index) =>
      maskUri && index === (options.baseImageIndex ?? 0)
        ? { ...image, imageMetadata: { referenceType: 'BASE_IMAGE' } }
        : image,
    ),
    ...(maskUri
      ? [
          {
            fileData: { fileUri: maskUri, mimeType: 'image/png' },
            imageMetadata: { referenceType: 'MASK' },
          },
        ]
      : []),
    ...(video
      ? [{ fileData: { fileUri: video.uri, mimeType: video.mimeType } }]
      : []),
  ];
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: task === 'UPSCALE' ? ['IMAGE'] : ['TEXT', 'IMAGE'],
      imageConfig: {
        task,
        aspectRatio: request.aspectRatio,
        imageSize: request.resolution,
        background,
        imageOutputOptions: outputMimeType
          ? {
              mimeType: outputMimeType,
              compressionQuality: request.outputCompression,
            }
          : undefined,
      },
    },
    ...(outputUriPrefix && { outputConfig: { outputUriPrefix } }),
  };
}

async function buildGoogleGenerateContentRequest(input: {
  prompt: string;
  images: CanonicalImageEditRequest['images'];
  n?: number;
  aspectRatio?: string;
  resolution?: string;
  lookupHostname?: (
    hostname: string,
  ) => Promise<Array<{ address: string; family: number }>>;
  fetchWithTimeout?: (
    url: string,
    init: RequestInit,
    timeoutMs: number | null,
  ) => Promise<Response>;
  timeoutMs?: number;
  maxInlineReferenceBytes?: number;
}) {
  return {
    contents: [
      {
        role: 'user',
        parts: [
          { text: input.prompt },
          ...(await Promise.all(
            input.images.map((image) =>
              mapGoogleImageReference(image, {
                fetchWithTimeout: input.fetchWithTimeout,
                lookupHostname: input.lookupHostname,
                maxInlineReferenceBytes: input.maxInlineReferenceBytes,
                timeoutMs: input.timeoutMs,
              }),
            ),
          )),
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      candidateCount: input.n,
      imageConfig: {
        aspectRatio: input.aspectRatio,
        imageSize: input.resolution,
      },
    },
  };
}

async function mapGoogleImageReference(
  image: CanonicalImageEditRequest['images'][number],
  policy: {
    fetchWithTimeout?: (
      url: string,
      init: RequestInit,
      timeoutMs: number | null,
    ) => Promise<Response>;
    lookupHostname?: (
      hostname: string,
    ) => Promise<Array<{ address: string; family: number }>>;
    maxInlineReferenceBytes?: number;
    timeoutMs?: number;
  },
) {
  if (!policy.fetchWithTimeout || !policy.lookupHostname) {
    if (image.type === 'asset') {
      throw new Error(
        'Gateway-managed image assets must be resolved before Google dispatch.',
      );
    }

    const parsedDataUrl = parseDataUrlReference(
      image.url,
      image.type === 'data_url' ? image.mimeType : undefined,
    );
    return {
      inline_data: {
        mime_type: parsedDataUrl.mimeType,
        data: parsedDataUrl.dataBase64,
      },
    };
  }

  const resolvedReference = await resolveGatewayImageReference(image, {
    mode: 'download-to-data-url',
    policy: {
      allowedMimeTypes: GOOGLE_SUPPORTED_IMAGE_MIME_TYPES,
      fetchWithTimeout: policy.fetchWithTimeout,
      lookupHostname: policy.lookupHostname,
      maxBytes: policy.maxInlineReferenceBytes ?? 0,
      timeoutMs: policy.timeoutMs ?? 0,
    },
  });
  const parsedDataUrl = parseDataUrlReference(
    resolvedReference.url,
    resolvedReference.mimeType,
  );

  return {
    inline_data: {
      mime_type: parsedDataUrl.mimeType,
      data: parsedDataUrl.dataBase64,
    },
  };
}
