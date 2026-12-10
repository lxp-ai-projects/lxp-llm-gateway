import {
  validatePublicHttpsImageUrl,
  parseDataUrlReference,
  ProviderHttpError,
  type ProviderExecutionContext,
} from '@lxp/provider-sdk';

export interface XAiVideoGenerationAcceptedPayload {
  request_id?: string;
}

export interface XAiVideoStatusPayload {
  request_id?: string;
  status?: string;
  model?: string;
  error?: string;
  video?: {
    url?: string;
    duration?: number;
    respect_moderation?: boolean;
  };
}

export class XAiVideoApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly requestTimeoutMs: number,
    private readonly lookupHostname: (
      hostname: string,
    ) => Promise<Array<{ address: string; family: number }>>,
  ) {}

  submitGeneration(context: ProviderExecutionContext, body: unknown) {
    return this.postJson(context, '/videos/generations', body);
  }

  submitEdit(context: ProviderExecutionContext, body: unknown) {
    return this.postJson(context, '/videos/edits', body);
  }

  submitExtension(context: ProviderExecutionContext, body: unknown) {
    return this.postJson(context, '/videos/extensions', body);
  }

  getVideoJob(context: ProviderExecutionContext, jobId: string) {
    return this.fetchWithTimeout(
      `${this.resolveBaseUrl(context)}/videos/${encodeURIComponent(jobId)}`,
      {
        headers: this.resolveHeaders(context),
      },
      this.requestTimeoutMs,
    );
  }

  async downloadVideoContent(context: ProviderExecutionContext, url: string) {
    const validatedUrl = await this.validateVideoArtifactUrl(url);

    return this.fetchWithTimeout(
      validatedUrl,
      {
        method: 'GET',
        redirect: 'error',
        signal: context.signal,
      },
      this.requestTimeoutMs,
    );
  }

  async validateVideoInput(value: string) {
    try {
      if (value.startsWith('data:')) {
        const { mimeType, dataBase64 } = parseDataUrlReference(value);
        if (!['image/png', 'image/jpeg', 'image/webp', 'video/mp4'].includes(mimeType) ||
          dataBase64.length > 16 * 1024 * 1024) throw new Error('Invalid inline media.');
        return;
      }
      await validatePublicHttpsImageUrl(value, { lookupHostname: this.lookupHostname });
    } catch {
      throw new ProviderHttpError('xAI video input requires a public HTTPS URL or a supported bounded data URL.', 400);
    }
  }

  private postJson(
    context: ProviderExecutionContext,
    path: string,
    body: unknown,
  ) {
    return this.fetchWithTimeout(
      `${this.resolveBaseUrl(context)}${path}`,
      {
        method: 'POST',
        redirect: 'error',
        signal: context.signal,
        headers: {
          'content-type': 'application/json',
          ...this.resolveHeaders(context),
        },
        body: JSON.stringify(body),
      },
      this.requestTimeoutMs,
    );
  }

  private resolveBaseUrl(context: ProviderExecutionContext): string {
    const providerAccess = context.providerAccess ?? {};
    return (providerAccess.baseUrl ?? this.baseUrl).replace(/\/$/, '');
  }

  private resolveHeaders(
    context: ProviderExecutionContext,
  ): Record<string, string> {
    const providerAccess = context.providerAccess ?? {};
    const headers = {
      ...providerAccess.headers,
    };

    if (providerAccess.apiKey && !headers.authorization) {
      headers.authorization = `Bearer ${providerAccess.apiKey}`;
    }

    return headers;
  }

  private async validateVideoArtifactUrl(rawUrl: string): Promise<string> {
    const parsedUrl = await validatePublicHttpsImageUrl(rawUrl, {
      lookupHostname: this.lookupHostname,
    });
    const hostname = parsedUrl.hostname.toLowerCase();

    if (hostname !== 'x.ai' && !hostname.endsWith('.x.ai')) {
      throw new Error(
        'xAI video download URLs must be owned by x.ai or a trusted x.ai subdomain.',
      );
    }

    return parsedUrl.toString();
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number | null,
  ): Promise<Response> {
    if (timeoutMs === null || timeoutMs <= 0) {
      return fetch(url, init);
    }

    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        signal: init.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
      });
    } catch (error) {
      if (timeout.aborted) {
        throw new ProviderHttpError(`xAI request timed out after ${timeoutMs} ms.`, 504);
      }

      throw error;
    }
  }
}
