import {
  fetchDiscoveryPage,
  ProviderHttpError,
  type ProviderExecutionContext,
  type ProviderModel,
} from '@lxp/provider-sdk';
import { getGoogleImageModelDescriptor } from './catalog.js';
import { buildGoogleVideoCatalog } from '../video/catalog.js';
import {
  GOOGLE_CLOUD_ORIGIN,
  NANO_BANANA_3,
  resolveGoogleCloudAccess,
} from '../cloud-access.js';

// Models explicitly handled by the adapter's chat reasoning mapping.
export const CHAT_WITH_OPTIONAL_REASONING = new Set(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);

export class GoogleImageApiClient {
  constructor(
    private readonly openAiBaseUrl: string,
    private readonly nativeBaseUrl: string,
    private readonly requestTimeoutMs: number,
  ) {}

  async listModels(
    context: ProviderExecutionContext,
  ): Promise<ProviderModel[]> {
    const cloud = resolveGoogleCloudAccess(context);
    if (cloud) return this.listPublisherModels(cloud);
    const baseUrl = this.resolveNativeBaseUrl(context);
    const headers = this.resolveNativeHeaders(context);
    const models = new Map<string, ProviderModel>();
    const tokens = new Set<string>();
    const video = buildGoogleVideoCatalog();
    const refreshedAt = new Date().toISOString();
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({ pageSize: '100' });
      if (pageToken) query.set('pageToken', pageToken);
      const payload = (await fetchDiscoveryPage(
        `${baseUrl}/models?${query}`,
        headers,
      )) as {
        nextPageToken?: string;
        models?: Array<{
          name: string;
          displayName?: string;
          description?: string;
          version?: string;
          baseModelId?: string;
          supportedGenerationMethods?: string[];
          inputTokenLimit?: number;
          outputTokenLimit?: number;
        }>;
      };
      if (
        !Array.isArray(payload.models) ||
        payload.models.some((model) => !/^models\/[^/]+$/.test(model?.name))
      ) {
        throw new Error('Invalid Gemini Developer API model listing.');
      }
      for (const model of payload.models) {
        const id = model.name.slice('models/'.length);
        const methods = model.supportedGenerationMethods ?? [];
        const enrichment =
          (id !== NANO_BANANA_3 &&
            methods.includes('generateContent') &&
            getGoogleImageModelDescriptor(id)) ||
          video.models.find((entry) => entry.id === id);
        const operations: NonNullable<ProviderModel['discovery']>['supportedOperations'] =
          enrichment?.capabilities.supportsVideoGeneration
            ? ['video-generation']
            : enrichment
              ? ['image-generation', 'image-edit']
              : methods.includes('generateContent') && CHAT_WITH_OPTIONAL_REASONING.has(id)
                ? ['chat']
                : undefined;
        models.set(id, {
          id,
          displayName: model.displayName ?? enrichment?.displayName ?? id,
          capabilities: enrichment?.capabilities,
          discovery: {
            source: 'gemini-developer-api',
            availability: 'catalog-visible',
            refreshedAt,
            stale: false,
            version: model.version,
            description: model.description,
            apiMethods: methods,
            supportedOperations: operations,
            executableOperations: operations,
            inputTokenLimit: model.inputTokenLimit,
            outputTokenLimit: model.outputTokenLimit,
          },
        });
      }
      pageToken = payload.nextPageToken;
      if (pageToken && (tokens.has(pageToken) || tokens.size >= 49)) {
        throw new Error(
          'Gemini Developer API model pagination did not complete.',
        );
      }
      if (pageToken) tokens.add(pageToken);
    } while (pageToken);
    return [...models.values()];
  }

  private async listPublisherModels(
    cloud: NonNullable<ReturnType<typeof resolveGoogleCloudAccess>>,
  ) {
    const models = new Map<string, ProviderModel>();
    const tokens = new Set<string>();
    const refreshedAt = new Date().toISOString();
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        pageSize: '100',
        listAllVersions: 'true',
      });
      if (pageToken) query.set('pageToken', pageToken);
      const payload = (await fetchDiscoveryPage(
        `${GOOGLE_CLOUD_ORIGIN}/v1beta1/publishers/google/models?${query}`,
        { ...cloud.headers, 'x-goog-user-project': cloud.project },
      )) as {
        publisherModels?: Array<{ name: string; versionId?: string }>;
        nextPageToken?: string;
      };
      if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload) ||
        (payload.publisherModels !== undefined &&
          !Array.isArray(payload.publisherModels))
      ) {
        throw new Error('Invalid Google Cloud publisher model listing.');
      }
      for (const model of payload.publisherModels ?? []) {
        const id = /^publishers\/google\/models\/([^/]+)$/.exec(
          model?.name,
        )?.[1];
        if (!id) throw new Error('Invalid Google Cloud publisher model name.');
        const enrichment =
          id === NANO_BANANA_3 ? getGoogleImageModelDescriptor(id) : undefined;
        models.set(id, {
          id,
          displayName: enrichment?.displayName ?? id,
          capabilities: enrichment?.capabilities,
          discovery: {
            source: 'google-cloud-publisher',
            availability: 'unknown',
            refreshedAt,
            stale: false,
            version: model.versionId,
            apiMethods: enrichment ? ['generateContent'] : undefined,
            supportedOperations: enrichment
              ? ['image-generation', 'image-edit']
              : undefined,
            executableOperations: enrichment
              ? ['image-generation', 'image-edit']
              : [],
            inputModalities: enrichment
              ? ['text', 'image', 'video']
              : undefined,
            outputModalities: enrichment ? ['text', 'image'] : undefined,
          },
        });
      }
      pageToken = payload.nextPageToken;
      if (pageToken && (tokens.has(pageToken) || tokens.size >= 49)) {
        throw new Error(
          'Google Cloud publisher model pagination did not complete.',
        );
      }
      if (pageToken) tokens.add(pageToken);
    } while (pageToken);
    return [...models.values()];
  }

  async postGenerateContent(
    context: ProviderExecutionContext,
    model: string,
    body: unknown,
  ): Promise<Response> {
    const cloud = resolveGoogleCloudAccess(context);
    if ((model === NANO_BANANA_3) !== Boolean(cloud)) {
      throw new ProviderHttpError(
        'Nano Banana 3 requires a Google Cloud global OAuth credential. Other image models use Gemini Developer API credentials.',
        400,
      );
    }
    if (cloud) {
      const request = body as {
        contents?: Array<{
          parts?: Array<{ fileData?: { fileUri?: string } }>;
        }>;
        outputConfig?: { outputUriPrefix?: string };
      };
      const locations = (request.contents ?? []).flatMap((content) =>
        (content.parts ?? []).flatMap((part) =>
          part.fileData?.fileUri ? [part.fileData.fileUri] : [],
        ),
      );
      if (request.outputConfig?.outputUriPrefix)
        locations.push(request.outputConfig.outputUriPrefix);
      if (
        locations.some(
          (location) =>
            !cloud.storagePrefixes.some((prefix) =>
              location.startsWith(prefix),
            ),
        )
      ) {
        throw new ProviderHttpError(
          'The Cloud Storage location is outside this credential’s allowed prefixes.',
          400,
        );
      }
      const response = await fetch(
        `${cloud.baseUrl}/publishers/google/models/${model}:generateContent`,
        {
          method: 'POST',
          redirect: 'error',
          headers: { 'content-type': 'application/json', ...cloud.headers },
          body: JSON.stringify(body),
          signal: context.signal
            ? AbortSignal.any([
                context.signal,
                AbortSignal.timeout(Math.max(300_000, this.requestTimeoutMs)),
              ])
            : AbortSignal.timeout(Math.max(300_000, this.requestTimeoutMs)),
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        const message = response.status === 401
          ? 'Google Cloud rejected the OAuth access token. Update the selected credential.'
          : response.status === 403
            ? 'Google Cloud denied model or Cloud Storage access for this credential.'
            : `Google Cloud image request returned HTTP ${response.status}.`;
        throw new ProviderHttpError(message, response.status);
      }
      return response;
    }
    return this.fetchWithTimeout(
      `${this.resolveNativeBaseUrl(context)}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          ...this.resolveNativeHeaders(context),
        },
        body: JSON.stringify(body),
      },
      this.requestTimeoutMs,
    );
  }

  fetchReference(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
    return this.fetchWithTimeout(url, init, timeoutMs);
  }

  private resolveOpenAiBaseUrl(context: ProviderExecutionContext): string {
    const providerAccess = context.providerAccess ?? {};
    return (providerAccess.baseUrl ?? this.openAiBaseUrl).replace(/\/$/, '');
  }

  private resolveNativeBaseUrl(context: ProviderExecutionContext): string {
    const providerAccess = context.providerAccess ?? {};
    const configuredBaseUrl =
      providerAccess.headers?.['x-google-native-base-url'] ??
      providerAccess.headers?.['X-Google-Native-Base-Url'];

    if (configuredBaseUrl) {
      return configuredBaseUrl.replace(/\/$/, '');
    }

    const resolvedBaseUrl = this.resolveOpenAiBaseUrl(context);
    if (resolvedBaseUrl.endsWith('/openai')) {
      return resolvedBaseUrl.slice(0, -'/openai'.length);
    }

    return this.nativeBaseUrl;
  }

  private resolveNativeHeaders(
    context: ProviderExecutionContext,
  ): Record<string, string> {
    const providerAccess = context.providerAccess ?? {};
    const headers = {
      ...providerAccess.headers,
    };

    delete headers.authorization;

    if (providerAccess.apiKey && !headers['x-goog-api-key']) {
      headers['x-goog-api-key'] = providerAccess.apiKey;
    }

    delete headers['x-google-native-base-url'];
    delete headers['X-Google-Native-Base-Url'];

    return headers;
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number | null,
  ): Promise<Response> {
    if (timeoutMs === null || timeoutMs <= 0) {
      return fetch(url, init);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new Error(
          `Google Gemini request timed out after ${timeoutMs} ms.`,
        );
      }

      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
