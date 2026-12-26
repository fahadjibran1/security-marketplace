/**
 * S4-004 — guard-facing and company-facing wording must distinguish verified information, self-declared
 * information, outstanding checks and human approval.
 *
 *   - "Vetted" is shown only for actual S4 screening status VETTED (admin-completed screening).
 *   - Self-declared SIA licence details, expiry dates and right-to-work details are labelled Declared /
 *     Self-declared (unverified) until an S4 screening check or a company check verifies them.
 *   - Guard-facing and company-facing copy makes no unverified BS 7858 compliance claim.
 *
 * Pure modules are executed; UI wiring is asserted against source. Fictional data only.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadTs, ROOT } = require('./load-ts.cjs');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

const tests = [];
const test = (name, run) => tests.push({ name, run });

const lifecycle = loadTs('src/navigation/guard-lifecycle.ts');
const overview = loadTs('src/components/guard/profile/profileOverview.ts');
const rtw = loadTs('src/components/guard/profile/profileCompliance.ts');
const copy = loadTs('src/components/guard/profile/profileCopy.ts');
const company = loadTs('src/components/company/compliance-model.ts');
const screening = loadTs('src/components/company/workforceStatus.ts');

function sourceFiles(dir = path.join(ROOT, 'src')) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('S4-004-01 getGuardVettingLabel never returns Vetted from self-declared compliance', () => {
  const declared = {
    complianceStatus: 'valid',
    documents: [
      { type: 'sia_licence', uploadCompletedAt: '2026-01-01', verified: true },
      { type: 'right_to_work', uploadCompletedAt: '2026-01-01', verified: true },
    ],
    blockingReasons: [],
    siaExpiryDate: '2035-01-01',
    rightToWorkStatus: 'permanent',
  };
  assert.equal(lifecycle.getGuardVettingLabel(null), 'Not started');
  assert.equal(lifecycle.getGuardVettingLabel(declared), 'Complete');
  assert.equal(lifecycle.getGuardVettingLabel({ ...declared, complianceStatus: 'expiring' }), 'Expiring soon');
  for (const status of ['valid', 'expiring', 'expired', 'invalid', 'pending']) {
    assert.doesNotMatch(lifecycle.getGuardVettingLabel({ ...declared, complianceStatus: status }), /Vetted/i, status);
  }
  const source = stripComments(read('src/navigation/guard-lifecycle.ts'));
  assert.doesNotMatch(source, /return 'Vetted/);
  assert.match(source, /summary\.complianceStatus === 'valid'\) return 'Complete'/);
});

test('S4-004-02 compliance panel never displays Vetted from the compliance summary', () => {
  assert.equal(copy.complianceChecksDisplayLabel(lifecycle.getGuardVettingLabel({ complianceStatus: 'valid', documents: [], blockingReasons: [] })), 'Complete');
  assert.equal(copy.complianceChecksDisplayLabel('Vetted'), 'Complete');
  assert.equal(copy.complianceChecksDisplayLabel('Vetted — expires soon'), 'Expiring soon');
  const panel = stripComments(read('src/components/guard/GuardCompliancePanel.tsx'));
  assert.doesNotMatch(panel, /Vetted/);
  assert.match(panel, /complianceChecksDisplayLabel\(getGuardVettingLabel\(summary\)\)/);
  assert.match(copy.COMPLIANCE_COPY.declaredNote, /self-declared \(unverified\)/);
});

test('S4-004-03 declared SIA licence wording is never "valid" or verified', () => {
  const today = '2026-11-16';
  const current = overview.siaLicenceStatus({ guard: { siaLicenseNumber: 'G-1', siaExpiryDate: '2028-06-30' } }, today);
  assert.equal(current.label, 'Self-declared SIA (unverified) · expiry 30/06/2028');
  assert.equal(current.detail, 'Declared · expiry 30/06/2028');
  assert.doesNotMatch(`${current.label} ${current.detail}`, /\bvalid\b|Vetted|(?<!un)verified/i);
  const overviewModel = overview.buildProfileOverview({
    today,
    guard: overview.ready({ fullName: 'Dana Guard', phone: '0700', siaLicenseNumber: 'G-1', siaExpiryDate: '2028-06-30' }),
    compliance: overview.ready({ assignable: true, blockingReasons: [], siaExpiryDate: '2028-06-30', siaLicenceNumber: 'G-1' }),
    companies: overview.ready([]),
    emergencyContact: overview.ready(null),
    identity: overview.ready({ ninoSet: false, utrSet: false }),
    bank: overview.ready({ bankSet: false }),
    employments: overview.ready([]),
    driving: overview.ready({ licenceStatus: null, primaryTravelMethod: null }),
    screening: overview.ready({ status: 'NOT_STARTED' }),
  });
  assert.equal(overviewModel.header.sia.caption, 'Declared SIA expiry');
  assert.equal(overviewModel.header.sia.label, current.label);
  assert.doesNotMatch(overviewModel.header.sia.label, /SIA valid to|Vetted/);
  const overviewSrc = stripComments(read('src/components/guard/profile/profileOverview.ts'));
  assert.doesNotMatch(overviewSrc, /SIA valid to|SIA licence valid to|`Valid to /);
});

test('S4-004-04 declared right-to-work wording is self-declared (unverified)', () => {
  assert.deepEqual(rtw.rightToWorkStatusDescription('permanent', null), {
    text: 'Self-declared (unverified) · no expiry date needed',
    tone: 'neutral',
  });
  assert.deepEqual(rtw.rightToWorkStatusDescription('visa', '2027-09-30'), {
    text: 'Self-declared (unverified) · expiry 30/09/2027',
    tone: 'neutral',
  });
  for (const [status, expiry] of [['permanent', null], ['visa', '2027-09-30'], ['expired', '2027-01-01'], ['Psw', null]]) {
    const text = rtw.rightToWorkStatusDescription(status, expiry).text;
    assert.match(text, /Self-declared/);
    assert.doesNotMatch(text, /(?<!un)verified|\bVetted\b/i);
  }
});

test('S4-004-05 Vetted remains reserved for screening status VETTED', () => {
  const screeningPanel = read('src/components/guard/GuardScreeningPanel.tsx');
  assert.match(screeningPanel, /VETTED: "Vetted"/);
  assert.equal(company.screeningIndicator({ guardId: 1, status: 'VETTED', vetted: true }).label, 'Vetted');
  assert.notEqual(company.screeningIndicator({ guardId: 1, status: 'IN_PROGRESS', vetted: false }).label, 'Vetted');
  assert.equal(screening.s4ScreeningPresentation('VETTED').label, 'S4 Screened');
  assert.equal(screening.s4ScreeningPresentation('IN_PROGRESS').label, 'S4 Screening in Progress');
  assert.equal(overview.screeningStatusText('VETTED'), 'Complete');
  assert.equal(overview.screeningStatusText('IN_PROGRESS'), 'In progress');
});

test('S4-004-06 company fallback reading of declarations is labelled unverified; company checks stay verified readings', () => {
  const now = new Date(2026, 10, 16, 12, 0);
  const declared = {
    siaLicenceNumber: '1234567890123456',
    siaExpiryDate: '2028-06-30',
    rightToWorkStatus: 'permanent',
    rightToWorkExpiryDate: null,
  };
  assert.match(company.siaIndicator(declared, now).detail, /Self-declared \(unverified\)/);
  assert.equal(company.rightToWorkIndicator(declared, now).label, 'Declared · indefinite');
  assert.equal(company.rightToWorkIndicator(declared, now).detail, 'Self-declared (unverified)');
  const checked = {
    ...declared,
    companyChecks: {
      sia: { outcome: 'confirmed', expiryDate: '2028-06-30', checkDate: '2026-01-10' },
      rightToWork: { outcome: 'confirmed', rightToWorkExcuse: 'continuous', checkDate: '2026-01-10', workRestrictions: null },
    },
  };
  assert.equal(company.siaIndicator(checked, now).label, '30/06/2028');
  assert.equal(company.rightToWorkIndicator(checked, now).label, 'Continuous');
  const guards = read('src/components/company/CompanyGuardsWorkspace.tsx');
  assert.match(guards, /Declared SIA/);
  assert.match(guards, /Declared SIA expiry/);
  assert.match(guards, /self-declared \(unverified\)/);
  const drawer = read('src/components/company/ComplianceGuardDrawerBody.tsx');
  assert.match(drawer, /Declared number/);
  assert.match(drawer, /Declared status/);
  assert.match(read('src/components/company/CompanyCheckSection.tsx'), /Declared by the Guard, for reference only/);
});

test('S4-004-07 Guard and company UI copy makes no BS 7858 compliance claim', () => {
  const banned = /bs ?7858|fully compliant with bs|bs7858[- ]certified|compliant with bs 7858/i;
  for (const file of sourceFiles()) {
    const src = stripComments(fs.readFileSync(file, 'utf8'));
    assert.doesNotMatch(src, banned, path.relative(ROOT, file));
  }
});

test('S4-004-08 Guard-facing sources do not render Vetted from declared SIA/RTW fields', () => {
  const guardFiles = sourceFiles().filter((file) => /[\\/](guard|navigation)[\\/]/.test(file) || /GuardDashboardScreen/.test(file));
  for (const file of guardFiles) {
    const rel = path.relative(ROOT, file);
    const src = stripComments(fs.readFileSync(file, 'utf8'));
    if (rel.endsWith('GuardScreeningPanel.tsx')) {
      assert.match(src, /VETTED: "Vetted"/, 'screening VETTED may still say Vetted');
      continue;
    }
    if (rel.endsWith('profileCopy.ts')) {
      assert.match(src, /label === 'Vetted'/, 'legacy Vetted strings are remapped, never shown');
      continue;
    }
    assert.doesNotMatch(src, /['"`]Vetted['"`]|Vetted — expires soon/, rel);
  }
});

let failed = 0;
for (const { name, run } of tests) {
  try {
    run();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(error);
  }
}
if (failed) {
  console.error(JSON.stringify({ event: 's4_004_guard_wording_tests_failed', failed, tests: tests.length }));
  process.exit(1);
}
console.log(JSON.stringify({ event: 's4_004_guard_wording_tests_passed', tests: tests.length }));
