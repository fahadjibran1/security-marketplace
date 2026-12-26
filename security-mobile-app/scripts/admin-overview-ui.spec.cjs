// S4-002: Platform Admin operational overview and Guard list visibility.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
let tests = 0;
const test = (name, fn) => { fn(); tests += 1; console.log(`PASS ${name}`); };

const screen = read('src/screens/AdminDashboardScreen.tsx');
const overview = read('src/components/admin/AdminOverviewSection.tsx');
const api = read('src/services/api.ts');

test('AO-API: overview counts come from GET /admin/overview', () => {
  assert.match(api, /export function getAdminOverview/);
  assert.match(api, /\/admin\/overview/);
  assert.match(overview, /getAdminOverview/);
  assert.doesNotMatch(overview, /listGuards|listCompanies|listScreeningQueue/);
});

test('AO-UI: AdminOverviewSection is rendered at the top of the admin dashboard', () => {
  assert.match(screen, /AdminOverviewSection/);
  assert.match(screen, /section === 'overview' \? <AdminOverviewSection/);
  assert.match(overview, /Operational overview/);
  assert.match(overview, /Actions requiring attention/);
  assert.match(overview, /Demonstration records/);
});

test('AO-NO-CLIENT-COUNT: overview no longer downloads full lists to count them', () => {
  assert.doesNotMatch(screen, /results\[index\]\.length/);
  assert.match(screen, /GET \/admin\/overview/);
});

test('AO-GUARDS: Guard list shows verification, approval, registration, SIA and completeness, with filters', () => {
  for (const label of ['All', 'Unverified email', 'Incomplete profile', 'Pending', 'Active', 'Suspended']) {
    assert.match(screen, new RegExp(label));
  }
  assert.match(screen, /listGuards\(guardFilter\)/);
  assert.match(screen, /Email: \$\{emailVerified \? 'Verified' : 'Unverified'\}/);
  assert.match(screen, /Approval:/);
  assert.match(screen, /Registered/);
  assert.match(screen, /SIA:/);
  assert.match(screen, /Profile:/);
  assert.match(api, /export function listGuards\(filter\?: AdminGuardListFilter\)/);
});

test('AO-ISOLATION: company verification, guard lifecycle and email-change files are untouched by this spec surface', () => {
  assert.doesNotMatch(overview, /CompanyVerificationPanel|email_change|confirm-email/);
  assert.match(screen, /CompanyVerificationPanel/);
  assert.match(screen, /isGuardProfileComplete/);
});

console.log(JSON.stringify({ event: 'admin_overview_ui_tests_passed', tests }));
