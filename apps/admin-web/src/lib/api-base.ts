import { DEFAULT_STREAM_IDLE_TIMEOUT_MS } from './chat-stream';
import { shouldAttemptSessionRefresh } from './http-auth';
import type {
  GatewayChatProviderOptions,
  GatewayChatReasoningRequest,
  GatewayChatStreamChunk,
  GatewayChatStreamResult,
} from './api-client.types';

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  );
}

function resolveApiBaseUrl(
  explicitUrl: string | undefined,
  fallbackPort: number,
): string {
  if (typeof window === 'undefined') {
    return explicitUrl ?? `http://localhost:${fallbackPort}`;
  }

  const currentUrl = new URL(window.location.origin);
  const configuredUrl = explicitUrl
    ? new URL(explicitUrl)
    : new URL(`http://localhost:${fallbackPort}`);
  const hostnameMismatch = configuredUrl.hostname !== currentUrl.hostname;
  const shouldPreferCurrentHost =
    hostnameMismatch &&
    (isLoopbackHost(configuredUrl.hostname) ||
      isLoopbackHost(currentUrl.hostname));

  if (shouldPreferCurrentHost) {
    configuredUrl.protocol = currentUrl.protocol;
    configuredUrl.hostname = isLoopbackHost(currentUrl.hostname)
      ? 'localhost'
      : currentUrl.hostname;
  }

  return configuredUrl.toString().replace(/\/$/, '');
}

function resolveAdminApiBaseUrl(explicitUrl: string | undefined): string {
  if (explicitUrl) {
    return resolveApiBaseUrl(explicitUrl, 3002);
  }

  if (typeof window === 'undefined') {
    return 'http://localhost:3002';
  }

  if (isLoopbackHost(window.location.hostname)) {
    return 'http://localhost:3002';
  }

  return window.location.origin.replace(/\/$/, '');
}

export const adminApiUrl = resolveAdminApiBaseUrl(
  import.meta.env.VITE_ADMIN_API_URL,
);
export const gatewayApiUrl = resolveApiBaseUrl(
  import.meta.env.VITE_GATEWAY_API_URL,
  3001,
);
let refreshInFlight: Promise<void> | null = null;
export const SESSION_TIMEOUT_MESSAGE_STORAGE_KEY =
  'lxp.session-timeout-message';
export const SESSION_TIMEOUT_MESSAGE_CODE = 'SESSION_EXPIRED';

export type ParsedApiError = {
  status: number;
  message: string;
  code?: string;
  action?: string;
};

export async function request<T>(
  url: string,
  init?: RequestInit & {
    timeoutMs?: number;
    skipSessionRefresh?: boolean;
  },
): Promise<T> {
  return requestWithSessionRefresh<T>(url, init, false);
}

async function requestWithSessionRefresh<T>(
  url: string,
  init:
    | (RequestInit & {
        timeoutMs?: number;
        skipSessionRefresh?: boolean;
      })
    | undefined,
  hasRetried: boolean,
): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = init?.timeoutMs ?? 30000;
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      credentials: init?.credentials ?? 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: init?.signal ?? controller.signal,
    }).finally(() => window.clearTimeout(timeoutId));

    if (response.status === 204) {
      return undefined as T;
    }

    if (!response.ok) {
      if (
        !init?.skipSessionRefresh &&
        shouldAttemptSessionRefresh(response.status, hasRetried)
      ) {
        await refreshBrowserSession(url);
        return requestWithSessionRefresh(url, init, true);
      }

      const body = await response.text();
      throw createApiError(body, response.status);
    }

    return response.json() as Promise<T>;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(
        'The request timed out before the gateway returned a response.',
        { cause: error },
      );
    }

    if (error instanceof TypeError) {
      throw new Error(formatFetchFailureMessage(url), { cause: error });
    }

    throw error;
  }
}

export async function refreshBrowserSession(
  preferredRequestUrl?: string,
): Promise<void> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const response = await fetch(resolveRefreshUrl(preferredRequestUrl), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    if (!response.ok) {
      const body = await response.text();
      const errorMessage =
        body || `Session refresh failed with ${response.status}`;
      handleSessionRefreshFailure(errorMessage);
      throw new Error(errorMessage);
    }
  })();

  try {
    await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

function handleSessionRefreshFailure(message: string): void {
  const normalizedMessage = message.toLowerCase();
  const isTimeout =
    normalizedMessage.includes('refresh token is required') ||
    normalizedMessage.includes('invalid or expired token');

  if (!isTimeout || typeof window === 'undefined') {
    return;
  }

  window.sessionStorage.setItem(
    SESSION_TIMEOUT_MESSAGE_STORAGE_KEY,
    SESSION_TIMEOUT_MESSAGE_CODE,
  );

  const loginUrl = new URL('/login', window.location.origin);
  window.location.assign(loginUrl.toString());
}

function resolveRefreshUrl(preferredRequestUrl?: string): string {
  const refreshUrl = new URL(`${adminApiUrl}/api/v1/auth/refresh`);
  if (!preferredRequestUrl) {
    return refreshUrl.toString();
  }

  try {
    const preferredUrl = new URL(preferredRequestUrl, window.location.origin);
    const shouldPreferRequestHost =
      refreshUrl.hostname !== preferredUrl.hostname &&
      (isLoopbackHost(refreshUrl.hostname) ||
        isLoopbackHost(preferredUrl.hostname));

    if (shouldPreferRequestHost) {
      refreshUrl.protocol = preferredUrl.protocol;
      refreshUrl.hostname = preferredUrl.hostname;
    }
  } catch {
    // Ignore malformed request URLs and fall back to the configured admin API origin.
  }

  return refreshUrl.toString();
}

export async function requestBlobWithSessionRefresh(
  url: string,
  init: RequestInit | undefined,
  hasRetried: boolean,
): Promise<{ blob: Blob; fileName: string | null }> {
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
  }).catch((error: unknown) => {
    if (error instanceof TypeError) {
      throw new Error(formatFetchFailureMessage(url));
    }

    throw error;
  });

  if (!response.ok) {
    if (shouldAttemptSessionRefresh(response.status, hasRetried)) {
      await refreshBrowserSession(url);
      return requestBlobWithSessionRefresh(url, init, true);
    }

    const body = await response.text();
    throw createApiError(body, response.status);
  }

  return {
    blob: await response.blob(),
    fileName: extractContentDispositionFileName(
      response.headers.get('content-disposition'),
    ),
  };
}

export async function uploadFileWithSessionRefresh<T>(
  url: string,
  file: File,
  hasRetried: boolean,
): Promise<T> {
  const formData = new FormData();
  formData.set('file', file);

  const response = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  }).catch((error: unknown) => {
    if (error instanceof TypeError) {
      throw new Error(formatFetchFailureMessage(url));
    }

    throw error;
  });

  if (!response.ok) {
    if (shouldAttemptSessionRefresh(response.status, hasRetried)) {
      await refreshBrowserSession(url);
      return uploadFileWithSessionRefresh<T>(url, file, true);
    }

    const body = await response.text();
    throw createApiError(body, response.status);
  }

  return response.json() as Promise<T>;
}

function extractContentDispositionFileName(
  headerValue: string | null,
): string | null {
  if (!headerValue) {
    return null;
  }

  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1]);
  }

  const standardMatch = headerValue.match(/filename="([^"]+)"/i);
  return standardMatch?.[1] ?? null;
}

function parseServerSentEventBlock(block: string): string | null {
  const dataLines = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).replace(/^ /, ''));

  if (!dataLines.length) {
    return null;
  }

  return dataLines.join('\n');
}

function createApiError(body: string, status: number): Error & ParsedApiError {
  const parsed = parseApiError(body, status);
  const error = new Error(parsed.message) as Error & ParsedApiError;
  error.status = parsed.status;
  error.code = parsed.code;
  error.action = parsed.action;
  return error;
}

function parseApiError(body: string, status: number): ParsedApiError {
  const trimmedBody = body.trim();
  if (!trimmedBody) {
    return {
      status,
      message: `Request failed with ${status}`,
    };
  }

  try {
    const parsed = JSON.parse(trimmedBody) as {
      code?: string;
      message?: string | string[];
      error?:
        | string
        | {
            code?: string;
            message?: string;
            action?: string;
          };
      statusCode?: number;
    };

    if (parsed.error && typeof parsed.error === 'object') {
      const message =
        typeof parsed.error.message === 'string' && parsed.error.message.trim()
          ? parsed.error.message.trim()
          : `Request failed with ${status}`;
      return {
        status,
        message,
        code: parsed.error.code,
        action: parsed.error.action,
      };
    }

    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return {
        status,
        message: parsed.message.trim(),
        code: parsed.code,
      };
    }

    if (
      Array.isArray(parsed.message) &&
      parsed.message.every((entry) => typeof entry === 'string')
    ) {
      return {
        status,
        message: parsed.message.join(', ').trim(),
      };
    }

    if (typeof parsed.error === 'string' && parsed.statusCode) {
      return {
        status,
        message: `${parsed.error}: ${trimmedBody}`,
      };
    }
  } catch {
    // The body is not JSON, fall back to raw text below.
  }

  return {
    status,
    message: trimmedBody || `Request failed with ${status}`,
  };
}

function formatFetchFailureMessage(url: string): string {
  try {
    const target = new URL(url);
    const serviceName =
      target.port === '3001'
        ? 'gateway-api'
        : target.port === '3002'
          ? 'admin-api'
          : 'API service';

    return `${serviceName} is unreachable at ${target.origin}. Verify that the local dev service is running and that the configured API URL is correct.`;
  } catch {
    return `The API request failed before reaching the server (${url}). Verify that the local dev service is running and that the configured API URL is correct.`;
  }
}

export async function chatStreamWithSessionRefresh(
  payload: {
    providerId?: string;
    model?: string;
    maxOutputTokens?: number;
    reasoning?: GatewayChatReasoningRequest;
    providerOptions?: GatewayChatProviderOptions;
    stream: true;
    messages: Array<{
      role: 'user' | 'assistant' | 'system';
      content: string;
      reasoningContent?: string;
      reasoningDetails?: unknown;
    }>;
  },
  handlers: {
    onChunk: (chunk: GatewayChatStreamChunk) => void;
  },
  hasRetried: boolean,
  baseUrl = gatewayApiUrl,
): Promise<GatewayChatStreamResult> {
  const controller = new AbortController();
  let idleTimeoutId: number | undefined;
  const resetIdleTimeout = () => {
    if (idleTimeoutId) {
      window.clearTimeout(idleTimeoutId);
    }

    idleTimeoutId = window.setTimeout(
      () => controller.abort(),
      DEFAULT_STREAM_IDLE_TIMEOUT_MS,
    );
  };

  resetIdleTimeout();

  const chatUrl = `${baseUrl}/api/v1/chat`;
  const response = await fetch(chatUrl, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(payload),
    signal: controller.signal,
  }).catch((error: unknown) => {
    if (error instanceof TypeError) {
      throw new Error(formatFetchFailureMessage(chatUrl));
    }

    throw error;
  });

  if (!response.ok) {
    if (shouldAttemptSessionRefresh(response.status, hasRetried)) {
      await refreshBrowserSession(chatUrl);
      return chatStreamWithSessionRefresh(payload, handlers, true, baseUrl);
    }

    const body = await response.text();
    throw createApiError(body, response.status);
  }

  if (!response.body) {
    throw new Error('The gateway stream did not include a response body.');
  }

  const requestId = response.headers.get('x-request-id') ?? undefined;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedReasoning = false;
  let receivedContent = false;
  let finishReason: string | null | undefined;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        const finalData = parseServerSentEventBlock(buffer);
        if (finalData && finalData !== '[DONE]') {
          const parsed = JSON.parse(finalData) as {
            choices?: Array<{
              delta?: {
                reasoning?: string;
                reasoning_content?: string;
                reasoning_details?: unknown;
                content?: string;
              };
              finish_reason?: string | null;
            }>;
          };

          const choice = parsed.choices?.[0];
          const delta = choice?.delta;
          const reasoningDelta = delta?.reasoning ?? delta?.reasoning_content;
          finishReason = choice?.finish_reason ?? finishReason;
          receivedReasoning ||= Boolean(reasoningDelta);
          receivedContent ||= Boolean(delta?.content);

          handlers.onChunk({
            requestId,
            reasoningDelta,
            reasoningDetailsDelta: delta?.reasoning_details,
            contentDelta: delta?.content,
            finishReason: choice?.finish_reason,
          });
        }
        break;
      }

      resetIdleTimeout();
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';

      for (const part of parts) {
        const data = parseServerSentEventBlock(part);
        if (!data || data === '[DONE]') {
          continue;
        }

        const parsed = JSON.parse(data) as {
          choices?: Array<{
            delta?: {
              reasoning?: string;
              reasoning_content?: string;
              reasoning_details?: unknown;
              content?: string;
            };
            finish_reason?: string | null;
          }>;
        };

        const choice = parsed.choices?.[0];
        const delta = choice?.delta;
        const reasoningDelta = delta?.reasoning ?? delta?.reasoning_content;
        finishReason = choice?.finish_reason ?? finishReason;
        receivedReasoning ||= Boolean(reasoningDelta);
        receivedContent ||= Boolean(delta?.content);

        handlers.onChunk({
          requestId,
          reasoningDelta,
          reasoningDetailsDelta: delta?.reasoning_details,
          contentDelta: delta?.content,
          finishReason: choice?.finish_reason,
        });
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(
        `The gateway stream went idle for more than ${DEFAULT_STREAM_IDLE_TIMEOUT_MS / 1000} seconds.`,
        { cause: error },
      );
    }

    throw error;
  } finally {
    if (idleTimeoutId) {
      window.clearTimeout(idleTimeoutId);
    }
  }

  return {
    requestId,
    receivedReasoning,
    receivedContent,
    finishReason,
  };
}
