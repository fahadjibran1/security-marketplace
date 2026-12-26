/**
 * S4-003 evidence-based company verification, over real HTTP against AppModule and a LOCAL disposable PostgreSQL.
 *
 *   S403-ZERO-CHECK          approve with no recorded checks is 400 COMPANY_VERIFICATION_EVIDENCE_REQUIRED
 *   S403-EVIDENCE-APPROVE    recording the mandatory checks then approving succeeds
 *   S403-REJECTED-GUARD      rejected → approved is refused; reconsideration returns the company to pending
 *   S403-IDENTITY-REREVIEW   an approved company that changes name, number or address returns to pending_verification
 *   S403-CONTACT-UNCHANGED   changing contact details alone leaves an approved company approved
 *
 * Requires COMPANY_VERIFICATION_EVIDENCE_DATABASE_URL; the host must be local.
 */
process.env.TZ = 'UTC';

import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AuthService } from '../src/auth/auth.service';
import { AdminOperatorService } from '../src/admin-operator/admin-operator.service';

const url = process.env.COMPANY_VERIFICATION_EVIDENCE_DATABASE_URL;
if (!url) throw new Error('COMPANY_VERIFICATION_EVIDENCE_DATABASE_URL is required');
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('The evidence database must be local');
process.env.DATABASE_URL = url;
delete process.env.DATABASE_POOLER_URL;
process.env.DATABASE_SSL = 'false';
process.env.DATABASE_SYNCHRONIZE = 'false';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'company-verification-evidence-local-secret-not-production';
process.env.GUARD_DATA_ENCRYPTION_KEY ||= '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.GUARD_DATA_HMAC_KEY ||= 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

const RUN = Date.now().toString(36);
let passed = 0;
const pass = (name: string) => { passed += 1; console.log(`PASS ${name}`); };
type Res = { status: number; body: any; text: string };
const errText = (r: Res) => (Array.isArray(r.body?.message) ? r.body.message.join('; ') : r.body?.message) || r.text;

async function main() {
  const { buildTypeOrmOptions } = await import('../src/database/typeorm.config');
  const migrator = new DataSource(buildTypeOrmOptions({ DATABASE_URL: url!, DATABASE_SSL: 'false', DATABASE_SYNCHRONIZE: 'false', NODE_ENV: 'test' }));
  await migrator.initialize();
  await migrator.query('DROP SCHEMA public CASCADE');
  await migrator.query('CREATE SCHEMA public');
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

  const api = async (method: string, path: string, token: string | null, body?: unknown): Promise<Res> => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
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
    const session = async (email: string, secret = password) => {
      const s: any = await auth.login({ email, password: secret });
      return { token: s.accessToken as string, userId: s.user.id as number, companyId: s.user.companyId as number };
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
    const registerCompany = async (label: string) => {
      const email = `${label}.${RUN}@s403.test`;
      const companyNumber = String(40000000 + Math.floor(Math.random() * 8999999));
      await auth.register({
        email, password, role: 'company' as any, fullName: `${label} Owner`, phone: '02000000000',
        companyName: `${label} ${RUN} Security Ltd`, companyNumber,
        address: '1 High St, London', contactDetails: `ops@${label}.test`,
      } as any);
      await verifyEmail(email);
      return { ...(await session(email)), companyNumber, email };
    };

    const adminEmail = `platform.admin.${RUN}@s403.test`;
    const adminPassword = 'S403-Admin-1!';
    await new AdminOperatorService(ds).bootstrap(adminEmail, adminPassword);
    const admin = await session(adminEmail, adminPassword);
    const decide = (companyId: number, status: string, reason?: string) =>
      api('PUT', `/admin/companies/${companyId}/verification`, admin.token, reason === undefined ? { status } : { status, reason });
    const saveEvidence = (companyId: number, companyNumber: string, extra: Record<string, unknown> = {}) =>
      api('PUT', `/admin/companies/${companyId}/verification/evidence`, admin.token, {
        companiesHouseStatus: 'verified',
        companiesHouseNumberChecked: companyNumber,
        companiesHouseCheckedAt: new Date().toISOString(),
        companiesHouseReference: 'Companies House register',
        representativeName: 'Alex Director',
        representativeRole: 'Director',
        representativeVerificationStatus: 'verified',
        evidenceVerified: true,
        reviewDueAt: new Date(Date.now() + 864e5 * 180).toISOString(),
        supportingDocumentReferences: 'CH-EXTRACT-1',
        licences: [{ kind: 'insurance', reference: 'POL-1', expiresAt: '2027-12-31', notes: null }],
        ...extra,
      });

    const alpha = await registerCompany('alpha');
    const zero = await decide(alpha.companyId, 'approved');
    assert.equal(zero.status, 400, errText(zero));
    assert.equal(zero.body.code, 'COMPANY_VERIFICATION_EVIDENCE_REQUIRED');
    const stillPending = await api('GET', `/admin/companies/${alpha.companyId}/verification`, admin.token);
    assert.equal(stillPending.body.verificationStatus, 'pending_verification');
    pass('S403-ZERO-CHECK: approve is refused when no verification checks are recorded');

    const partial = await api('PUT', `/admin/companies/${alpha.companyId}/verification/evidence`, admin.token, {
      companiesHouseStatus: 'verified', companiesHouseNumberChecked: alpha.companyNumber, companiesHouseCheckedAt: new Date().toISOString(),
    });
    assert.equal(partial.status, 200, errText(partial));
    const stillBlocked = await decide(alpha.companyId, 'approved');
    assert.equal(stillBlocked.status, 400);
    assert.equal(stillBlocked.body.code, 'COMPANY_VERIFICATION_EVIDENCE_REQUIRED');

    const saved = await saveEvidence(alpha.companyId, alpha.companyNumber);
    assert.equal(saved.status, 200, errText(saved));
    assert.equal(saved.body.evidenceVerified, true);
    assert.equal(saved.body.checklistComplete, true);
    const approved = await decide(alpha.companyId, 'approved');
    assert.equal(approved.status, 200, errText(approved));
    assert.equal(approved.body.verificationStatus, 'approved');
    pass('S403-EVIDENCE-APPROVE: mandatory checks plus reviewer confirmation allow approval');

    const beta = await registerCompany('beta');
    assert.equal((await decide(beta.companyId, 'rejected', 'Company number does not match.')).status, 200);
    const direct = await decide(beta.companyId, 'approved');
    assert.equal(direct.status, 409, errText(direct));
    assert.equal(direct.body.code, 'COMPANY_VERIFICATION_TRANSITION_NOT_ALLOWED');
    const reconsider = await api('POST', '/companies/me/verification/reconsideration', beta.token, { message: 'Number corrected.' });
    assert.equal(reconsider.status, 200, errText(reconsider));
    const blockedAgain = await decide(beta.companyId, 'approved');
    assert.equal(blockedAgain.status, 400, 'reconsideration clears reviewer confirmation, so approval still needs evidence');
    assert.equal((await saveEvidence(beta.companyId, beta.companyNumber)).status, 200);
    assert.equal((await decide(beta.companyId, 'approved')).status, 200);
    pass('S403-REJECTED-GUARD: rejected companies cannot be approved directly and must be re-reviewed');

    const renamed = await api('PATCH', '/companies/me', alpha.token, { name: `Alpha ${RUN} Holdings Ltd` });
    assert.equal(renamed.status, 200, errText(renamed));
    assert.equal(renamed.body.verificationStatus, 'pending_verification');
    const afterRename = await api('GET', `/admin/companies/${alpha.companyId}/verification`, admin.token);
    assert.equal(afterRename.body.verificationStatus, 'pending_verification');
    assert.equal(afterRename.body.evidenceVerified, false);
    const audit = await ds.query(
      `SELECT action, "beforeData", "afterData" FROM audit_logs WHERE "entityId" = $1 AND action IN ('company.verification_changed','company.verification_re_review_required') ORDER BY id`,
      [alpha.companyId],
    );
    assert.ok(audit.some((row: any) => row.action === 'company.verification_re_review_required'));
    assert.ok(audit.some((row: any) => row.afterData?.verificationStatus === 'pending_verification' && row.beforeData?.verificationStatus === 'approved'));
    pass('S403-IDENTITY-REREVIEW: changing an approved company name returns it to pending and is audited');

    assert.equal((await saveEvidence(alpha.companyId, alpha.companyNumber)).status, 200);
    assert.equal((await decide(alpha.companyId, 'approved')).status, 200);
    const contact = await api('PATCH', '/companies/me', alpha.token, { contactDetails: 'accounts@alpha.test' });
    assert.equal(contact.status, 200, errText(contact));
    assert.equal(contact.body.verificationStatus, 'approved', 'contact-only edits do not force re-review');
    pass('S403-CONTACT-UNCHANGED: contact detail edits keep an approved company approved');

    console.log(JSON.stringify({ event: 'company_verification_evidence_tests_passed', tests: passed }));
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
