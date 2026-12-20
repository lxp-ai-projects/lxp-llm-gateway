import {
  adminApiUrl,
  chatStreamWithSessionRefresh,
  gatewayApiUrl,
  request,
  requestBlobWithSessionRefresh,
} from './api-base';
import type {
  GatewayChatProviderOptions,
  GatewayChatReasoningRequest,
  GatewayChatMessage,
  GatewayChatResponse,
  GatewayChatStreamChunk,
  GatewayChatStreamResult,
  GatewayImageAssetListResponse,
  GatewayImageAssetSummary,
  GatewayImageAssetUpdateRequest,
  GatewayImageCatalogResponse,
  GatewayImageGenerationResponse,
  GatewayImageHistoryResponse,
  GatewayImageReference,
  ProviderModelSummary,
  GatewayVideoAssetSaveResponse,
  GatewayVideoCatalogResponse,
  GatewayVideoGenerationJob,
  GatewayVideoHistoryResponse,
  GatewayVideoFrameImageReference,
  GatewayVideoReference,
} from './api-client.types';

const IMAGE_REQUEST_TIMEOUT_MS = 300000;
const gatewayControlPlaneUrl = adminApiUrl;

export const gatewayApiClient = {
  async getHealth(): Promise<{ status: string }> {
    return request<{ status: string }>(`${gatewayApiUrl}/api/v1/health`);
  },

  async getImageCatalog(): Promise<GatewayImageCatalogResponse> {
    return request<GatewayImageCatalogResponse>(
      `${gatewayControlPlaneUrl}/api/v1/images/catalog`,
    );
  },

  async getVideoCatalog(): Promise<GatewayVideoCatalogResponse> {
    return request<GatewayVideoCatalogResponse>(
      `${gatewayControlPlaneUrl}/api/v1/videos/catalog`,
    );
  },

  async getModels(providerId = 'nanogpt'): Promise<{
    providerId: string;
    models: ProviderModelSummary[];
  }> {
    const endpoint = providerId
      ? `${gatewayControlPlaneUrl}/api/v1/models?providerId=${encodeURIComponent(providerId)}`
      : `${gatewayControlPlaneUrl}/api/v1/models`;

    return request(endpoint);
  },

  async getGatewayModels(providerId?: string): Promise<{
    providerId: string;
    models: ProviderModelSummary[];
  }> {
    const endpoint = providerId
      ? `${gatewayApiUrl}/api/v1/models?providerId=${encodeURIComponent(providerId)}`
      : `${gatewayApiUrl}/api/v1/models`;
    return request(endpoint);
  },

  async chat(payload: {
    providerId?: string;
    model?: string;
    maxOutputTokens?: number;
    reasoning?: GatewayChatReasoningRequest;
    providerOptions?: GatewayChatProviderOptions;
    stream: false;
    messages: GatewayChatMessage[];
  }): Promise<GatewayChatResponse> {
    return request<GatewayChatResponse>(
      `${gatewayControlPlaneUrl}/api/v1/chat`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: 90000,
      },
    );
  },

  async chatStream(
    payload: {
      providerId?: string;
      model?: string;
      maxOutputTokens?: number;
      reasoning?: GatewayChatReasoningRequest;
      providerOptions?: GatewayChatProviderOptions;
      stream: true;
      messages: GatewayChatMessage[];
    },
    handlers: {
      onChunk: (chunk: GatewayChatStreamChunk) => void;
    },
  ): Promise<GatewayChatStreamResult> {
    return chatStreamWithSessionRefresh(
      payload,
      handlers,
      false,
      gatewayControlPlaneUrl,
    );
  },

  async generateImage(payload: {
    providerId?: string;
    model?: string;
    prompt: string;
    n?: number;
    aspectRatio?: string;
    responseFormat?: 'url' | 'b64_json';
    resolution?: string;
    background?: string;
    quality?: string;
    moderation?: string;
    outputFormat?: string;
    outputCompression?: number;
  }): Promise<GatewayImageGenerationResponse> {
    return request<GatewayImageGenerationResponse>(
      `${gatewayControlPlaneUrl}/api/v1/images/generations`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: IMAGE_REQUEST_TIMEOUT_MS,
      },
    );
  },

  async editImage(payload: {
    providerId?: string;
    model?: string;
    prompt: string;
    images: GatewayImageReference[];
    n?: number;
    aspectRatio?: string;
    responseFormat?: 'url' | 'b64_json';
    resolution?: string;
    background?: string;
    quality?: string;
    moderation?: string;
    outputFormat?: string;
    outputCompression?: number;
    inputFidelity?: string;
  }): Promise<GatewayImageGenerationResponse> {
    return request<GatewayImageGenerationResponse>(
      `${gatewayControlPlaneUrl}/api/v1/images/edits`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: IMAGE_REQUEST_TIMEOUT_MS,
      },
    );
  },

  async uploadImageAsset(payload: {
    dataUrl: string;
    label?: string;
  }): Promise<{ asset: GatewayImageAssetSummary }> {
    return request<{ asset: GatewayImageAssetSummary }>(
      `${gatewayControlPlaneUrl}/api/v1/images/assets`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: 90000,
      },
    );
  },

  async getImageAssets(): Promise<GatewayImageAssetListResponse> {
    return request<GatewayImageAssetListResponse>(
      `${gatewayControlPlaneUrl}/api/v1/images/assets`,
    );
  },

  async getImageAssetContent(assetId: string, signal: AbortSignal) {
    const { blob } = await requestBlobWithSessionRefresh(
      `${gatewayControlPlaneUrl}/api/v1/images/assets/${encodeURIComponent(assetId)}/content`,
      { signal, cache: 'no-store', redirect: 'error' },
      false,
    );
    return blob;
  },

  async setImageAssetSaved(
    assetId: string,
    saved: boolean,
  ): Promise<{ asset: GatewayImageAssetSummary }> {
    return request<{ asset: GatewayImageAssetSummary }>(
      `${gatewayControlPlaneUrl}/api/v1/images/assets/${encodeURIComponent(assetId)}/save`,
      {
        method: 'PATCH',
        body: JSON.stringify({ saved }),
      },
    );
  },

  async deleteImageAsset(assetId: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(
      `${gatewayControlPlaneUrl}/api/v1/images/assets/${encodeURIComponent(assetId)}`,
      {
        method: 'DELETE',
      },
    );
  },

  async updateImageAsset(
    assetId: string,
    payload: GatewayImageAssetUpdateRequest,
  ): Promise<{ asset: GatewayImageAssetSummary }> {
    return request<{ asset: GatewayImageAssetSummary }>(
      `${gatewayControlPlaneUrl}/api/v1/images/assets/${encodeURIComponent(assetId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
  },

  async deleteImageJob(jobId: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(
      `${gatewayControlPlaneUrl}/api/v1/images/jobs/${encodeURIComponent(jobId)}`,
      { method: 'DELETE' },
    );
  },

  async getImageHistory(page = 1): Promise<GatewayImageHistoryResponse> {
    return request<GatewayImageHistoryResponse>(
      `${gatewayControlPlaneUrl}/api/v1/images/history?page=${encodeURIComponent(String(page))}`,
    );
  },

  async generateVideo(payload: {
    providerId?: string;
    model?: string;
    idempotencyKey?: string;
    prompt: string;
    durationSeconds?: number;
    aspectRatio?: string;
    resolution?: string;
    size?: string;
    generateAudio?: boolean;
    seed?: number;
    frameImages?: GatewayVideoFrameImageReference[];
    referenceImages?: GatewayVideoReference[];
    providerOptions?: Record<string, unknown>;
  }): Promise<GatewayVideoGenerationJob> {
    return request<GatewayVideoGenerationJob>(
      `${gatewayControlPlaneUrl}/api/v1/videos/generations`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: IMAGE_REQUEST_TIMEOUT_MS,
      },
    );
  },

  async getVideoJob(jobId: string): Promise<GatewayVideoGenerationJob> {
    return request<GatewayVideoGenerationJob>(
      `${gatewayControlPlaneUrl}/api/v1/videos/jobs/${encodeURIComponent(jobId)}`,
      {
        timeoutMs: 90000,
      },
    );
  },

  async cancelVideoJob(jobId: string): Promise<GatewayVideoGenerationJob> {
    return request<GatewayVideoGenerationJob>(
      `${gatewayControlPlaneUrl}/api/v1/videos/jobs/${encodeURIComponent(jobId)}/cancel`,
      {
        method: 'PATCH',
      },
    );
  },

  async deleteVideoJob(jobId: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(
      `${gatewayControlPlaneUrl}/api/v1/videos/jobs/${encodeURIComponent(jobId)}`,
      {
        method: 'DELETE',
      },
    );
  },

  async setVideoAssetSaved(
    assetId: string,
    saved: boolean,
  ): Promise<GatewayVideoAssetSaveResponse> {
    return request<GatewayVideoAssetSaveResponse>(
      `${gatewayControlPlaneUrl}/api/v1/videos/assets/${encodeURIComponent(assetId)}/save`,
      {
        method: 'PATCH',
        body: JSON.stringify({ saved }),
      },
    );
  },

  async getVideoHistory(page = 1): Promise<GatewayVideoHistoryResponse> {
    return request<GatewayVideoHistoryResponse>(
      `${gatewayControlPlaneUrl}/api/v1/videos/history?page=${encodeURIComponent(String(page))}`,
    );
  },
};
