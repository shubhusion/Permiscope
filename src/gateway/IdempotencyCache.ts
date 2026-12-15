import { createHash } from 'crypto';
import { GatewayResult } from './ExecutionGateway';

interface CacheEntry {
  result: GatewayResult;
  storedAt: number;
  fingerprint?: string;
}

interface PendingEntry {
  promise: Promise<GatewayResult>;
  fingerprint?: string;
}

/** Same idempotency key was reused for different request contents. */
export class IdempotencyConflictError extends Error {
  constructor(message = 'Idempotency key was reused for a different request') {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

/** Pending replay work is bounded and currently full. */
export class IdempotencyCapacityError extends Error {
  constructor(message = 'Too many idempotent operations are pending') {
    super(message);
    this.name = 'IdempotencyCapacityError';
  }
}

/**
 * Only results whose side effects committed are safe to replay. A pre-execution
 * block (for example approval not yet granted or budget exhausted) must not be
 * cached, so a retry after the operator or budget changes can execute.
 */
function isReplayable(result: GatewayResult): boolean {
  return result.sideEffects === 'committed';
}

/**
 * Bounded, TTL'd replay cache for side-effecting requests. Keys are hashed so
 * bearer tokens never appear in memory as part of a cache key. Concurrent
 * duplicates share one in-flight execution. Entries are request-bound by a
 * canonical payload fingerprint so a key cannot replay a different action.
 * Only results with committed side effects are retained; pre-execution
 * outcomes are returned but never cached or replayed.
 */
export class IdempotencyCache {
  private entries = new Map<string, CacheEntry>();
  private pending = new Map<string, PendingEntry>();

  constructor(
    private readonly maxEntries: number = 1000,
    private readonly ttlMs: number = 3_600_000,
    private readonly maxPending: number = maxEntries,
  ) {}

  private cacheKey(principal: string, key: string): string {
    return createHash('sha256').update(`${principal}\u0000${key}`).digest('hex');
  }

  private purgeExpired(): void {
    const now = Date.now();
    for (const [cacheKey, entry] of this.entries) {
      if (now - entry.storedAt >= this.ttlMs) this.entries.delete(cacheKey);
    }
  }

  async get(
    principal: string,
    key: string,
    fingerprint?: string,
  ): Promise<GatewayResult | undefined> {
    this.purgeExpired();
    const entry = this.entries.get(this.cacheKey(principal, key));
    if (!entry) return undefined;
    if (fingerprint !== undefined && entry.fingerprint !== fingerprint) {
      throw new IdempotencyConflictError();
    }
    return { ...entry.result, replayed: true };
  }

  async set(
    principal: string,
    key: string,
    result: GatewayResult,
    fingerprint?: string,
  ): Promise<void> {
    if (!isReplayable(result)) return;
    const cacheKey = this.cacheKey(principal, key);
    this.entries.delete(cacheKey);
    this.entries.set(cacheKey, {
      result: { ...result },
      storedAt: Date.now(),
      ...(fingerprint !== undefined ? { fingerprint } : {}),
    });

    // Evict the oldest entries while over the bound (Map preserves insertion order).
    this.purgeExpired();
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  /** Returns a cached result, an in-flight result, or computes and caches once. */
  getOrCompute(
    principal: string,
    key: string,
    compute: () => Promise<GatewayResult>,
  ): Promise<GatewayResult>;
  getOrCompute(
    principal: string,
    key: string,
    fingerprint: string,
    compute: () => Promise<GatewayResult>,
  ): Promise<GatewayResult>;
  async getOrCompute(
    principal: string,
    key: string,
    third: string | (() => Promise<GatewayResult>),
    fourth?: () => Promise<GatewayResult>,
  ): Promise<GatewayResult> {
    const fingerprint = typeof third === 'string' ? third : undefined;
    const compute = typeof third === 'function' ? third : fourth;
    if (!compute) throw new Error('IdempotencyCache.getOrCompute requires a compute function');

    const cached = await this.get(principal, key, fingerprint);
    if (cached) return cached;

    const cacheKey = this.cacheKey(principal, key);
    const inFlight = this.pending.get(cacheKey);
    if (inFlight) {
      if (fingerprint !== undefined && inFlight.fingerprint !== fingerprint) {
        throw new IdempotencyConflictError();
      }
      // Every coalesced caller shares the one in-flight computation. Mark it
      // as a replay only when that result is cacheable; pre-execution outcomes
      // are not stored and do not poison later retries.
      return inFlight.promise.then((result) =>
        isReplayable(result) ? { ...result, replayed: true } : result,
      );
    }

    if (this.pending.size >= this.maxPending) {
      throw new IdempotencyCapacityError();
    }

    const promise = compute()
      .then(async (result) => {
        if (isReplayable(result)) {
          await this.set(principal, key, result, fingerprint);
        }
        return result;
      })
      .finally(() => {
        this.pending.delete(cacheKey);
      });
    this.pending.set(cacheKey, {
      promise,
      ...(fingerprint !== undefined ? { fingerprint } : {}),
    });
    return promise;
  }

  async clear(): Promise<void> {
    this.entries.clear();
    this.pending.clear();
  }

  get size(): number {
    this.purgeExpired();
    return this.entries.size;
  }

  get pendingCount(): number {
    return this.pending.size;
  }
}
