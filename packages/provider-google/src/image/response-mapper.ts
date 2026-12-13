import type { GatewayImageGenerationResponse } from '@lxp/contracts';
import type { ProviderExecutionContext } from '@lxp/provider-sdk';
import { NANO_BANANA_3 } from '../cloud-access.js';

export interface GoogleGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
        fileData?: { fileUri?: string; mimeType?: string };
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
      }>;
    };
  }>;
  modelVersion?: string;
  promptFeedback?: {
    blockReason?: string;
    [key: string]: unknown;
  };
  responseId?: string;
  usageMetadata?: Record<string, unknown>;
}

export function mapGoogleGenerateContentResponse(
  requestedModel: string,
  context: ProviderExecutionContext,
  payload: GoogleGenerateContentResponse,
  outputUriPrefix?: string,
  resolution?: string,
): GatewayImageGenerationResponse {
  const images = [];
  const textOutputs: string[] = [];

  for (const candidate of payload.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (part.thought) continue;
      if (requestedModel === NANO_BANANA_3) {
        const file = part.fileData;
        if (
          outputUriPrefix &&
          file?.fileUri?.startsWith(outputUriPrefix) &&
          ['image/png', 'image/jpeg', 'image/svg+xml'].includes(
            file.mimeType ?? '',
          )
        ) {
          images.push({ storageUri: file.fileUri, mimeType: file.mimeType });
          continue;
        }
        if (
          outputUriPrefix ||
          (part.inlineData &&
            !['image/png', 'image/jpeg'].includes(
              part.inlineData.mimeType ?? '',
            ))
        )
          continue;
      }
      if (part.inlineData?.data) {
        images.push({
          b64Json: part.inlineData.data,
          mimeType: part.inlineData.mimeType,
        });
        continue;
      }

      if (part.text) {
        textOutputs.push(part.text);
      }
    }
  }

  if (!images.length) {
    throw new Error(
      payload.promptFeedback?.blockReason
        ? `Google Gemini image request was blocked: ${payload.promptFeedback.blockReason}.`
        : 'Google Gemini did not return any image data.',
    );
  }

  return {
    requestId: context.requestId,
    providerId: 'google',
    model: requestedModel,
    images,
    ...(requestedModel === NANO_BANANA_3 && {
      usage: {
        promptTokens: readTokenCount(payload.usageMetadata?.promptTokenCount),
        completionTokens: readTokenCount(
          payload.usageMetadata?.candidatesTokenCount,
        ),
        totalTokens: readTokenCount(payload.usageMetadata?.totalTokenCount),
        reasoningTokens: readTokenCount(
          payload.usageMetadata?.thoughtsTokenCount,
        ),
        resolution,
      },
    }),
    providerMetadata: {
      modelVersion: payload.modelVersion,
      responseId: payload.responseId,
      promptFeedback: payload.promptFeedback,
      ...(requestedModel !== NANO_BANANA_3 && { textOutputs }),
      usageMetadata: payload.usageMetadata,
    },
  };
}

function readTokenCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647
    ? value
    : undefined;
}
