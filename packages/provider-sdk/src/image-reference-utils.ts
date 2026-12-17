import * as dns from 'node:dns/promises';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Agent } from 'undici';
import { readBoundedResponse } from './bounded-response.js';

import type { GatewayImageReference } from '@lxp/contracts';

export interface ResolvedGatewayImageReference {
  type: 'image_url' | 'data_url';
  url: string;
  mimeType?: string;
}

export interface PublicImageReferencePolicy {
  allowedMimeTypes: ReadonlySet<string>;
  fetchWithTimeout: (
    url: string,
    init: RequestInit,
    timeoutMs: number | null,
  ) => Promise<Response>;
  lookupHostname?: (
    hostname: string,
  ) => Promise<Array<{ address: string; family: number }>>;
  maxBytes: number;
  maxRedirects?: number;
  timeoutMs: number | null;
}

export async function resolveGatewayImageReference(
  image: GatewayImageReference,
  options:
    | {
        mode: 'passthrough-url';
        lookupHostname?: (
          hostname: string,
        ) => Promise<Array<{ address: string; family: number }>>;
      }
    | {
        mode: 'download-to-data-url';
        policy: PublicImageReferencePolicy;
      },
): Promise<ResolvedGatewayImageReference> {
  if (image.type === 'asset') {
    throw new Error(
      'Gateway-managed image assets must be resolved in the application layer before provider dispatch.',
    );
  }

  if (image.type === 'data_url') {
    const parsedDataUrl = parseDataUrlReference(image.url, image.mimeType);
    if (options.mode === 'download-to-data-url') {
      if (!options.policy.allowedMimeTypes.has(parsedDataUrl.mimeType) ||
          !image.url.toLowerCase().startsWith('data:' + parsedDataUrl.mimeType.toLowerCase() + ';')) {
        throw new Error('Unsupported inline image MIME type.');
      }
      if (Buffer.byteLength(parsedDataUrl.dataBase64, 'base64') > options.policy.maxBytes) {
        throw new Error('Inline image exceeds the configured size limit.');
      }
    }
    return {
      type: 'data_url',
      url: image.url,
      mimeType: parsedDataUrl.mimeType,
    };
  }

  if (options.mode === 'download-to-data-url') {
    return fetchPublicImageReferenceAsDataUrl(image.url, options.policy);
  }
  const url = await validatePublicHttpsImageUrl(image.url, options);
  return { type: 'image_url', url: url.toString() };
}

export function parseDataUrlReference(dataUrl: string, explicitMimeType?: string) {
  const match = /^data:([^;,]+)?;base64,(.+)$/i.exec(dataUrl);

  if (!match) {
    throw new Error('Image references provided as data URLs must be base64-encoded data URLs.');
  }

  return {
    mimeType: explicitMimeType ?? match[1] ?? 'image/png',
    dataBase64: match[2],
  };
}

async function resolvePublicMedia(
  rawUrl: string,
  options?: {
    lookupHostname?: (
      hostname: string,
    ) => Promise<Array<{ address: string; family: number }>>;
  },
) {
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error('Image reference URLs must be valid absolute URLs.');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Image reference URLs require HTTPS.');
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error('Image reference URLs must not embed credentials.');
  }

  if (parsedUrl.port) throw new Error('Remote media requires the default HTTPS port.');
  const addresses = await assertRemoteUrlIsSafe(parsedUrl, options?.lookupHostname);
  return { parsedUrl, addresses };
}

export class RetryablePreSubmissionError extends Error {}

async function resolveBeforeDeadline(rawUrl: string, policy: Pick<PublicImageReferencePolicy, 'lookupHostname'>, signal: AbortSignal) {
  signal.throwIfAborted();
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([resolvePublicMedia(rawUrl, policy), cancelled]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export async function validatePublicHttpsImageUrl(
  rawUrl: string, options?: Partial<Pick<PublicImageReferencePolicy, 'lookupHostname' | 'timeoutMs'>>,
) {
  const deadline = AbortSignal.timeout(options?.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : 90_000);
  try {
    return (await resolveBeforeDeadline(rawUrl, options ?? {}, deadline)).parsedUrl;
  } catch (error) {
    if (deadline.aborted || ['EAI_AGAIN', 'ETIMEDOUT', 'ESERVFAIL'].includes((error as NodeJS.ErrnoException)?.code ?? '')) {
      throw new RetryablePreSubmissionError('Temporary DNS failure validating media input.');
    }
    throw error;
  }
}

export function pinnedLookup(
  hostname: string, addresses: Array<{ address: string; family: number }>,
): LookupFunction {
  return (host, options, callback) => {
    if (host !== hostname) {
      callback(new Error('Unexpected media hostname.'), '', 0);
    } else if (options.all) {
      callback(null, addresses);
    } else {
      callback(null, addresses[0]!.address, addresses[0]!.family);
    }
  };
}

// Keep the original hostname for TLS and Host. The socket can only use the
// addresses from this validation, including on connection retries.
export async function fetchPublicHttpsMedia(
  rawUrl: string,
  init: RequestInit & { redirect: 'manual' | 'error' },
  policy: Pick<PublicImageReferencePolicy, 'lookupHostname' | 'timeoutMs' | 'fetchWithTimeout'>,
) {
  const deadline = AbortSignal.timeout(policy.timeoutMs && policy.timeoutMs > 0 ? policy.timeoutMs : 90_000);
  const signal = init.signal ? AbortSignal.any([deadline, init.signal]) : deadline;
  const { parsedUrl, addresses } = await resolveBeforeDeadline(rawUrl, policy, signal);
  const lookup = pinnedLookup(parsedUrl.hostname, addresses);
  const dispatcher = new Agent({ connect: { lookup } });
  try {
    const request = { ...init, dispatcher, signal };
    return await policy.fetchWithTimeout(parsedUrl.toString(), request, policy.timeoutMs);
  } finally {
    // Graceful close drains the active response, even for streamed video.
    void dispatcher.close();
  }
}

export async function fetchPublicImageReferenceAsDataUrl(
  rawUrl: string,
  policy: PublicImageReferencePolicy,
): Promise<ResolvedGatewayImageReference> {
  let currentUrl = rawUrl;
  const maxRedirects = policy.maxRedirects ?? 3;

  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
    const response = await fetchPublicHttpsMedia(
      currentUrl,
      {
        method: 'GET',
        headers: {
          Accept: Array.from(policy.allowedMimeTypes).join(', '),
        },
        redirect: 'manual',
      },
      policy,
    );

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location')
    ) {
      await response.body?.cancel();
      if (redirectCount === maxRedirects) {
        throw new Error('Remote image fetch exceeded redirect limit.');
      }

      currentUrl = new URL(response.headers.get('location')!, currentUrl).toString();
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Remote image fetch failed with status ${response.status}.`);
    }
    let mimeType: string;
    try {
      mimeType = resolveRemoteImageMimeType(response.headers.get('content-type'), policy.allowedMimeTypes);
    } catch (error) {
      await response.body?.cancel();
      throw error;
    }
    const data = await readBoundedResponse(response, policy.maxBytes);
    return {
      type: 'data_url',
      url: `data:${mimeType};base64,${data.toString('base64')}`,
      mimeType,
    };
  }

  throw new Error('Remote image fetch failed unexpectedly.');
}

async function assertRemoteUrlIsSafe(
  imageUrl: URL,
  lookupHostname: (
    hostname: string,
  ) => Promise<Array<{ address: string; family: number }>> = defaultLookupHostname,
) {
  const hostname = imageUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new Error('Image reference URLs cannot target localhost.');
  }

  if (isIP(hostname) && isPrivateOrLocalAddress(hostname)) {
    throw new Error('Image reference URLs cannot target private or local IP ranges.');
  }

  const resolvedAddresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookupHostname(hostname);
  if (!resolvedAddresses.length) {
    throw new Error('Image reference hostname could not be resolved.');
  }

  for (const resolvedAddress of resolvedAddresses) {
    if (isIP(resolvedAddress.address) !== resolvedAddress.family || isPrivateOrLocalAddress(resolvedAddress.address)) {
      throw new Error(
        'Image reference URLs cannot resolve to private or local IP ranges.',
      );
    }
  }
  return resolvedAddresses;
}

function resolveRemoteImageMimeType(
  contentTypeHeader: string | null,
  allowedMimeTypes: ReadonlySet<string>,
) {
  const mimeType = contentTypeHeader?.split(';', 1)[0]?.trim().toLowerCase();

  if (!mimeType || !allowedMimeTypes.has(mimeType)) {
    throw new Error('Remote image responses must return a supported image MIME type.');
  }

  return mimeType;
}

const excluded = new BlockList();
for (const subnet of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24',
  '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24',
  '224.0.0.0/3', '168.63.129.16/32',
]) {
  const [base, prefix] = subnet.split('/');
  excluded.addSubnet(base!, Number(prefix));
}
const globalUnicast = new BlockList();
globalUnicast.addSubnet('2000::', 3, 'ipv6');
excluded.addSubnet('2001::', 23, 'ipv6');
excluded.addSubnet('2001:db8::', 32, 'ipv6');
excluded.addSubnet('2002::', 16, 'ipv6');
excluded.addSubnet('3fff::', 20, 'ipv6');

function isPrivateOrLocalAddress(address: string) {
  if (isIP(address) === 4) return excluded.check(address);
  return isIP(address) !== 6 || !globalUnicast.check(address, 'ipv6') ||
    excluded.check(address, 'ipv6');
}

function defaultLookupHostname(hostname: string) {
  return dns.lookup(hostname, { all: true });
}
