import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const ID = /^[1-9][0-9]{0,15}$/;
export const CASE_REF = /^S4C-[0-9a-f]{32}$/;
export const CASE_SCOPE = 's4:cases:read' as const;
export const CASE_LIMIT = 50;
const FLAGS = ['emailPending', 'emailAged', 'profileIncomplete', 'humanReviewPending'] as const;
export type CaseFlag = typeof FLAGS[number];
export type CaseKind = 'guard' | 'company';

export function caseConfig(env: Env): { digest: string; key: Buffer } | null {
  const digest = env.S4_CASES_TOKEN_SHA256, reference = env.S4_CASES_REFERENCE_KEY;
  if (env.S4_CASES_READ_ENABLED !== 'true' || !digest || !DIGEST.test(digest) ||
      !reference || !TOKEN.test(reference)) return null;
  // Separate capability and pseudonym key; never accept the existing aggregate credential.
  if (digest === env.S4_OPERATIONS_TOKEN_SHA256 ||
      createHash('sha256').update(reference, 'ascii').digest('hex') === digest) return null;
  const key = Buffer.from(reference, 'base64url');
  return key.length === 32 && key.toString('base64url') === reference ? { digest, key } : null;
}

export function casesAuthorized(method: string, authorization: unknown, originalUrl: string | undefined, env: Env): boolean {
  if (method !== 'GET' || !originalUrl || originalUrl.includes('?') || typeof authorization !== 'string') return false;
  const cfg = caseConfig(env);
  const match = /^S4Cases ([A-Za-z0-9_-]{43})$/.exec(authorization);
  return !!cfg && !!match && timingSafeEqual(createHash('sha256').update(match[1], 'ascii').digest(), Buffer.from(cfg.digest, 'hex'));
}

export function humanCaseResolverAuthorized(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false;
  const u = user as Record<string, unknown>;
  return u.principalType === 'user' && u.role === 'admin' && u.status === 'active' && u.mfa === true;
}

function normalized(row: unknown) {
  if (!row || typeof row !== 'object') throw new Error('Case queue unavailable');
  const r = row as Record<string, unknown>;
  if ((r.kind !== 'guard' && r.kind !== 'company') || typeof r.internalId !== 'string' ||
      !ID.test(r.internalId) || FLAGS.some(flag => typeof r[flag] !== 'boolean')) {
    throw new Error('Case queue unavailable');
  }
  const kind = r.kind as CaseKind;
  const flags = FLAGS.filter(flag => r[flag] === true);
  if (!flags.length || (r.emailAged && !r.emailPending) || (kind === 'company' && r.profileIncomplete)) {
    throw new Error('Case queue unavailable');
  }
  return { kind, internalId: r.internalId, flags };
}

function refFor(kind: CaseKind, id: string, key: Buffer) {
  return 'S4C-' + createHmac('sha256', key).update('s4-case-v1:' + kind + ':' + id, 'ascii').digest('hex').slice(0, 32);
}

export function projectCases(rows: unknown, key: Buffer, now = new Date()) {
  if (!Array.isArray(rows) || rows.length > CASE_LIMIT + 1 || key.length !== 32) throw new Error('Case queue unavailable');
  const all = rows.map(normalized);
  const seen = new Set<string>();
  const cases = all.slice(0, CASE_LIMIT).map(r => {
    const caseRef = refFor(r.kind, r.internalId, key);
    if (seen.has(caseRef)) throw new Error('Case queue unavailable');
    seen.add(caseRef);
    return { caseRef, kind: r.kind, flags: r.flags };
  });
  return { scope: CASE_SCOPE, observedAt: now.toISOString(), hasMore: rows.length > CASE_LIMIT, cases };
}

// Human-only resolver, deliberately limited to cases actually shown by the current snapshot.
// No historic/unbounded lookup or search; absence cannot establish closure.
export function resolveCurrentCase(rows: unknown, ref: string, key: Buffer) {
  if (!CASE_REF.test(ref)) return null;
  const projected = projectCases(rows, key);
  const i = projected.cases.findIndex(c => c.caseRef === ref);
  if (i < 0) return null;
  const row = normalized((rows as unknown[])[i]);
  return { kind: row.kind, internalId: row.internalId };
}

// Fail closed on concurrency/cooldown; do not cache identifying rows.
export class CaseReadGate {
  private busy = false;
  private nextAllowed = 0;
  async read<T>(load: () => Promise<T>): Promise<T> {
    if (this.busy || Date.now() < this.nextAllowed) throw new Error('Case queue temporarily unavailable');
    this.busy = true;
    try { return await load(); }
    finally { this.busy = false; this.nextAllowed = Date.now() + 30_000; }
  }
}
