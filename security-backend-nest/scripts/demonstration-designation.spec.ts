/**
 * Demonstration designation (Migration 78; Google Play reviewer access, L-MKT-01 and L-DEMO-02), over real HTTP against
 * the real AppModule and a LOCAL, disposable PostgreSQL. Every account and record is synthetic.
 *
 *   DD-01-COLUMNS-DEFAULT        every existing company is genuine (isDemo false) and every Guard genuine (demoCompanyId
 *                                null); neither column appears in any company or Guard response
 *   DD-02-DESIGNATION-AUTH       company owner, Guard, anonymous and a Platform Admin WITHOUT two-step verification are all
 *                                refused; nothing changes
 *   DD-03-PRECONDITIONS          refused (nothing changes): unapproved company; unlisted linked Guard; listed Guard linked
 *                                to another company; listed Guard with an application or a shift elsewhere; unknown Guard
 *   DD-04-DESIGNATE              an MFA Platform Admin designates atomically; audited once; repeat is a no-op; GET reads it
 *   DD-05-ONE-WAY                no route clears it; a Guard of another demonstration company cannot be re-bound; company
 *                                and Guard requests carrying isDemo / demoCompanyId are rejected and change nothing
 *   DD-06-GENUINE-UNCHANGED      (A1) a genuine pair with no checks is still refused "SIA licence check not recorded";
 *                                with full genuine checks and evidence it is still deployable
 *   DD-07-DEMO-WORKFLOW          (A2) demo company + its demo Guard: shift create, offer accept, Book On, incident report,
 *                                Emergency, Book Off all succeed with NO compliance record of any kind
 *   DD-08-MISMATCH-ASSIGNMENT    (A3) demo Guard in a genuine company, genuine Guard in a demo company, and another demo
 *                                company's Guard are refused on create, accept, retime, replace, Book On and the rota
 *                                eligibility projection, even with complete genuine checks and evidence
 *   DD-09-GATE-COVERAGE          every shift assignment and acceptance path calls the one gate (source inventory)
 *   DD-10-GENUINE-JOBS           (A4) a genuine Guard never sees, opens or applies to a demonstration job (404)
 *   DD-11-DEMO-JOBS              (A5) a demonstration Guard sees only its own demonstration company's jobs; genuine and other
 *                                demonstration companies' jobs are 404
 *   DD-12-INVITATIONS            (A6) codes across the boundary (either way, or between demonstration companies) are the
 *                                generic refusal for preview and accept, audited demonstration_mismatch; nothing is created
 *   DD-13-HIRE-AND-ADMIN-LINK    (M3, M6) hire and the Platform Admin direct link refuse a cross-boundary relationship
 *   DD-14-MATCHING               (A7) marketplace candidates never cross the boundary; a cross-boundary match is refused
 *   DD-15-COMPLIANCE-VIEW        (A8) the demo pair's summary is truthful: status invalid, both checks 'missing' with the
 *                                demonstration wording, no check, no 'met', nothing verified or confirmed; genuine
 *                                summaries carry no demonstration field; the Guard's own view is not eligible and says why
 *   DD-16-NO-COMPLIANCE-WRITES   a demonstration company cannot record a check, a record, evidence or a verification, and
 *                                the demonstration Guard cannot upload evidence; nothing is written
 *   DD-17-NO-LAPSE-OR-REMINDER   the compliance-lapse sweep raises nothing and the daily reminder sends nothing for the demo
 *                                pair, while a genuine Guard on shift without checks still gets its lapse alert
 *   DD-18-EMERGENCY-ISOLATED     (A10) the demonstration Emergency reaches exactly the demonstration company's handlers
 *   DD-19-REPORTING-ISOLATED     genuine company reports, timesheets, workforce and compliance lists contain nothing of
 *                                the demonstration company
 *   DD-20-CONTAINMENT            suspending the demonstration company (the existing control the previous release also has)
 *                                hides its jobs, refuses its codes and new shifts: the first rollback containment step
 *
 * Requires DEMO_DATABASE_URL; the host must be local. Migrations are applied.
 */
process.env.TZ = 'UTC';

import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AuthService } from '../src/auth/auth.service';
import { AdminOperatorService } from '../src/admin-operator/admin-operator.service';
import { totpAt } from '../src/auth/totp';
import { insertCompanyChecks } from './compliance-check-fixtures';
import { REPLACE_GUARD_REASON_CATEGORY_KEYS } from '../src/shift/replace-guard-policy';

const url = process.env.DEMO_DATABASE_URL;
if (!url) throw new Error('DEMO_DATABASE_URL is required');
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('The demonstration database must be local');
process.env.DATABASE_URL = url;
delete process.env.DATABASE_POOLER_URL;
delete process.env.PLATFORM_ADMIN_MFA_REQUIRED;
process.env.DATABASE_SSL = 'false';
process.env.DATABASE_SYNCHRONIZE = 'false';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'demo-designation-local-certification-secret-not-production';
process.env.GUARD_DATA_ENCRYPTION_KEY ||= '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.GUARD_DATA_HMAC_KEY ||= 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

const RUN = Date.now().toString(36);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let passed = 0;
const failures: string[] = [];
async function test(id: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${id}`);
  } catch (error) {
    failures.push(id);
    console.log(`FAIL  ${id}\n      ${String((error as Error)?.stack ?? error).split('\n').slice(0, 8).join('\n      ')}`);
  }
}
type Res = { status: number; body: any; text: string };
type Session = { token: string; userId: number; companyId?: number; guardId?: number };
const errText = (r: Res) => (Array.isArray(r.body?.message) ? r.body.message.join('; ') : r.body?.message) || r.text;
const DEMO_SIA = 'Demonstration account: no SIA licence has been checked.';
const DEMO_RTW = 'Demonstration account: no right to work check has been made.';

async function main() {
  const { buildTypeOrmOptions } = await import('../src/database/typeorm.config');
  const migrator = new DataSource(buildTypeOrmOptions({ DATABASE_URL: url!, DATABASE_SSL: 'false', DATABASE_SYNCHRONIZE: 'false', NODE_ENV: 'test' }));
  await migrator.initialize();
  await migrator.runMigrations({ transaction: 'each' });
  await migrator.destroy();

  const { AppModule } = await import('../src/app.module');
  const app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const base = `http://127.0.0.1:${address.port}`;
  const ds = app.get(DataSource);
  const [{ current_database: actual }] = await ds.query('SELECT current_database()');
  if (actual !== new URL(url!).pathname.replace(/^\//, '')) throw new Error(`Refusing: connected to "${actual}"`);
  const q = async <T = any>(sql: string, params: unknown[] = []): Promise<T[]> => ds.query(sql, params);
  const one = async (sql: string, params: unknown[] = []) => (await q(sql, params))[0];

  let ipSeq = 0;
  const api = async (method: string, path: string, token: string | null, body?: unknown): Promise<Res> => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': `198.51.100.${(ipSeq = (ipSeq % 250) + 1)}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: res.status, body: json, text };
  };

  try {
    const auth = app.get(AuthService);
    const password = 'Str0ng-pass-1!';
    const session = async (email: string, secret = password): Promise<Session> => {
      const s: any = await auth.login({ email, password: secret });
      return { token: s.accessToken, userId: s.user.id, companyId: s.user.companyId, guardId: s.user.guardId };
    };
    const { TransactionalEmailService } = await import('../src/email/transactional-email.service');
    const { AccountRecoveryService } = await import('../src/auth/account-recovery.service');
    const verifyEmail = async (email: string) => {
      const message = [...app.get(TransactionalEmailService).capturedMessages()].reverse()
        .find((m) => m.kind === 'email_verification' && m.to === email);
      const token = message && /verify-email\?token=([A-Za-z0-9_-]+)/.exec(message.text)?.[1];
      assert.ok(token, `a verification email was sent to ${email}`);
      await app.get(AccountRecoveryService).verifyEmail(token);
    };
    let companySeq = 0;
    const registerCompany = async (label: string) => {
      const email = `${label}.${RUN}@demo-designation.test`;
      companySeq += 1;
      await auth.register({
        email, password, role: 'company' as any, fullName: `${label} Owner`, phone: '02000000000',
        companyName: `${label} ${RUN} Security Ltd`, companyNumber: String(30000000 + companySeq),
        address: '1 High St, London', contactDetails: `ops@${label}.test`,
      } as any);
      await verifyEmail(email);
      return session(email);
    };
    let siaSeq = 0;
    const registerGuard = async (label: string) => {
      const email = `${label}.${RUN}@demo-designation.test`;
      siaSeq += 1;
      await auth.register({
        email, password, role: 'guard' as any, fullName: `${label} Guard`, phone: '07700000000',
        siaLicenseNumber: String(7100000000000000 + siaSeq),
      } as any);
      await verifyEmail(email);
      return session(email);
    };

    // ── Platform Admin: password-only session first, then enrolled (two-step verified session) ──
    const adminEmail = `platform.admin.${RUN}@demo-designation.test`;
    const adminPassword = 'Demo-Designation-Admin-1!';
    if (Number((await one(`SELECT count(*) n FROM users WHERE role = 'admin'`)).n) !== 0) throw new Error('Use a disposable database.');
    await new AdminOperatorService(ds).bootstrap(adminEmail, adminPassword);
    const adminNoMfa = await session(adminEmail, adminPassword);

    // ── Tenants ──
    const G = await registerCompany('genuine');      // genuine company
    const D = await registerCompany('demo');         // becomes the demonstration company
    const D2 = await registerCompany('demotwo');     // a second demonstration company
    const P = await registerCompany('pending');      // stays pending
    const H = await registerCompany('genuinetwo');   // a second genuine company
    for (const c of [G, D, D2, H]) {
      const number = (await api('GET', '/companies/me', c.token)).body.companyNumber;
      const evidence = await api('PUT', `/admin/companies/${c.companyId}/verification/evidence`, adminNoMfa.token, {
        companiesHouseStatus: 'verified', companiesHouseNumberChecked: number, companiesHouseCheckedAt: new Date().toISOString(),
        representativeName: 'Authorised Representative', representativeRole: 'Director', representativeVerificationStatus: 'verified',
        evidenceVerified: true,
      });
      assert.equal(evidence.status, 200, `evidence: ${errText(evidence)}`);
      const r = await api('PUT', `/admin/companies/${c.companyId}/verification`, adminNoMfa.token, { status: 'approved' });
      assert.equal(r.status, 200, `approve: ${errText(r)}`);
    }
    const gG = await registerGuard('genuineguard');   // genuine Guard of G
    const gX = await registerGuard('freeguard');      // genuine Guard, no company
    const gD = await registerGuard('demoguard');      // the demonstration Guard of D
    const gD2 = await registerGuard('demotwoguard');  // the demonstration Guard of D2
    const gY = await registerGuard('elsewhere');      // genuine Guard of H (used for preconditions)

    const invite = async (owner: Session) => {
      const r = await api('POST', '/company-guards/invitations', owner.token, { relationshipType: 'EMPLOYEE' });
      assert.equal(r.status, 201, `invitation: ${errText(r)}`);
      return r.body.code as string;
    };
    const joinCompany = async (owner: Session, guard: Session) => {
      const r = await api('POST', '/guards/me/invitations/accept', guard.token, { code: await invite(owner) });
      assert.ok(r.status === 200 || r.status === 201, `accept: ${errText(r)}`);
    };
    await joinCompany(G, gG);
    await joinCompany(D, gD);
    await joinCompany(D2, gD2);
    await joinCompany(H, gY);
    const lastJoinAt = Date.now();

    const siteFor = async (owner: Session, label: string) => {
      const client = await api('POST', '/clients', owner.token, { name: `${label} client ${RUN}` });
      assert.equal(client.status, 201, errText(client));
      const site = await api('POST', '/sites', owner.token, { name: `${label} site ${RUN}`, address: '1 Way', clientId: client.body.id });
      assert.equal(site.status, 201, errText(site));
      return site.body.id as number;
    };
    const siteG = await siteFor(G, 'G');
    const siteD = await siteFor(D, 'D');

    const complianceRows = async (guardId: number) => one(
      `SELECT (SELECT count(*)::int FROM guard_compliance_checks WHERE "guardId" = $1) AS checks,
              (SELECT count(*)::int FROM guard_documents WHERE "guardId" = $1) AS documents,
              (SELECT count(*)::int FROM compliance_records WHERE "guardId" = $1) AS records,
              (SELECT count(*)::int FROM guard_screenings WHERE "guardId" = $1) AS screenings`, [guardId]);
    const designation = async () => q(
      `SELECT 'c' || id AS k, "isDemo"::text AS v FROM companies WHERE "isDemo"
       UNION ALL SELECT 'g' || id, "demoCompanyId"::text FROM guard_profiles WHERE "demoCompanyId" IS NOT NULL ORDER BY 1`);
    const fullCompliance = async (companyId: number, guardId: number) => {
      const { GuardComplianceCheck } = await import('../src/compliance/entities/guard-compliance-check.entity');
      await insertCompanyChecks(ds.getRepository(GuardComplianceCheck), companyId, guardId);
      for (const type of ['sia_licence', 'right_to_work']) {
        await q(`INSERT INTO guard_documents ("guardId","companyId",type,"storageProvider","storageKey","originalFileName","mimeType","sizeBytes","uploadCompletedAt",verified,"verifiedAt")
          VALUES ($1,$2,$3,'s3-compatible',$4,'e.pdf','application/pdf','1024',now(),true,now())`, [guardId, companyId, type, `demo-spec/${companyId}/${guardId}/${type}`]);
      }
    };
    const iso = (ms: number) => new Date(ms).toISOString();
    /** POST /shifts answers { shift, timesheet }. */
    const sid = (r: Res): number => r.body?.shift?.id ?? r.body?.id;
    const shift = (owner: Session, siteId: number, guardId: number, startMs: number, hours = 4) =>
      api('POST', '/shifts', owner.token, { siteId, guardId, start: iso(startMs), end: iso(startMs + hours * HOUR), checkCallIntervalMinutes: 60 });

    await test('DD-01-COLUMNS-DEFAULT', async () => {
      assert.deepEqual(await designation(), [], 'nobody is a demonstration account by default');
      const cols = await q(`SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
        WHERE (table_name, column_name) IN (('companies','isDemo'), ('guard_profiles','demoCompanyId')) ORDER BY 1`);
      assert.deepEqual(cols.map((c: any) => [c.table_name, c.column_name, c.data_type, c.is_nullable, c.column_default]), [
        ['companies', 'isDemo', 'boolean', 'NO', 'false'],
        ['guard_profiles', 'demoCompanyId', 'integer', 'YES', null],
      ]);
      const me = await api('GET', '/companies/me', G.token);
      assert.equal(me.status, 200);
      assert.ok(!('isDemo' in me.body), 'not serialised for a company');
      const gp = await api('GET', '/guards/me', gG.token);
      assert.ok(gp.status === 200, errText(gp));
      assert.ok(!JSON.stringify(gp.body).includes('demoCompanyId'), 'not serialised for a Guard');
    });

    const designate = (token: string, companyId: number, guardIds: number[]) =>
      api('PUT', `/admin/demonstration/companies/${companyId}`, token, { guardIds });

    await test('DD-02-DESIGNATION-AUTH', async () => {
      for (const [who, token, expected] of [
        ['company owner', D.token, 403], ['guard', gD.token, 403], ['anonymous', '', 401], ['admin without two-step verification', adminNoMfa.token, 403],
      ] as const) {
        const r = await designate(token, D.companyId!, [gD.guardId!]);
        assert.equal(r.status, expected, `${who}: ${r.status} ${r.text}`);
      }
      const noMfa = await designate(adminNoMfa.token, D.companyId!, [gD.guardId!]);
      assert.match(errText(noMfa), /two-step verification/);
      assert.equal((await api('GET', `/admin/demonstration/companies/${D.companyId}`, D.token)).status, 403);
      assert.deepEqual(await designation(), [], 'nothing changed');
    });

    // Enrol the Platform Admin: from here on only two-step sessions work for it.
    const enrol = await api('POST', '/auth/mfa/totp/enrol', adminNoMfa.token);
    assert.equal(enrol.status, 200, enrol.text);
    const confirmed = await api('POST', '/auth/mfa/totp/confirm', adminNoMfa.token, { code: totpAt(enrol.body.secret, Date.now()) });
    assert.equal(confirmed.status, 201, confirmed.text);
    const admin = { token: confirmed.body.accessToken as string };

    await test('DD-03-PRECONDITIONS', async () => {
      const cases: Array<[string, number, number[], number]> = [
        ['pending company', P.companyId!, [gX.guardId!], 409],
        ['linked Guard left out of the list', D.companyId!, [gX.guardId!], 409],
        ['listed Guard linked to another company', D.companyId!, [gD.guardId!, gY.guardId!], 409],
        ['unknown Guard', D.companyId!, [gD.guardId!, 999999], 404],
        ['unknown company', 999999, [gD.guardId!], 404],
      ];
      for (const [what, companyId, guardIds, status] of cases) {
        const r = await designate(admin.token, companyId, guardIds);
        assert.equal(r.status, status, `${what}: ${r.status} ${r.text}`);
      }
      // A listed Guard with an application elsewhere (no relationship) is refused too.
      const hJob = await api('POST', '/jobs', H.token, { title: `H open ${RUN}`, guardsRequired: 1, hourlyRate: 15, status: 'open' });
      assert.equal(hJob.status, 201, errText(hJob));
      const applied = await api('POST', '/job-applications', gX.token, { jobId: hJob.body.id });
      assert.equal(applied.status, 201, errText(applied));
      const withApplication = await designate(admin.token, D.companyId!, [gD.guardId!, gX.guardId!]);
      assert.equal(withApplication.status, 409, withApplication.text);
      await q(`DELETE FROM job_applications WHERE id = $1`, [applied.body.id]);
      await q(`UPDATE jobs SET status = 'closed' WHERE id = $1`, [hJob.body.id]);
      assert.equal((await api('POST', '/admin/demonstration/companies/1', admin.token, { guardIds: [1] })).status, 404, 'no other verb');
      assert.deepEqual(await designation(), [], 'nothing changed by any refusal');
      assert.equal(Number((await one(`SELECT count(*) n FROM audit_logs WHERE action = 'company.demonstration_designated'`)).n), 0);
    });

    await test('DD-04-DESIGNATE', async () => {
      const r = await designate(admin.token, D.companyId!, [gD.guardId!]);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.body, { companyId: D.companyId, isDemo: true, guardIds: [gD.guardId], changed: true });
      const again = await designate(admin.token, D.companyId!, [gD.guardId!]);
      assert.equal(again.status, 200);
      assert.equal(again.body.changed, false, 'idempotent');
      const d2 = await designate(admin.token, D2.companyId!, [gD2.guardId!]);
      assert.equal(d2.status, 200, d2.text);
      assert.deepEqual(await designation(), [
        { k: `c${D.companyId}`, v: 'true' }, { k: `c${D2.companyId}`, v: 'true' },
        { k: `g${gD.guardId}`, v: String(D.companyId) }, { k: `g${gD2.guardId}`, v: String(D2.companyId) },
      ].sort((a, b) => a.k.localeCompare(b.k)));
      const audits = await q(`SELECT "companyId", "userId", "beforeData", "afterData" FROM audit_logs WHERE action = 'company.demonstration_designated' ORDER BY id`);
      assert.equal(audits.length, 2, 'audited once per real change');
      assert.deepEqual(audits[0].beforeData, { isDemo: false, guardIds: [] });
      assert.deepEqual(audits[0].afterData, { isDemo: true, guardIds: [gD.guardId], requestedGuardIds: [gD.guardId] });
      const read = await api('GET', `/admin/demonstration/companies/${D.companyId}`, admin.token);
      assert.deepEqual(read.body, { companyId: D.companyId, isDemo: true, guardIds: [gD.guardId] });
    });

    await test('DD-05-ONE-WAY', async () => {
      const before = await designation();
      assert.equal((await api('DELETE', `/admin/demonstration/companies/${D.companyId}`, admin.token)).status, 404, 'no removal route');
      assert.equal((await designate(admin.token, D.companyId!, [])).status, 400, 'an empty list is invalid');
      const rebind = await designate(admin.token, D.companyId!, [gD.guardId!, gD2.guardId!]);
      assert.equal(rebind.status, 409, 'a Guard of another demonstration company cannot be re-bound');
      for (const body of [{ isDemo: false }, { isDemo: true }]) {
        assert.equal((await api('PATCH', '/companies/me', D.token, body)).status, 400, `company PATCH ${JSON.stringify(body)}`);
        assert.equal((await api('PATCH', '/companies/me', G.token, body)).status, 400);
      }
      for (const body of [{ demoCompanyId: null }, { demoCompanyId: G.companyId }]) {
        assert.equal((await api('PATCH', '/guards/me', gD.token, body)).status, 400, `guard PATCH ${JSON.stringify(body)}`);
      }
      assert.deepEqual(await designation(), before, 'unchanged');
    });

    await test('DD-06-GENUINE-UNCHANGED', async () => {
      const refused = await shift(G, siteG, gG.guardId!, Date.now() + 3 * DAY);
      assert.equal(refused.status, 403, refused.text);
      assert.match(errText(refused), /^Guard compliance invalid: SIA licence check not recorded$/);
      await fullCompliance(G.companyId!, gG.guardId!);
      const ok = await shift(G, siteG, gG.guardId!, Date.now() + 3 * DAY);
      assert.equal(ok.status, 201, ok.text);
      const summary = (await api('GET', '/compliance/statuses', G.token)).body.find((s: any) => s.guardId === gG.guardId);
      assert.equal(summary.complianceStatus, 'valid');
      assert.ok(!('demonstration' in summary), 'genuine summaries carry no demonstration field');
    });

    let demoShiftId = 0;
    await test('DD-07-DEMO-WORKFLOW', async () => {
      const created = await shift(D, siteD, gD.guardId!, Date.now() - 10 * 60_000, 3);
      assert.equal(created.status, 201, created.text);
      demoShiftId = sid(created);
      const accepted = await api('PATCH', `/shifts/${demoShiftId}/respond`, gD.token, { response: 'accepted' });
      assert.equal(accepted.status, 200, accepted.text);
      const bookOn = await api('POST', '/attendance/check-in', gD.token, { shiftId: demoShiftId });
      assert.ok(bookOn.status === 201 || bookOn.status === 200, bookOn.text);
      const incident = await api('POST', '/incidents', gD.token, { shiftId: demoShiftId, title: 'DEMO incident', notes: 'Demonstration only.', severity: 'low' });
      assert.ok(incident.status === 201 || incident.status === 200, `incident: ${incident.text}`);
      const offer = await shift(D, siteD, gD.guardId!, Date.now() + 5 * DAY);
      assert.equal(offer.status, 201, `future offer: ${offer.text}`);
      const futureAccept = await api('PATCH', `/shifts/${sid(offer)}/respond`, gD.token, { response: 'accepted' });
      assert.equal(futureAccept.status, 200, futureAccept.text);
      assert.deepEqual(await complianceRows(gD.guardId!), { checks: 0, documents: 0, records: 0, screenings: 0 }, 'no compliance record of any kind');
      const sia = await one(`SELECT "siaLicenseNumber", "siaExpiryDate", status, "approvalStatus" FROM guard_profiles WHERE id = $1`, [gD.guardId]);
      assert.equal(sia.siaExpiryDate, null);
      assert.equal(sia.status, 'pending');
    });

    // Mixed relationships cannot be created through any route (DD-12/13), so they are inserted directly here to prove the
    // deployment gate refuses them on its own, whatever compliance records exist.
    const link = (companyId: number, guardId: number) =>
      q(`INSERT INTO company_guards ("companyId","guardId",status,"relationshipType") VALUES ($1,$2,'ACTIVE','EMPLOYEE') ON CONFLICT DO NOTHING`, [companyId, guardId]);

    let gShiftId = 0;
    const gateError = /ForbiddenException: Guard is not active\/approved for this company$/;
    await test('DD-08-MISMATCH-ASSIGNMENT', async () => { try {
      await link(G.companyId!, gD.guardId!);       // demo Guard in a genuine company
      await link(D.companyId!, gX.guardId!);       // genuine Guard in a demo company
      await link(D.companyId!, gD2.guardId!);      // another demonstration company's Guard
      await fullCompliance(G.companyId!, gD.guardId!);
      await fullCompliance(D.companyId!, gX.guardId!);
      await fullCompliance(D.companyId!, gD2.guardId!);
      const gate = /^Guard is not active\/approved for this company$/;
      for (const [what, owner, siteId, guardId] of [
        ['demo Guard, genuine company', G, siteG, gD.guardId!], ['genuine Guard, demo company', D, siteD, gX.guardId!], ['other demo company\'s Guard', D, siteD, gD2.guardId!],
      ] as const) {
        const r = await shift(owner, siteId, guardId, Date.now() + 7 * DAY);
        assert.equal(r.status, 403, `${what}: create ${r.text}`);
        assert.match(errText(r), gate, what);
      }
      // retime and replace on the demonstration company's own shift
      const own = await shift(D, siteD, gD.guardId!, Date.now() + 9 * DAY);
      assert.equal(own.status, 201, own.text);
      const replaced = await api('POST', `/shifts/${sid(own)}/replace-guard`, D.token, {
        replacementGuardId: gX.guardId, reasonCategory: REPLACE_GUARD_REASON_CATEGORY_KEYS[0], reason: 'demo replace',
      });
      // replace-guard reports any refusal of the replacement's eligibility as its own 422, with the gate's message
      assert.equal(replaced.status, 422, `replace: ${replaced.text}`);
      assert.equal(replaced.body.code, 'REPLACE_GUARD_COMPLIANCE_BLOCKED');
      assert.match(errText(replaced), gate);
      // accept and Book On on a genuine company's shift handed to the demo Guard
      const gShift = await shift(G, siteG, gG.guardId!, Date.now() - 5 * 60_000, 2);
      assert.equal(gShift.status, 201, gShift.text);
      gShiftId = sid(gShift);
      await q(`UPDATE shifts SET "guardId" = $2 WHERE id = $1`, [sid(gShift), gD.guardId]);
      const accept = await api('PATCH', `/shifts/${sid(gShift)}/respond`, gD.token, { response: 'accepted' });
      assert.equal(accept.status, 403, `accept: ${accept.text}`);
      await q(`UPDATE shifts SET status = 'accepted' WHERE id = $1`, [sid(gShift)]);
      const bookOn = await api('POST', '/attendance/check-in', gD.token, { shiftId: sid(gShift) });
      assert.equal(bookOn.status, 403, `Book On: ${bookOn.text}`);
      const retime = await api('PATCH', `/shifts/${sid(gShift)}`, G.token, { start: iso(Date.now() + 11 * DAY), end: iso(Date.now() + 11 * DAY + 2 * HOUR) });
      assert.equal(retime.status, 403, `retime: ${retime.text}`);
      // the rota eligibility projection
      const { AvailabilityService } = await import('../src/availability/availability.service');
      const evaluation = await app.get(AvailabilityService).evaluateGuardForShift({
        companyId: G.companyId!, guardId: gD.guardId!, startAt: new Date(Date.now() + 12 * DAY), endAt: new Date(Date.now() + 12 * DAY + HOUR),
      });
      assert.equal(evaluation.isEligible, false);
      const { ComplianceService } = await import('../src/compliance/compliance.service');
      for (const [companyId, guardId] of [[G.companyId!, gD.guardId!], [D.companyId!, gX.guardId!], [D.companyId!, gD2.guardId!], [D2.companyId!, gD.guardId!]]) {
        await assert.rejects(app.get(ComplianceService).assertGuardAssignable(companyId, guardId), gateError);
      }
      await app.get(ComplianceService).assertGuardAssignable(D.companyId!, gD.guardId!);
      await app.get(ComplianceService).assertGuardAssignable(G.companyId!, gG.guardId!);
    } finally {
      // the genuine company's shift this test handed to the demo Guard by SQL goes, with its timesheet
      if (gShiftId) {
        await q(`DELETE FROM timesheets WHERE "shiftId" = $1`, [gShiftId]);
        await q(`DELETE FROM shifts WHERE id = $1`, [gShiftId]);
      }
      await q(`DELETE FROM company_guards WHERE ("companyId","guardId") IN (($1,$2),($3,$4),($3,$5))`, [G.companyId, gD.guardId, D.companyId, gX.guardId, gD2.guardId]);
      await q(`DELETE FROM guard_compliance_checks WHERE ("companyId","guardId") IN (($1,$2),($3,$4),($3,$5))`, [G.companyId, gD.guardId, D.companyId, gX.guardId, gD2.guardId]);
      await q(`DELETE FROM guard_documents WHERE ("companyId","guardId") IN (($1,$2),($3,$4),($3,$5))`, [G.companyId, gD.guardId, D.companyId, gX.guardId, gD2.guardId]);
    }
      // A demo Guard that lost its relationship is refused too (the demo exemption needs an ACTIVE relationship).
      const { ComplianceService } = await import('../src/compliance/compliance.service');
      await assert.rejects(app.get(ComplianceService).assertGuardAssignable(D.companyId!, gD2.guardId!), gateError);
    });

    await test('DD-09-GATE-COVERAGE', async () => {
      const src = (f: string) => readFileSync(join(__dirname, '..', 'src', f), 'utf8');
      const count = (f: string) => (src(f).match(/complianceService\.assertGuardAssignable\(/g) ?? []).length;
      assert.equal(count('shift/shift.service.ts'), 7, 'create, createForUser, accept, retime x2, Book On, replace');
      assert.equal(count('shift-amendment/shift-amendment.service.ts'), 1);
      assert.equal(count('availability/availability.service.ts'), 1);
      const gate = src('compliance/compliance.service.ts').split('async assertGuardAssignable')[1].split('async getBlockingRecords')[0];
      assert.match(gate, /readDemonstrationPairing/);
      assert.match(gate, /pairing === 'mismatched'\) throw new ForbiddenException/);
    });

    let dJob = 0; let gJob = 0; let d2Job = 0;
    await test('DD-10-GENUINE-JOBS', async () => {
      dJob = (await api('POST', '/jobs', D.token, { title: `DEMO open ${RUN}`, guardsRequired: 1, hourlyRate: 15, status: 'open' })).body.id;
      gJob = (await api('POST', '/jobs', G.token, { title: `Genuine open ${RUN}`, guardsRequired: 1, hourlyRate: 15, status: 'open' })).body.id;
      d2Job = (await api('POST', '/jobs', D2.token, { title: `DEMO2 open ${RUN}`, guardsRequired: 1, hourlyRate: 15, status: 'open' })).body.id;
      assert.ok(dJob && gJob && d2Job);
      for (const guard of [gX, gG, gY]) {
        const list = await api('GET', '/jobs', guard.token);
        const ids = list.body.map((j: any) => j.id);
        assert.ok(ids.includes(gJob), 'genuine job listed');
        assert.ok(!ids.includes(dJob) && !ids.includes(d2Job), 'no demonstration job');
        for (const id of [dJob, d2Job]) {
          assert.equal((await api('GET', `/jobs/${id}`, guard.token)).status, 404);
          const apply = await api('POST', '/job-applications', guard.token, { jobId: id });
          assert.equal(apply.status, 404, apply.text);
          assert.equal(errText(apply), 'Job not found');
        }
      }
    });

    await test('DD-11-DEMO-JOBS', async () => {
      const list = await api('GET', '/jobs', gD.token);
      assert.deepEqual(list.body.map((j: any) => j.id), [dJob], 'only its own demonstration company');
      for (const id of [gJob, d2Job]) {
        assert.equal((await api('GET', `/jobs/${id}`, gD.token)).status, 404);
        assert.equal((await api('POST', '/job-applications', gD.token, { jobId: id })).status, 404);
      }
      assert.equal((await api('GET', `/jobs/${dJob}`, gD.token)).status, 200);
      assert.deepEqual((await api('GET', '/jobs', gD2.token)).body.map((j: any) => j.id), [d2Job]);
      assert.equal(Number((await one(`SELECT count(*) n FROM job_applications WHERE "guardId" = ANY($1::int[])`, [[gD.guardId, gD2.guardId]])).n), 0);
    });

    await test('DD-12-INVITATIONS', async () => {
      // The redemption routes allow 10 calls a minute; the setup joins used four of them.
      const wait = lastJoinAt + 61_000 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const relationships = async () => Number((await one(`SELECT count(*) n FROM company_guards`)).n);
      const before = await relationships();
      for (const [what, owner, guard] of [
        ['demo code → genuine Guard', D, gX], ['genuine code → demo Guard', G, gD], ['other demo company code → demo Guard', D2, gD],
        ['demo code → other demo company\'s Guard', D, gD2],
      ] as const) {
        const code = await invite(owner);
        if (owner === D && guard === gX) {
          const preview = await api('POST', '/guards/me/invitations/preview', guard.token, { code });
          assert.equal(preview.status, 404, `${what}: preview ${preview.text}`);
        }
        const accept = await api('POST', '/guards/me/invitations/accept', guard.token, { code });
        assert.equal(accept.status, 404, `${what}: accept ${accept.text}`);
        assert.equal(errText(accept), 'That invitation code is not valid.', 'the generic answer');
        const used = await one(`SELECT "usedAt" FROM company_guard_invitations WHERE "companyId" = $1 ORDER BY id DESC LIMIT 1`, [owner.companyId]);
        assert.equal(used.usedAt, null, 'the code is not consumed');
      }
      assert.equal(await relationships(), before, 'no relationship created');
      const audited = await q(`SELECT DISTINCT "afterData"->>'reason' AS r FROM audit_logs WHERE action LIKE 'company_guard_invitation.%_failed' AND "afterData"->>'reason' = 'demonstration_mismatch'`);
      assert.equal(audited.length, 1);
      // its own company's code still works (already a member: idempotent)
      const own = await api('POST', '/guards/me/invitations/accept', gD.token, { code: await invite(D) });
      assert.ok(own.status === 200 || own.status === 201, own.text);
    });

    await test('DD-13-HIRE-AND-ADMIN-LINK', async () => {
      const { CompanyGuardService } = await import('../src/company-guard/company-guard.service');
      const svc = app.get(CompanyGuardService);
      for (const [companyId, guardId] of [[G.companyId!, gD.guardId!], [D.companyId!, gX.guardId!], [D.companyId!, gD2.guardId!]]) {
        await assert.rejects(ds.transaction((m) => svc.ensureRelationship({ companyId, guardId }, m)), /This Guard cannot join this company/);
        const r = await api('POST', '/company-guards', admin.token, { companyId, guardId });
        assert.equal(r.status, 403, `admin link ${companyId}/${guardId}: ${r.text}`);
      }
      assert.equal(Number((await one(`SELECT count(*) n FROM company_guards WHERE ("companyId","guardId") IN (($1,$2),($3,$4),($3,$5))`,
        [G.companyId, gD.guardId, D.companyId, gX.guardId, gD2.guardId])).n), 0);
      // a genuine hire is unaffected
      await ds.transaction((m) => svc.ensureRelationship({ companyId: H.companyId!, guardId: gX.guardId! }, m));
      await q(`DELETE FROM company_guards WHERE "companyId" = $1 AND "guardId" = $2`, [H.companyId, gX.guardId]);
    });

    await test('DD-14-MATCHING', async () => {
      const { JobMatchService } = await import('../src/job-match/job-match.service');
      const svc: any = app.get(JobMatchService);
      await q(`UPDATE guard_profiles SET status = 'approved' WHERE id = ANY($1::int[])`, [[gX.guardId, gD.guardId, gD2.guardId]]);
      const genuinePool = (await svc.marketplaceCandidates(G.companyId)).map((g: any) => g.id);
      assert.ok(genuinePool.includes(gX.guardId), 'genuine candidates still offered');
      assert.ok(!genuinePool.includes(gD.guardId) && !genuinePool.includes(gD2.guardId), 'no demonstration Guard');
      const demoPool = (await svc.marketplaceCandidates(D.companyId)).map((g: any) => g.id);
      assert.deepEqual(demoPool, [], 'its own demo Guard is already linked; no genuine or other demo Guard');
      const d2Pool = (await svc.marketplaceCandidates(D2.companyId)).map((g: any) => g.id);
      assert.ok(!d2Pool.includes(gX.guardId) && !d2Pool.includes(gD.guardId));
      await q(`UPDATE guard_profiles SET status = 'pending' WHERE id = ANY($1::int[])`, [[gX.guardId, gD.guardId, gD2.guardId]]);
    });

    await test('DD-15-COMPLIANCE-VIEW', async () => {
      const list = await api('GET', '/compliance/statuses', D.token);
      assert.equal(list.status, 200, list.text);
      const s = list.body.find((x: any) => x.guardId === gD.guardId);
      assert.equal(s.complianceStatus, 'invalid');
      assert.equal(s.assignable, true);
      assert.equal(s.demonstration, true);
      assert.deepEqual(s.companyChecks, { sia: null, rightToWork: null });
      const req = Object.fromEntries(s.requirements.map((r: any) => [r.key, r]));
      assert.deepEqual([req.sia_check.state, req.sia_check.detail], ['missing', DEMO_SIA]);
      assert.deepEqual([req.right_to_work_check.state, req.right_to_work_check.detail], ['missing', DEMO_RTW]);
      assert.ok(s.requirements.every((r: any) => r.state !== 'met'), 'nothing is met');
      assert.deepEqual(s.blockingReasons.slice(0, 2), ['Demonstration account: no SIA licence has been checked', 'Demonstration account: no right to work check has been made']);
      assert.match(s.warnings[0], /^Demonstration Guard: compliance checks are not applicable and have not been performed/);
      const text = JSON.stringify({ ...s, documents: undefined });
      assert.doesNotMatch(text, /"valid"|"met"|confirmed|Verified|Licence active|Continuous right to work/i);
      assert.equal(s.documents.length, 0);
      const own = await api('GET', '/compliance/mine/status', gD.token);
      assert.equal(own.status, 200, own.text);
      assert.equal(own.body.complianceStatus, 'invalid');
      assert.equal(own.body.assignable, false, 'the Guard view never says eligible');
      assert.match(own.body.blockingReasons[0], /^Demonstration account: no SIA licence or right to work check has been made/);
      const genuineOwn = await api('GET', '/compliance/mine/status', gX.token);
      assert.ok(!('demonstration' in genuineOwn.body));
      assert.ok(!genuineOwn.body.blockingReasons.some((r: string) => /Demonstration/.test(r)));
    });

    await test('DD-16-NO-COMPLIANCE-WRITES', async () => {
      const { GuardComplianceCheckService } = await import('../src/compliance/guard-compliance-check.service');
      const { GuardComplianceService } = await import('../src/compliance/guard-compliance.service');
      const { ComplianceService } = await import('../src/compliance/compliance.service');
      const refused = /cannot be recorded for a demonstration account/;
      await assert.rejects(app.get(GuardComplianceCheckService).recordForCompanyUser(D.userId, 'company' as any, {
        guardId: gD.guardId, kind: 'sia', outcome: 'confirmed', method: 'sia_public_register', checkDate: '2026-11-01', expiryDate: '2029-01-01',
        licenceNumber: '0000000000000000', checkedByName: 'Reviewer',
      } as any), refused);
      await assert.rejects(app.get(ComplianceService).upsertForCompanyUser(D.userId, 'company' as any, {
        guardId: gD.guardId, type: 'SIA', documentName: 'SIA', expiryDate: '2029-01-01',
      } as any), refused);
      await assert.rejects(app.get(GuardComplianceService).uploadDocumentForCompanyUser(D.userId, 'company' as any, {
        guardId: gD.guardId, type: 'sia_licence', originalFileName: 'x.pdf', mimeType: 'application/pdf', sizeBytes: 1000,
      } as any), refused);
      await assert.rejects(app.get(GuardComplianceService).uploadDocumentForGuardUser(gD.userId, {
        companyId: D.companyId, type: 'sia_licence', originalFileName: 'x.pdf', mimeType: 'application/pdf', sizeBytes: 1000,
      } as any), refused);
      const [doc] = await q(`INSERT INTO guard_documents ("guardId","companyId",type,"storageProvider","storageKey","originalFileName","mimeType","sizeBytes","uploadCompletedAt",verified)
        VALUES ($1,$2,'sia_licence','s3-compatible','demo-spec/verify','e.pdf','application/pdf','1024',now(),false) RETURNING id`, [gD.guardId, D.companyId]);
      await assert.rejects(app.get(GuardComplianceService).verifyDocumentForCompanyUser(D.userId, 'company' as any, doc.id, true), refused);
      assert.equal((await one(`SELECT verified FROM guard_documents WHERE id = $1`, [doc.id])).verified, false);
      await q(`DELETE FROM guard_documents WHERE id = $1`, [doc.id]);
      assert.deepEqual(await complianceRows(gD.guardId!), { checks: 0, documents: 0, records: 0, screenings: 0 });
      // the genuine company still records checks normally (exercised by DD-06 and company-compliance-checks.spec.ts)
    });

    await test('DD-17-NO-LAPSE-OR-REMINDER', async () => {
      const { SafetyAlertService } = await import('../src/safety-alert/safety-alert.service');
      const { ComplianceService } = await import('../src/compliance/compliance.service');
      await q(`UPDATE shifts SET status = 'in_progress' WHERE id = $1`, [demoShiftId]);
      // A genuine Guard of H on shift without checks: the control that the sweep still works.
      const hSite = await siteFor(H, 'H');
      const [hShift] = await q(`INSERT INTO shifts ("companyId","guardId","siteId","siteName",start,"end",status,"checkCallIntervalMinutes")
        VALUES ($1,$2,$3,'H site',$4,$5,'in_progress',60) RETURNING id`, [H.companyId, gY.guardId, hSite, new Date(Date.now() - HOUR), new Date(Date.now() + HOUR)]);
      await app.get(SafetyAlertService).runComplianceLapseScan(new Date());
      const lapses = await q(`SELECT "companyId" FROM safety_alerts WHERE type = 'compliance_lapse'`);
      assert.ok(lapses.every((a: any) => Number(a.companyId) !== D.companyId), 'nothing raised for the demonstration pair');
      assert.ok(lapses.some((a: any) => Number(a.companyId) === H.companyId), 'the genuine lapse is still raised');
      await q(`UPDATE shifts SET status = 'cancelled' WHERE id = $1`, [hShift.id]);
      await q(`DELETE FROM notifications WHERE type = 'compliance_alert'`);
      await app.get(ComplianceService).runDailyComplianceReminders();
      const reminders = await q(`SELECT "userId", message FROM notifications WHERE type = 'compliance_alert'`);
      assert.ok(!reminders.some((n: any) => Number(n.userId) === D.userId), 'no reminder to the demonstration company');
      assert.ok(reminders.some((n: any) => Number(n.userId) === H.userId), 'genuine reminders still sent');
    });

    await test('DD-18-EMERGENCY-ISOLATED', async () => {
      const since = new Date();
      const r = await api('POST', '/alerts', gD.token, { shiftId: demoShiftId, type: 'panic', priority: 'critical' });
      assert.ok(r.status === 201 || r.status === 200, r.text);
      const all = await q(`SELECT DISTINCT "userId" FROM notifications WHERE "createdAt" >= $1`, [since]);
      assert.ok(all.length >= 1, 'someone was notified');
      assert.deepEqual(all.map((x: any) => Number(x.userId)).sort(), [D.userId], 'only the demonstration owner');
      const { emergencyRecipientUserIds } = await import('../src/safety-alert/emergency-alert');
      assert.deepEqual(await emergencyRecipientUserIds(ds.manager, D.companyId!), [D.userId]);
    });

    await test('DD-19-REPORTING-ISOLATED', async () => {
      const book = await api('POST', '/attendance/check-out', gD.token, { shiftId: demoShiftId });
      assert.ok(book.status === 201 || book.status === 200, `Book Off: ${book.text}`);
      const dNames = [`demo ${RUN}`, 'demoguard Guard', 'DEMO incident', `DEMO open ${RUN}`];
      for (const path of ['/timesheets', '/company-guards', '/compliance/statuses', '/shifts', '/jobs', '/job-applications', '/incidents',
        ...['shift-attendance', 'welfare-monitoring'].map((r) => '/reports/' + r + '?from=' + iso(Date.now() - 14 * DAY).slice(0, 10) + '&to=' + iso(Date.now() + 15 * DAY).slice(0, 10)),
        ...['margin', 'financial-consistency', 'incidents', 'welfare', 'sites-risk'].map((r) => '/reports/' + r), '/alerts/company',
        '/payroll-batches', '/invoice-batches', '/payment-records', '/notifications']) {
        const r = await api('GET', path, G.token);
        if (r.status === 404) continue;
        assert.ok(r.status < 300, `${path}: ${r.status} ${r.text.slice(0, 200)}`);
        for (const name of dNames) assert.ok(!r.text.includes(name), `${path} leaks ${name}`);
        assert.ok(!r.text.includes(`"guardId":${gD.guardId},`), `${path} leaks the demonstration Guard`);
      }
    });

    await test('DD-20-CONTAINMENT', async () => {
      const suspend = await api('PUT', `/admin/companies/${D.companyId}/verification`, admin.token, { status: 'suspended', reason: 'Demonstration access paused.' });
      assert.equal(suspend.status, 200, suspend.text);
      assert.deepEqual((await api('GET', '/jobs', gD.token)).body, [], 'its job is hidden even from its own Guard');
      assert.equal((await api('POST', '/company-guards/invitations', D.token, {})).body.code, 'COMPANY_NOT_APPROVED');
      const newShift = await shift(D, siteD, gD.guardId!, Date.now() + 14 * DAY);
      assert.equal(newShift.body.code, 'COMPANY_NOT_APPROVED', 'no new demonstration shift');
      const reinstate = await api('PUT', `/admin/companies/${D.companyId}/verification`, admin.token, { status: 'approved' });
      assert.equal(reinstate.status, 200, reinstate.text);
      assert.deepEqual(await designation(), [
        { k: `c${D.companyId}`, v: 'true' }, { k: `c${D2.companyId}`, v: 'true' },
        { k: `g${gD.guardId}`, v: String(D.companyId) }, { k: `g${gD2.guardId}`, v: String(D2.companyId) },
      ].sort((a, b) => a.k.localeCompare(b.k)), 'suspension leaves the designation as it was');
    });
  } finally {
    await app.close();
  }
  console.log(JSON.stringify({ event: 'demonstration_designation_tests', passed, failed: failures }));
  if (failures.length) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
