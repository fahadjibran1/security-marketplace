/**
 * The demonstration designation (Migration 78): one rule, read in one place.
 *
 *   companies."isDemo"             true for an S4 demonstration company
 *   guard_profiles."demoCompanyId" the ONE demonstration company a demonstration Guard belongs to (null = genuine)
 *
 * A company and a Guard may deal with each other (invitation, hire, application, match, shift, Book On) only when the
 * pair is of the same kind:
 *
 *   genuine company  + genuine Guard                                   → 'genuine'        (everything exactly as before)
 *   demo company     + Guard whose demoCompanyId is THAT company       → 'demonstration'  (the only authorised demo pair)
 *   anything else (demo + genuine, genuine + demo, demo + another demo company's Guard, missing row) → 'mismatched'
 *
 * 'mismatched' is always refused, with the same answer the caller already gives for an unrelated Guard, job or code, so
 * the refusal reveals nothing about the designation. Nothing here ever creates or changes a compliance record.
 */

export type DemonstrationPairing = 'genuine' | 'demonstration' | 'mismatched';

/** Anything that can run a parameterised query: a DataSource, an EntityManager, a repository's manager. */
export type DemonstrationQueryRunner = { query: (sql: string, parameters?: unknown[]) => Promise<any> };

/** The pure rule. `companyIsDemo` / `guardDemoCompanyId` are the stored column values. */
export function classifyDemonstrationPairing(
  company: { id: number; isDemo: boolean },
  guard: { demoCompanyId: number | null },
): DemonstrationPairing {
  const guardIsDemo = guard.demoCompanyId !== null;
  if (!company.isDemo && !guardIsDemo) return 'genuine';
  if (company.isDemo && guardIsDemo && Number(guard.demoCompanyId) === Number(company.id)) return 'demonstration';
  return 'mismatched';
}

const toDemoCompanyId = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

/**
 * Reads both designations and classifies the pair. A company or Guard that does not exist is 'mismatched' (fail
 * closed). `lock: true` takes FOR SHARE on both rows, for callers that then create a relationship in the same
 * transaction, so a concurrent designation (which locks the same rows FOR UPDATE) cannot interleave with it.
 */
export async function readDemonstrationPairing(
  db: DemonstrationQueryRunner,
  companyId: number,
  guardId: number,
  options: { lock?: boolean } = {},
): Promise<DemonstrationPairing> {
  // One round trip: this runs on every assignment path and every single-Guard compliance summary. No row (either side
  // missing) is a mismatch, so it fails closed.
  const lock = options.lock ? ' FOR SHARE OF c, g' : '';
  const [row] = await db.query(
    `SELECT c."id", c."isDemo", g."demoCompanyId" FROM "companies" c CROSS JOIN "guard_profiles" g WHERE c."id" = $1 AND g."id" = $2${lock}`,
    [companyId, guardId],
  );
  if (!row) return 'mismatched';
  return classifyDemonstrationPairing(
    { id: Number(row.id), isDemo: row.isDemo === true },
    { demoCompanyId: toDemoCompanyId(row.demoCompanyId) },
  );
}

/** Is this company a demonstration company? (false when it does not exist) */
export async function readCompanyIsDemo(db: DemonstrationQueryRunner, companyId: number): Promise<boolean> {
  const [row] = await db.query(`SELECT "isDemo" FROM "companies" WHERE "id" = $1`, [companyId]);
  return row?.isDemo === true;
}

/** The demonstration company a Guard belongs to, or null for a genuine Guard (and for a Guard that does not exist). */
export async function readGuardDemoCompanyId(db: DemonstrationQueryRunner, guardId: number): Promise<number | null> {
  const [row] = await db.query(`SELECT "demoCompanyId" FROM "guard_profiles" WHERE "id" = $1`, [guardId]);
  return toDemoCompanyId(row?.demoCompanyId);
}

/** demoCompanyId for several Guards at once (genuine Guards map to null). */
export async function readGuardDemoCompanyIds(db: DemonstrationQueryRunner, guardIds: number[]): Promise<Map<number, number | null>> {
  const out = new Map<number, number | null>();
  if (!guardIds.length) return out;
  const rows = await db.query(`SELECT "id", "demoCompanyId" FROM "guard_profiles" WHERE "id" = ANY($1::int[])`, [guardIds]);
  for (const row of rows) out.set(Number(row.id), toDemoCompanyId(row.demoCompanyId));
  return out;
}

// ── Truthful demonstration wording (company and Guard compliance views) ──────────────────────────────────────────────
// These replace only the text of the two company-check rows for an authorised demonstration pair. The state stays
// 'missing', the overall status stays 'invalid', and no check, document, expiry or verification is created or implied.

export const DEMO_SIA_CHECK_DETAIL = 'Demonstration account: no SIA licence has been checked.';
export const DEMO_RIGHT_TO_WORK_CHECK_DETAIL = 'Demonstration account: no right to work check has been made.';
export const DEMO_SIA_CHECK_REASON = 'Demonstration account: no SIA licence has been checked';
export const DEMO_RIGHT_TO_WORK_CHECK_REASON = 'Demonstration account: no right to work check has been made';
export const DEMO_COMPANY_WARNING =
  'Demonstration Guard: compliance checks are not applicable and have not been performed. Shifts are permitted only within this demonstration company.';
export const DEMO_GUARD_OWN_REASON =
  'Demonstration account: no SIA licence or right to work check has been made. Shifts are available only in the S4 demonstration company.';

/** Refusal for every compliance write (check, record, evidence upload or verification) on a demonstration account. */
export const DEMO_COMPLIANCE_RECORDING_REFUSED =
  'Compliance checks and evidence cannot be recorded for a demonstration account. Demonstration accounts never hold genuine compliance records.';

/** The signed-in Guard's profile id and demonstration company (null = genuine), or null when the user has no Guard profile. */
export async function readGuardDesignationByUserId(
  db: DemonstrationQueryRunner,
  userId: number,
): Promise<{ guardId: number; demoCompanyId: number | null } | null> {
  const [row] = await db.query(`SELECT "id", "demoCompanyId" FROM "guard_profiles" WHERE "userId" = $1`, [userId]);
  return row ? { guardId: Number(row.id), demoCompanyId: toDemoCompanyId(row.demoCompanyId) } : null;
}
