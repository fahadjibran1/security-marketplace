#!/usr/bin/env node
/**
 * S4-001 client: Guard registration email confirmation, emailed correction links, and the Platform Admin panel wiring.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadTs, ROOT } = require('./load-ts.cjs');

const helpers = loadTs('src/navigation/guard-email-correction.ts');
const links = loadTs('src/components/account/accountLinks.ts');

assert.equal(helpers.registrationConfirmEmailError('guard@example.com', ''), 'Confirm the email address.');
assert.equal(helpers.registrationConfirmEmailError('guard@example.com', 'other@example.com'), 'The two email addresses do not match.');
assert.equal(helpers.registrationConfirmEmailError(' Guard@Example.com ', 'guard@example.com'), null);
assert.equal(helpers.registrationEmailsMatch('a@example.com', 'A@example.com'), true);

assert.equal(helpers.lookupQueryError(''), 'Enter the Guard\'s email address or 16-digit SIA licence number.');
assert.equal(helpers.lookupQueryError('123'), 'Enter a full email address or a 16-digit SIA licence number.');
assert.equal(helpers.lookupQueryError('1234567890123456'), null);
assert.equal(helpers.replacementEmailError('old@example.com', 'old@example.com'), 'The replacement email is the same as the address already on the account.');
assert.equal(helpers.correctionReasonError(''), 'Record why this email correction is needed.');

const TOKEN = 'Qm9vbXRva2VuLXRoYXQtaXMtbG9uZy1lbm91Z2gtMTIzNDU2';
assert.deepEqual(links.parseAccountLink('/confirm-email-change', `?token=${TOKEN}`), { kind: 'confirm-email-change', token: TOKEN });

const auth = fs.readFileSync(path.join(ROOT, 'src/screens/AuthScreen.tsx'), 'utf8');
assert.match(auth, /label="Confirm email"/);
assert.match(auth, /registrationConfirmEmailError/);

const admin = fs.readFileSync(path.join(ROOT, 'src/screens/AdminDashboardScreen.tsx'), 'utf8');
assert.match(admin, /GuardEmailCorrectionPanel/);
assert.match(admin, /emailCorrection/);

const panel = fs.readFileSync(path.join(ROOT, 'src/components/admin/GuardEmailCorrectionPanel.tsx'), 'utf8');
assert.match(panel, /lookupGuardForEmailCorrection/);
assert.match(panel, /initiateGuardEmailCorrection/);
assert.match(panel, /SIA licence number/);

const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
assert.ok(vercel.rewrites.some((r) => r.source === '/confirm-email-change'));

console.log(JSON.stringify({ event: 'guard_email_correction_ui_tests_passed', tests: 14 }));
