import { createHash, timingSafeEqual } from 'node:crypto';

// Machine capability, deliberately separate from user JWTs and platform ADMIN.
export const S4_OPERATIONS_SCOPE = 's4:operations:read' as const;
type Env = Record<string, string | undefined>;

export function operationsAuthorized(method: string, authorization: unknown, env: Env): boolean {
  if (method !== 'GET' || env.S4_OPERATIONS_READ_ENABLED !== 'true') return false;
  const digest = env.S4_OPERATIONS_TOKEN_SHA256;
  if (!digest || !/^[0-9a-f]{64}$/.test(digest)) return false;
  if (typeof authorization !== 'string') return false;
  const match = /^S4Ops ([A-Za-z0-9_-]{43})$/.exec(authorization);
  if (!match) return false;
  return timingSafeEqual(createHash('sha256').update(match[1], 'ascii').digest(), Buffer.from(digest, 'hex'));
}

// Explicit allowlist. Never spread a source object, and never return personal or evidence fields.
const GUARDS = ['total', 'emailVerified', 'emailUnverified', 'pendingApproval', 'incompleteProfiles'] as const;
const COMPANIES = ['total', 'pendingVerification', 'approved'] as const;
const QUEUES = ['companyVerificationOutstanding', 'screeningNeedsReview', 'screeningAwaitingReview', 'screeningUnderReview', 'screeningRequiresAttention', 'unverifiedAccountsOlderThan24h'] as const;
function pickCounts<K extends string>(value: unknown, keys: readonly K[]): Record<K, number> {
  if (value === null || typeof value !== 'object') throw new Error('Operations count data unavailable');
  const source = value as Record<string, unknown>;
  const result = {} as Record<K, number>;
  for (const key of keys) {
    const count = source[key];
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('Operations count data unavailable');
    result[key] = count;
  }
  return result;
}
function projectBucket(value: unknown) {
  if (value === null || typeof value !== 'object') throw new Error('Operations count data unavailable');
  const bucket = value as Record<string, unknown>;
  return { guards: pickCounts(bucket.guards, GUARDS), companies: pickCounts(bucket.companies, COMPANIES), queues: pickCounts(bucket.queues, QUEUES) };
}
export function projectOperationsOverview(value: unknown, now = new Date()) {
  if (value === null || typeof value !== 'object') throw new Error('Operations count data unavailable');
  const source = value as Record<string, unknown>;
  return { scope: S4_OPERATIONS_SCOPE, observedAt: now.toISOString(), operational: projectBucket(source.operational), demonstration: projectBucket(source.demonstration) };
}
export type OperationsOverview = ReturnType<typeof projectOperationsOverview>;

// Per-process single-flight and 30s cooldown even on a failed lookup. No raw source cached.
export class OperationsReadGate {
  private nextAllowed = 0;
  private pending?: Promise<OperationsOverview>;
  private cached?: OperationsOverview;
  private readonly now: () => number;
  private readonly intervalMs: number;
  constructor(now: () => number = Date.now, intervalMs = 30_000) { this.now = now; this.intervalMs = intervalMs; }
  async read(load: () => Promise<unknown>): Promise<OperationsOverview> {
    if (this.pending) return this.pending;
    const started = this.now();
    if (started < this.nextAllowed) {
      if (this.cached) return structuredClone(this.cached);
      throw new Error('Operations counts temporarily unavailable');
    }
    this.cached = undefined;
    this.nextAllowed = started + this.intervalMs;
    const task = Promise.resolve().then(load).then(value => {
      const projected = projectOperationsOverview(value, new Date(this.now()));
      this.cached = structuredClone(projected);
      return projected;
    });
    this.pending = task;
    try { return await task; }
    finally { this.pending = undefined; this.nextAllowed = this.now() + this.intervalMs; }
  }
}
