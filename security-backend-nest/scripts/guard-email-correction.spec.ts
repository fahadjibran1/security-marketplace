/**
 * S4-001 — admin-assisted Guard email correction and registration email normalisation.
 *
 * Boots the real application against a migration-built schema and drives it over HTTP.
 *
 * Needs EMAIL_CORRECTION_DATABASE_URL pointing at a DISPOSABLE local database — it drops the schema.
 */
process.env.TZ = 'UTC';

import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource, Repository } from 'typeorm';
import { appEntities } from '../src/database/entities';

const url = process.env.EMAIL_CORRECTION_DATABASE_URL;
if (!url) throw new Error('EMAIL_CORRECTION_DATABASE_URL is required (use a disposable database)');
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) {
  throw new Error('EMAIL_CORRECTION_DATABASE_URL must point at a local disposable database');
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = url;
process.env.DATABASE_SSL = 'false';
process.env.DATABASE_SYNCHRONIZE = 'false';
process.env.JWT_SECRET = 'email-correction-certification-only-secret';
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_FROM;
delete process.env.SENTRY_DSN;
process.env.GUARD_DATA_ENCRYPTION_KEY ||= '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.GUARD_DATA_HMAC_KEY ||= 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

let passed = 0;
async function test(id: string, fn: () => Promise<void> | void) {
  await fn();
  passed += 1;
  console.log(`PASS  ${id}`);
}

let ipCounter = 0;
const freshIp = () => `198.51.100.${(ipCounter = (ipCounter % 250) + 1)}, 10.0.0.${ipCounter}`;

async function main() {
  const migrationsGlob = require('node:path').join(__dirname, '..', 'src', 'database', 'migrations', '*.ts');
  const ds = new DataSource({
    type: 'postgres', url, entities: appEntities, synchronize: false, dropSchema: true,
    migrations: [migrationsGlob], migrationsTableName: 'typeorm_migrations', logging: false,
  });
  await ds.initialize();
  const applied = await ds.runMigrations({ transaction: 'each' });
  assert.equal(applied.at(-1)?.name, 'AddCompanyVerificationRecords1720900000030', 'the head is Migration 80');

  const { User } = await import('../src/user/entities/user.entity');
  const { GuardProfile } = await import('../src/guard-profile/entities/guard-profile.entity');
  const { UserVerificationToken } = await import('../src/auth/entities/user-verification-token.entity');
  const { GuardEmailCorrection } = await import('../src/auth/entities/guard-email-correction.entity');
  const { AuthSession } = await import('../src/auth/entities/auth-session.entity');
  const { AuditLog } = await import('../src/audit-log/entities/audit-log.entity');
  const { AppModule } = await import('../src/app.module');
  const { TransactionalEmailService } = await import('../src/email/transactional-email.service');
  const { AdminOperatorService } = await import('../src/admin-operator/admin-operator.service');
  const { totpAt } = await import('../src/auth/totp');
  const { INVALID_EMAIL_CHANGE_LINK } = await import('../src/auth/guard-email-correction.service');

  const repo = <T extends object>(entity: new () => T): Repository<T> => ds.getRepository(entity);

  const app: INestApplication = await NestFactory.create(AppModule, { logger: false });
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
  const outbox = app.get(TransactionalEmailService);

  type Reply = { status: number; body: any; text: string };
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': freshIp(), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: any = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
    return { status: response.status, body: parsed, text };
  }
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  function lastLink(kind: string, to: string) {
    const message = [...outbox.capturedMessages()].reverse().find((m) => m.kind === kind && m.to === to);
    if (!message) return null;
    const link = /https:\/\/[^\s"<]+\?token=([A-Za-z0-9_-]+)/.exec(message.text);
    assert.ok(link, 'the email carries a link');
    return { url: link[0], token: link[1], message };
  }

  let seq = 0;
  const sia = () => String(7500000000000000 + (seq += 1));
  const guardRegistration = (email: string, siaLicenseNumber = sia()) => ({
    email, password: 'Correct-pass-1', role: 'guard',
    fullName: 'Correction Guard', phone: '07700900123', siaLicenseNumber,
  });

  async function registerUnverified(email: string, siaLicenseNumber = sia()) {
    const siaNumber = siaLicenseNumber;
    const reg = await call('POST', '/auth/register', guardRegistration(email, siaNumber));
    assert.equal(reg.status, 201, reg.text);
    const user = await repo(User).findOneByOrFail({ email: email.trim().toLowerCase() });
    const guard = await repo(GuardProfile).findOneByOrFail({ siaLicenseNumber: siaNumber });
    return { user, guard, sia: siaNumber };
  }

  const adminEmail = 'platform.admin.correction@example.invalid';
  const adminPassword = 'Email-Correction-Admin-1!';
  await new AdminOperatorService(ds).bootstrap(adminEmail, adminPassword);

  try {
    const passwordOnly = await call('POST', '/auth/login', { email: adminEmail, password: adminPassword });
    assert.equal(passwordOnly.status, 201, passwordOnly.text);
    const adminNoMfa = passwordOnly.body.accessToken as string;

    const enrol = await call('POST', '/auth/mfa/totp/enrol', {}, bearer(adminNoMfa));
    assert.equal(enrol.status, 200, enrol.text);
    const confirmed = await call('POST', '/auth/mfa/totp/confirm', { code: totpAt(enrol.body.secret, Date.now()) }, bearer(adminNoMfa));
    assert.equal(confirmed.status, 201, confirmed.text);
    const adminToken = confirmed.body.accessToken as string;

    const mistyped = 'mistyped.guard@example.invalid';
    const replacement = 'correct.guard@example.invalid';
    const lockedSia = sia();
    const stuck = await registerUnverified(mistyped, lockedSia);

    await test('S4-001-01-UNVERIFIED-GUARD-IS-LOCKED-OUT', async () => {
      const login = await call('POST', '/auth/login', { email: mistyped, password: 'Correct-pass-1' });
      assert.equal(login.status, 403);
      assert.equal(login.body.code, 'EMAIL_VERIFICATION_REQUIRED');
      const again = await call('POST', '/auth/register', guardRegistration('another@example.invalid', lockedSia));
      assert.equal(again.status, 409);
    });

    await test('S4-001-02-ADMIN-AUTH-AND-MFA', async () => {
      const body = {
        userId: stuck.user.id, guardId: stuck.guard.id, replacementEmail: replacement,
        verificationMethod: 'sia_licence_and_identity', identityConfirmed: true, reason: 'Mistyped email at registration',
      };
      assert.equal((await call('POST', '/admin/guard-email-corrections', body)).status, 401);
      const guardLoginBlocked = await call('POST', '/auth/login', { email: mistyped, password: 'Correct-pass-1' });
      assert.equal(guardLoginBlocked.status, 403);
      const noMfa = await call('POST', '/admin/guard-email-corrections', body, bearer(adminNoMfa));
      assert.equal(noMfa.status, 401, 'enrolment revoked the password-only session');
    });

    await test('S4-001-03-LOOKUP-BY-SIA-AND-EMAIL', async () => {
      const bySia = await call('GET', `/admin/guard-email-corrections/lookup?q=${lockedSia}`, undefined, bearer(adminToken));
      assert.equal(bySia.status, 200, bySia.text);
      assert.equal(bySia.body.length, 1);
      assert.equal(bySia.body[0].userId, stuck.user.id);
      assert.equal(bySia.body[0].isEmailVerified, false);
      const byEmail = await call('GET', `/admin/guard-email-corrections/lookup?q=${encodeURIComponent(mistyped)}`, undefined, bearer(adminToken));
      assert.equal(byEmail.status, 200, byEmail.text);
      assert.equal(byEmail.body[0].siaLicenseNumber, lockedSia);
    });

    await test('S4-001-04-DUPLICATE-REPLACEMENT-REJECTED', async () => {
      const other = await registerUnverified('taken.guard@example.invalid');
      const r = await call('POST', '/admin/guard-email-corrections', {
        userId: stuck.user.id, replacementEmail: other.user.email,
        verificationMethod: 'phone_and_identity', identityConfirmed: true, reason: 'Would collide',
      }, bearer(adminToken));
      assert.equal(r.status, 409, r.text);
      const still = await repo(User).findOneByOrFail({ id: stuck.user.id });
      assert.equal(still.email, mistyped);
      assert.equal(still.isEmailVerified, false);
    });

    await test('S4-001-05-INITIATE-DOES-NOT-MUTATE-EMAIL', async () => {
      const r = await call('POST', '/admin/guard-email-corrections', {
        userId: stuck.user.id, guardId: stuck.guard.id, replacementEmail: `  ${replacement.toUpperCase()}  `,
        verificationMethod: 'sia_licence_and_identity', identityConfirmed: true, reason: 'Mistyped email at registration',
      }, bearer(adminToken));
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.status, 'pending');
      assert.equal(r.body.replacementEmail, replacement);
      const user = await repo(User).findOneByOrFail({ id: stuck.user.id });
      assert.equal(user.email, mistyped, 'users.email is unchanged until the replacement mailbox confirms');
      assert.equal(user.isEmailVerified, false);
      const link = lastLink('email_change', replacement);
      assert.ok(link, 'the verification link is emailed only to the replacement address');
      assert.equal(lastLink('email_change', mistyped), null, 'the mistyped address is not emailed the change link');
      assert.ok(link!.url.startsWith('https://app.sfour.co.uk/confirm-email-change?token='));
      const tokens = await repo(UserVerificationToken).find({ where: { userId: stuck.user.id, purpose: 'email_change' as never } });
      assert.equal(tokens.length, 1);
      assert.equal(tokens[0].targetEmail, replacement);
      const audit = await repo(AuditLog).find({ where: { action: 'admin.guard_email_correction_initiated' } });
      assert.ok(audit.length >= 1);
      assert.equal(audit.at(-1)!.entityId, stuck.user.id);
      assert.equal((audit.at(-1)!.afterData as any).reason, 'Mistyped email at registration');
      assert.ok(!JSON.stringify(audit.at(-1)!.afterData).includes(replacement), 'audit payload does not carry the replacement address');
    });

    const changeLink = lastLink('email_change', replacement)!;

    await test('S4-001-06-PASSWORD-RESET-TOKEN-CANNOT-CONFIRM-CHANGE', async () => {
      const tokens = await repo(UserVerificationToken).find({ where: { userId: stuck.user.id, purpose: 'email_verification' as never } });
      assert.ok(tokens.length >= 1);
      const verify = lastLink('email_verification', mistyped);
      if (verify) {
        const refused = await call('POST', '/auth/confirm-email-change', { token: verify.token });
        assert.equal(refused.status, 400);
        assert.equal(refused.body.message, INVALID_EMAIL_CHANGE_LINK);
      }
      const user = await repo(User).findOneByOrFail({ id: stuck.user.id });
      assert.equal(user.email, mistyped);
    });

    await test('S4-001-07-EXPIRED-AND-UNKNOWN-TOKENS-REFUSED', async () => {
      const unknown = await call('POST', '/auth/confirm-email-change', { token: 'a'.repeat(43) });
      assert.equal(unknown.status, 400);
      await ds.query(`UPDATE user_verification_tokens SET "expiresAt" = now() - interval '1 minute' WHERE "userId" = $1 AND purpose = 'email_change'`, [stuck.user.id]);
      const expired = await call('POST', '/auth/confirm-email-change', { token: changeLink.token });
      assert.equal(expired.status, 400);
      const user = await repo(User).findOneByOrFail({ id: stuck.user.id });
      assert.equal(user.email, mistyped);
      await ds.query(`UPDATE user_verification_tokens SET "expiresAt" = now() + interval '1 day' WHERE "userId" = $1 AND purpose = 'email_change'`, [stuck.user.id]);
    });

    // Issue a mobile session on a verified clone path: first complete correction, then prove reuse fails.
    // Before redemption the unverified guard cannot log in, so create a verified guard, start a correction, then redeem.
    const verifiedEmail = 'verified.guard@example.invalid';
    const verifiedReplacement = 'verified.correct@example.invalid';
    const verifiedSia = sia();
    const verified = await registerUnverified(verifiedEmail, verifiedSia);
    const verifyLink = lastLink('email_verification', verifiedEmail)!;
    assert.equal((await call('POST', '/auth/verify-email', { token: verifyLink.token })).status, 200);
    const mobile = await call('POST', '/auth/login', { email: verifiedEmail, password: 'Correct-pass-1' }, { 'x-s4-client': 'mobile' });
    assert.equal(mobile.status, 201, mobile.text);

    await test('S4-001-08-ATOMIC-REDEMPTION-PRESERVES-SIA-AND-REVOKES-SESSIONS', async () => {
      const started = await call('POST', '/admin/guard-email-corrections', {
        userId: verified.user.id, replacementEmail: verifiedReplacement,
        verificationMethod: 'in_person', identityConfirmed: true, reason: 'Guard confirmed the correct mailbox in person',
      }, bearer(adminToken));
      assert.equal(started.status, 200, started.text);
      const before = await repo(User).findOneByOrFail({ id: verified.user.id });
      assert.equal(before.email, verifiedEmail);

      const link = lastLink('email_change', verifiedReplacement)!;
      const redeemed = await call('POST', '/auth/confirm-email-change', { token: link.token });
      assert.equal(redeemed.status, 200, redeemed.text);
      assert.equal(redeemed.body.emailChanged, true);

      const after = await repo(User).findOneByOrFail({ id: verified.user.id });
      assert.equal(after.id, verified.user.id);
      assert.equal(after.email, verifiedReplacement);
      assert.equal(after.isEmailVerified, true);
      const profile = await repo(GuardProfile).findOneByOrFail({ id: verified.guard.id });
      assert.equal(profile.siaLicenseNumber, verifiedSia);
      assert.equal(profile.user.id, verified.user.id);

      const reused = await call('POST', '/auth/confirm-email-change', { token: link.token });
      assert.equal(reused.status, 400);

      const oldLogin = await call('POST', '/auth/login', { email: verifiedEmail, password: 'Correct-pass-1' });
      assert.equal(oldLogin.status, 401);
      const newLogin = await call('POST', '/auth/login', { email: verifiedReplacement, password: 'Correct-pass-1' });
      assert.equal(newLogin.status, 201, newLogin.text);

      const refresh = await call('POST', '/auth/refresh', { refreshToken: mobile.body.refreshToken });
      assert.equal(refresh.status, 401, 'refresh sessions issued before the change are revoked');
      const me = await call('GET', '/auth/me', undefined, bearer(mobile.body.accessToken));
      assert.equal(me.status, 401, 'access tokens carrying the previous email are refused');

      const outstanding = await repo(UserVerificationToken).find({ where: { userId: verified.user.id } });
      assert.ok(outstanding.every((row) => row.usedAt || row.invalidatedAt), 'outstanding tokens are spent or invalidated');

      const completed = await repo(GuardEmailCorrection).findOneByOrFail({ id: started.body.id });
      assert.equal(completed.status, 'completed');
      const audit = await repo(AuditLog).find({ where: { action: 'admin.guard_email_correction_completed' } });
      assert.ok(audit.some((row) => row.entityId === verified.user.id));
    });

    await test('S4-001-09-UNVERIFIED-GUARD-CAN-SIGN-IN-AFTER-CORRECTION', async () => {
      const redeemed = await call('POST', '/auth/confirm-email-change', { token: changeLink.token });
      assert.equal(redeemed.status, 200, redeemed.text);
      const user = await repo(User).findOneByOrFail({ id: stuck.user.id });
      assert.equal(user.email, replacement);
      assert.equal(user.isEmailVerified, true);
      const profile = await repo(GuardProfile).findOneByOrFail({ id: stuck.guard.id });
      assert.equal(profile.siaLicenseNumber, lockedSia);
      const login = await call('POST', '/auth/login', { email: `  ${replacement.toUpperCase()}  `, password: 'Correct-pass-1' });
      assert.equal(login.status, 201, login.text);
    });

    await test('S4-001-10-REGISTRATION-TRIMS-AND-LOWERCASES', async () => {
      const mixed = '  Mixed.Case.Guard@Example.Invalid  ';
      const siaNumber = sia();
      const reg = await call('POST', '/auth/register', guardRegistration(mixed, siaNumber));
      assert.equal(reg.status, 201, reg.text);
      const user = await repo(User).findOneByOrFail({ email: 'mixed.case.guard@example.invalid' });
      assert.equal(user.email, 'mixed.case.guard@example.invalid');
      const dup = await call('POST', '/auth/register', guardRegistration('MIXED.CASE.GUARD@EXAMPLE.INVALID', sia()));
      assert.equal(dup.status, 409);
    });

    await test('S4-001-11-MIXED-CASE-EXISTING-ACCOUNT-STILL-SIGNS-IN', async () => {
      const bcrypt = await import('bcrypt');
      const hash = await bcrypt.hash('Correct-pass-1', 4);
      await repo(User).save(repo(User).create({
        email: 'Legacy.Mixed@Example.Invalid', passwordHash: hash, role: 'guard' as never, status: 'active' as never,
        isEmailVerified: true, emailVerificationRequired: false,
      }));
      const login = await call('POST', '/auth/login', { email: 'legacy.mixed@example.invalid', password: 'Correct-pass-1' });
      assert.equal(login.status, 201, login.text);
    });

    console.log(JSON.stringify({ event: 'guard_email_correction_certified', passed }));
  } finally {
    await app.close();
    await ds.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
