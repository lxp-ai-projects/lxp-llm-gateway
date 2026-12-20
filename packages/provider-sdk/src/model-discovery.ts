import { createHmac, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { ProviderExecutionContext, ProviderModel } from './index.js';
import { readBoundedResponse } from './bounded-response.js';

export class DiscoveryHttpError extends Error {
  constructor(readonly status: number) {
    super(`Provider model discovery returned HTTP ${status}.`);
  }
}

export async function fetchDiscoveryPage(url: string, headers: HeadersInit) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok)
      return JSON.parse(
        (await readBoundedResponse(response, 8 * 1024 * 1024)).toString('utf8'),
      ) as unknown;
    await response.body?.cancel();
    if (response.status !== 429 || attempt === 2) {
      throw new DiscoveryHttpError(response.status);
    }
    const retryAfter = response.headers.get('retry-after');
    const wait =
      retryAfter === null
        ? 0
        : /^\d+$/.test(retryAfter)
          ? Number(retryAfter) * 1000
          : Math.max(0, Date.parse(retryAfter) - Date.now());
    if (wait > 2000) throw new DiscoveryHttpError(429);
    await delay(Math.max(wait || 0, 200 * 2 ** attempt) + Math.random() * 100);
  }
}

type Snapshot = {
  models: ProviderModel[];
  refreshedAt: number;
  lastFailureAt?: number;
};

export class ModelDiscoveryCache {
  private readonly salt = randomBytes(32);
  private readonly snapshots = new Map<string, Snapshot>();
  private readonly refreshing = new Map<string, Promise<ProviderModel[]>>();

  constructor(
    private readonly ttlMs = Number(
      process.env.MODEL_DISCOVERY_TTL_MS ?? 900_000,
    ),
  ) {
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 0) {
      throw new Error('MODEL_DISCOVERY_TTL_MS must be a nonnegative integer.');
    }
  }

  async list(
    context: ProviderExecutionContext,
    environment: string,
    discover: () => Promise<ProviderModel[]>,
  ): Promise<ProviderModel[]> {
    const key = createHmac('sha256', this.salt)
      .update(
        JSON.stringify([
          environment,
          context.tenantId,
          context.userId,
          context.metadata?.credentialScopeUsed,
          context.providerAccess,
        ]),
      )
      .digest('hex');
    const previous = this.snapshots.get(key);
    const inFlight = this.refreshing.get(key);
    if (inFlight) return structuredClone(await inFlight);
    if (previous && context.metadata?.refreshDiscovery !== true) {
      if (previous.lastFailureAt !== undefined) {
        if (Date.now() - previous.lastFailureAt < 5000)
          return this.stale(previous);
      } else if (Date.now() - previous.refreshedAt < this.ttlMs) {
        return structuredClone(previous.models);
      }
    }
    if (this.refreshing.size >= 8) {
      if (previous) return this.stale(previous);
      throw new Error('Provider model discovery is busy. Retry shortly.');
    }
    const pending = (async () => {
      try {
        const models = await discover();
        this.snapshots.delete(key);
        this.snapshots.set(key, { models, refreshedAt: Date.now() });
        if (this.snapshots.size > 256) {
          const oldest = this.snapshots.keys().next().value;
          if (oldest !== undefined) this.snapshots.delete(oldest);
        }
        return models;
      } catch (error) {
        if (
          error instanceof DiscoveryHttpError &&
          (error.status === 401 || error.status === 403)
        ) {
          this.snapshots.delete(key);
          throw error;
        }
        if (previous) {
          previous.lastFailureAt = Date.now();
          return this.stale(previous);
        }
        throw error;
      }
    })();
    this.refreshing.set(key, pending);
    try {
      return structuredClone(await pending);
    } finally {
      this.refreshing.delete(key);
    }
  }

  private stale(snapshot: Snapshot): ProviderModel[] {
    return snapshot.models.map((model) => ({
      ...structuredClone(model),
      ...(model.discovery && {
        discovery: {
          ...structuredClone(model.discovery),
          stale: true,
          availability: 'unknown',
        },
      }),
    }));
  }
}
