import type {
  GatewayVideoGenerationJob,
  GatewayVideoGenerationRequest,
} from '@lxp/contracts';
import {
  ProviderHttpError,
  type ProviderExecutionContext,
} from '@lxp/provider-sdk';

import { XAiVideoApiClient } from './api-client.js';
import { buildXAiVideoGenerationRequest } from './request-mapper.js';
import { mapXAiAcceptedVideoJob, mapXAiVideoJob } from './response-mapper.js';

export class XAiVideoGenerationService {
  constructor(private readonly client: XAiVideoApiClient) {}

  async submit(
    request: GatewayVideoGenerationRequest,
    context: ProviderExecutionContext,
  ): Promise<GatewayVideoGenerationJob> {
    const mappedRequest = await buildXAiVideoGenerationRequest(request, (url, kind) =>
      this.client.validateVideoInput(url, kind),
    );
    const response =
      mappedRequest.endpoint === '/videos/edits'
        ? await this.client.submitEdit(context, mappedRequest.body)
        : mappedRequest.endpoint === '/videos/extensions'
          ? await this.client.submitExtension(context, mappedRequest.body)
          : await this.client.submitGeneration(context, mappedRequest.body);

    if (!response.ok) {
      throw await this.videoError('submission', response);
    }

    const payload = await this.client.readJson<Parameters<typeof mapXAiAcceptedVideoJob>[2]>(response, context);
    return {
      ...mapXAiAcceptedVideoJob(
        request.model ?? 'unknown-model',
        context,
        payload,
      ),
      prompt: request.prompt,
      providerMetadata: {
        requestId: payload.request_id,
        upstreamStatus: 'pending',
        resolution: request.resolution,
        resolutionMode:
          request.resolution === '1080p'
            ? request.model === 'grok-imagine-video-1.5-lite'
              ? 'upscaled'
              : 'native'
            : undefined,
      },
    };
  }

  async getJob(
    requestedModel: string,
    jobId: string,
    prompt: string,
    context: ProviderExecutionContext,
  ): Promise<GatewayVideoGenerationJob> {
    const response = await this.client.getVideoJob(context, jobId);

    if (!response.ok) {
      throw await this.videoError('status lookup', response);
    }

    const payload = await this.client.readJson<Parameters<typeof mapXAiVideoJob>[2]>(response, context);
    return {
      ...mapXAiVideoJob(requestedModel, context, {
        ...payload,
        request_id: payload.request_id ?? jobId,
      }),
      prompt,
    };
  }

  async downloadOutput(
    requestedModel: string,
    jobId: string,
    outputIndex: number,
    context: ProviderExecutionContext,
  ): Promise<ReadableStream<Uint8Array>> {
    const job = await this.getJob(requestedModel, jobId, '', context);
    const contentUrl = job.outputs[outputIndex]?.contentUrl;
    if (!contentUrl) {
      throw new Error(`xAI video output ${outputIndex} is not available yet.`);
    }

    const response = await this.client.downloadVideoContent(
      context,
      contentUrl,
    );
    if (!response.ok) {
      throw await this.videoError('download', response);
    }

    const mimeType = response.headers
      .get('content-type')
      ?.split(';')[0]
      ?.trim()
      .toLowerCase();
    if (!response.body || mimeType !== 'video/mp4') {
      await response.body?.cancel();
      throw new Error('xAI video download did not include an MP4 body.');
    }

    const reader = response.body.getReader();
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await reader.read();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        } catch (error) {
          context.signal?.throwIfAborted();
          throw new ProviderHttpError('xAI video download interrupted.',
            error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name) ? 504 : 502);
        }
      },
      cancel: (reason) => reader.cancel(reason),
    });
  }

  private async videoError(operation: string, response: Response) {
    await response.body?.cancel().catch(() => undefined);
    const retryAfter = response.headers.get('retry-after');
    const retryAfterMs =
      retryAfter === null
        ? undefined
        : /^\d+$/.test(retryAfter)
          ? Number(retryAfter) * 1000
          : Math.max(0, Date.parse(retryAfter) - Date.now());
    return new ProviderHttpError(
      `xAI video ${operation} returned HTTP ${response.status}.`,
      response.status,
      Number.isFinite(retryAfterMs) ? { retryAfterMs } : undefined,
    );
  }
}
