#!/usr/bin/env node
/**
 * S4-UX-01.1 and UX-01.2 — Adaptive Guard Home: the model, the responsive layout rules, the Guard-only header and the
 * persistent on-duty Emergency bar. Executed against the real code: the pure modules directly, the components and the
 * real App + GuardDashboardScreen on react-native-web through react-test-renderer, with the API replaced.
 *
 *   UX-T1   the model: a mode for every phase, upcoming shifts are accepted work only, and no priority ordering
 *   UX-T2   Book Off: the same label in every on-duty phase, the same handler and confirmation, never in the bar
 *   UX-T4   Emergency: outside the ScrollView, on every tab, opens the existing SOS form; absent when it cannot be raised
 *   UX-T6   the Guard header: one top bar, Log out signs out through App, Notifications unchanged, UAT label kept
 *   UX-T7   non-Guard surfaces keep App's top bar with Log out and the product label
 *   UX-T8   the layout matrix: 360x640, 375x667, 393x852, 430x932 at text scale 1.0, 1.3 and 2.0
 *   UX-T9   every header and bar control has a role, a label and a 44pt target (Emergency 48pt); nothing is clipped
 *   UX-T10  every file under src/components/guard/patrol is byte-identical to the verified build 22 release commit
 *   UX-T21  Stage 4A: both badges grow with the text scale (never a fixed height), sit outside their control's layout,
 *           and so never change the Notifications control, move Log out, or shorten the Offers label
 *   UX-T22  Stage 4B-S1: the record tiles share one row of 48pt tiles (S3A; was 64) when every label's longest word fits,
 *           then reflow to 2 + 1 or one column; no word broken, no text shrunk, every label and handler kept
 *   UX-T23  Stage 4B-S2: the Welfare status and its full-label action share a row only at normal text when everything
 *           fits; otherwise stacked as before. DUE / OVERDUE / MISSED / COMPLETED all keep every line, colour and handler
 *   UX-T24  Stage 4B-S3: Shift Operations groups Welfare, Patrol, records and Book Off (no heading since S3B); the group
 *           is always mounted, so
 *           Book On, Book Off and No Shift never remount the Patrol panel; Emergency stays outside the scroll area
 *   UX-T25  A11Y: Review Offers keeps its 36pt button but answers a 44pt hit area (4pt slop above and below, inside the
 *           strip's padding), with the same label, handler and offer count, at normal and 2x text
 *   UX-T26  Profile save rules: nothing before a record loads, never a blank name or a blanked phone, only changed fields
 *   UX-T27  Profile after a failed load: no editing, no saving, a recoverable error, and Try again restores the form
 *   UX-T28  Profile refuses an empty name or phone without calling the server
 *   UX-T29  Profile valid edits: only the changes are sent, and a background refresh never overwrites unsaved edits
 *   UX-T30  Profile save error: the Guard's edits stay and the next save sends them again
 *   UX-T31  Profile choice chips wrap (no mid-word breaks), stay 44pt, keep labels and handlers; Guard teal for selected
 *           chips and Save buttons; the SIA hint names the real Compliance summary control
 *
 * What this cannot prove: how a phone actually draws it. Rendered screenshots are a separate checkpoint.
 */
const Module = require('node:module');
const originalLoad = Module._load;
const RNW = require('react-native-web');
const React = require('react');

function TestModal({ visible, children }) {
  return visible ? React.createElement('test-modal', null, children) : null;
}
const TestTextInput = (props) => React.createElement('test-text-input', props);
const FakeAppState = { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) };
// Every Alert.alert call, so a test can read a confirmation and press its buttons (Profile Phase 2D).
const ALERTS = [];
const RN_SHIM = { ...RNW, Modal: TestModal, TextInput: TestTextInput, AppState: FakeAppState, Alert: { alert: (...args) => { ALERTS.push(args); } } };
Module._load = function (request, ...rest) {
  if (request === 'react-native') return RN_SHIM;
  return originalLoad.call(this, request, ...rest);
};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const TestRenderer = require('react-test-renderer');
const { loadTs, ROOT } = require('./load-ts.cjs');

const { act } = TestRenderer;
const h = React.createElement;
const noop = () => undefined;
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function settle(rounds = 60) { for (let i = 0; i < rounds; i += 1) await tick(); }
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const codeOf = (rel) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

let passed = 0;
const pending = [];
const test = (name, fn) => pending.push([name, fn]);

const model = loadTs('src/components/guard/home/guardHomeModel.ts');
const layoutRules = loadTs('src/components/guard/home/guardHomeLayout.ts');
const SCREEN = 'src/screens/GuardDashboardScreen.tsx';

// ── module loading with replaced repo modules and device packages (as push-registration-and-accept.spec.cjs) ──
function loadWith(relativePath, { overrides = {}, appVariant } = {}) {
  const cache = new Map();
  const resolveRelative = (fromFile, request) => {
    const b = path.resolve(path.dirname(fromFile), request);
    for (const c of [b, `${b}.ts`, `${b}.tsx`, path.join(b, 'index.ts'), path.join(b, 'index.tsx')]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return null;
  };
  const notifications = {
    getPermissionsAsync: async () => ({ granted: false, canAskAgain: false }),
    requestPermissionsAsync: async () => ({ granted: false }),
    getDevicePushTokenAsync: async () => ({ type: 'android', data: 'device-1' }),
    getExpoPushTokenAsync: async () => ({ type: 'expo', data: 'ExponentPushToken[device-1]' }),
    addPushTokenListener: () => ({ remove: noop }),
    setNotificationHandler: noop,
    setNotificationChannelAsync: async () => undefined,
    setNotificationCategoryAsync: async () => undefined,
    addNotificationResponseReceivedListener: () => ({ remove: noop }),
    addNotificationReceivedListener: () => ({ remove: noop }),
    getLastNotificationResponseAsync: async () => null,
    dismissNotificationAsync: async () => undefined,
    clearLastNotificationResponseAsync: async () => undefined,
    AndroidImportance: { MAX: 5, DEFAULT: 3 },
    AndroidNotificationVisibility: { PUBLIC: 1 },
  };
  const load = (abs) => {
    const key = path.relative(ROOT, abs).replace(/\\/g, '/').replace(/\.tsx?$/, '');
    if (overrides[key]) return overrides[key];
    if (cache.has(abs)) return cache.get(abs).exports;
    const out = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const mod = { exports: {} };
    cache.set(abs, mod);
    const req = (request) => {
      if (request.startsWith('.')) {
        const resolved = resolveRelative(abs, request);
        if (resolved) return load(resolved);
      }
      if (request === 'expo-notifications') return notifications;
      if (request === 'expo-document-picker') return { getDocumentAsync: async () => ({ canceled: true }) };
      if (request === 'expo-location') return { requestForegroundPermissionsAsync: async () => ({ granted: false }), getCurrentPositionAsync: async () => null };
      if (['expo-camera', 'expo-sqlite', 'expo-file-system', 'expo-file-system/legacy', 'expo-image-manipulator', 'expo-crypto'].includes(request)) {
        const Unused = () => null;
        class StubPath { constructor(...parts) { this.uri = 'file:///stub/' + parts.map((p) => (typeof p === 'string' ? p : p.uri.slice(13))).join('/'); this.exists = false; } list() { return []; } }
        return { CameraView: Unused, useCameraPermissions: () => [null, async () => null], openDatabaseAsync: async () => ({ execAsync: async () => undefined, runAsync: async () => undefined, getAllAsync: async () => [] }), Directory: StubPath, File: StubPath, Paths: { document: new StubPath('document'), cache: new StubPath('cache') }, ImageManipulator: {}, SaveFormat: {}, CryptoDigestAlgorithm: {}, FileSystemSessionType: {}, FileSystemUploadType: {}, uploadAsync: async () => ({ status: 0 }), randomUUID: () => 'unused', digest: async () => new ArrayBuffer(0) };
      }
      if (request === 'expo-constants') {
        return { __esModule: true, default: { expoConfig: { version: '1.2.1', extra: { eas: { projectId: 'project-1' }, ...(appVariant ? { appVariant } : {}) } } } };
      }
      if (request === 'react-native-safe-area-context') {
        const Pass = ({ children }) => h(React.Fragment, null, children);
        // A plain view that keeps the style, testID and edges App gives it, so UX-T11 can inspect the safe areas.
        const SafeAreaView = ({ children, edges, style, testID }) => h(RNW.View, { style, testID: testID || 'safe-area', nativeID: (edges || []).join(',') }, children);
        return { SafeAreaProvider: Pass, SafeAreaView, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
      }
      return require(request);
    };
    new Function('module', 'exports', 'require', out)(mod, mod.exports, req);
    return mod.exports;
  };
  return load(path.join(ROOT, relativePath));
}

function fakeApi(overrides = {}) {
  class ApiError extends Error { constructor(status, statusText, body) { super(statusText); this.status = status; this.body = body; } }
  class NetworkError extends Error { constructor(m) { super(m); this.name = 'NetworkError'; } }
  const calls = { logout: 0, unregister: [], safetyAlerts: [] };
  const base = {
    ApiError,
    NetworkError,
    formatApiErrorMessage: (_e, fallback) => fallback,
    registerPushDevice: async () => ({ registered: true }),
    unregisterPushDevice: async (token) => { calls.unregister.push(token); return { unregistered: true }; },
    getMyGuard: async () => ({ fullName: 'Test Guard', phone: '', siaLicenseNumber: '' }),
    listMyShifts: async () => [],
    getMyEmployments: async () => [],
    getMyPayrollAdmin: async () => [],
    createSafetyAlert: async (payload) => { calls.safetyAlerts.push(payload); return { id: 1 }; },
    listMySafetyAlerts: async () => [],
    fetchCurrentUser: async () => null,
    getRefreshToken: () => 'r1',
    logout: async () => { calls.logout += 1; },
    clearLocalSession: noop,
    restoreSession: noop,
    setRefreshPersister: noop,
    setUnauthorizedHandler: noop,
    ...overrides,
  };
  const api = new Proxy(base, {
    get(target, key) {
      if (key in target) return target[key];
      if (typeof key !== 'string' || key === '__esModule' || key === 'then') return undefined;
      if (key.startsWith('list')) return async () => [];
      return async () => { throw new ApiError(404, 'Not Found', { message: 'Not found' }); };
    },
  });
  return { api, calls };
}

const NOW = Date.now();
const liveShift = (id = 41) => ({
  id,
  siteName: 'Harbour Gate',
  start: new Date(NOW - 2 * 3_600_000).toISOString(),
  end: new Date(NOW + 6 * 3_600_000).toISOString(),
  status: 'in_progress',
  companyId: 3,
  checkCallIntervalMinutes: 60,
  instructions: null,
  site: { timezone: 'Europe/London' },
});
const userOf = (role, id = 7) => ({ id, guardId: 100 + id, email: `user${id}@example.invalid`, role, fullName: `User ${id}` });

async function quiet(fn) {
  const original = console.error;
  console.error = (...args) => { if (!/act\(|not wrapped|unmounted component/.test(String(args[0]))) original(...args); };
  try { return await fn(); } finally { console.error = original; }
}

async function mountApp({ role = 'guard', shifts = [], attendance = [], appVariant, notifications, fontScale, apiOverrides = {}, moduleOverrides = {} } = {}) {
  FakeAppState.currentState = 'active';
  const fake = fakeApi({
    fetchCurrentUser: async () => userOf(role),
    listMyShifts: async () => shifts,
    listMyAttendance: async () => attendance,
    ...(notifications ? { listMyNotifications: async () => notifications } : {}),
    ...apiOverrides,
  });
  const overrides = {
    'src/services/api': fake.api,
    'src/services/session': {
      loadStoredSession: async () => ({ user: userOf(role), refreshToken: 'r1' }),
      persistSession: async () => undefined,
      clearStoredSession: async () => undefined,
    },
    'src/services/attendanceTransport': { installAttendanceLocationTransport: () => noop },
    'src/screens/AuthScreen': { AuthScreen: () => h(RNW.Text, null, 'Sign in') },
    'src/screens/CompanyDashboardScreen': { CompanyDashboardScreen: () => null },
    'src/screens/AdminDashboardScreen': { AdminDashboardScreen: () => null },
    'src/screens/ClientPortalScreen': { ClientPortalScreen: () => h(RNW.Text, null, 'Client portal') },
    ...moduleOverrides,
  };
  // react-native-web always reports a text scale of 1; a test that needs another one supplies the layout directly.
  if (fontScale !== undefined) {
    overrides['src/components/guard/home/useGuardHomeLayout'] = {
      useGuardHomeLayout: () => layoutRules.guardHomeLayout({ width: 360, height: 640, fontScale }),
    };
  }
  overrides['src/services/pushNotifications'] = loadWith('src/services/pushNotifications.ts', { overrides });
  const App = loadWith('App.tsx', { overrides, appVariant }).default;
  let renderer;
  await quiet(async () => {
    await act(async () => { renderer = TestRenderer.create(h(App)); });
    await act(async () => { await settle(); });
  });
  const run = async (fn) => quiet(async () => { await act(async () => { await fn(); await settle(); }); });
  return { renderer, calls: fake.calls, run };
}

const isInside = (node, ancestor) => { for (let p = node.parent; p; p = p.parent) if (p === ancestor) return true; return false; };
const outermost = (nodes) => nodes.filter((n) => !nodes.some((o) => o !== n && isInside(n, o)));
const pressables = (root, pred) => outermost(root.findAll((n) => n.props && typeof n.props.onPress === 'function' && pred(n.props)));
const byLabel = (root, label) => pressables(root, (p) => p.accessibilityLabel === label);
const texts = (root) => root.findAll((n) => typeof n.props?.children === 'string').map((n) => n.props.children);
const byTestId = (root, id) => outermost(root.findAll((n) => n.props?.testID === id));
const scrollViews = (root) => root.findAll((n) => n.type === RNW.ScrollView);

// ═══════════════════ UX-T1 the model ═══════════════════

test('UX-T1-A-MODE-FOR-EVERY-PHASE-AND-NO-PRIORITY-ORDERING', () => {
  const all = ['no_shift', 'offer_pending', 'before_shift', 'shift_window_check_in', 'on_shift', 'welfare_due', 'welfare_overdue', 'shift_ending_soon', 'timesheet_pending', 'shift_ended'];
  assert.deepEqual([...model.ON_DUTY_PHASES, ...model.OFF_DUTY_PHASES].sort(), [...all].sort(), 'every phase is classified exactly once');
  for (const phase of all) {
    assert.equal(model.guardHomeMode(phase), ['on_shift', 'welfare_due', 'welfare_overdue', 'shift_ending_soon'].includes(phase) ? 'on_duty' : 'off_duty', phase);
  }
  // The screen's phase union and the model's stay identical.
  const screen = read(SCREEN);
  const union = screen.slice(screen.indexOf('type GuardShiftPhase'), screen.indexOf(';', screen.indexOf('type GuardShiftPhase')));
  for (const phase of all) assert.ok(union.includes(`'${phase}'`), `${phase} is a screen phase`);
  assert.equal((union.match(/'[a-z_]+'/g) || []).length, all.length, 'no phase the model does not know');
  // No ordering is invented between obligations.
  // Phase names are string literals ('welfare_due'); outside them the model must not mention either obligation.
  const src = codeOf('src/components/guard/home/guardHomeModel.ts').replace(/'[^'\n]*'/g, "''");
  assert.doesNotMatch(src, /priorit|patrol|welfare|sort\(\(a, b\) => .*(welfare|patrol)/i, 'the model knows nothing about Welfare or patrol, so it cannot rank them');
  assert.equal(model.showOnDutyBar(null), false);
  assert.equal(model.showOnDutyBar(undefined), false);
  assert.equal(model.showOnDutyBar({ id: 4 }), true);
});

test('UX-T1-UPCOMING-SHIFTS-ARE-ACCEPTED-WORK-ONLY', () => {
  const normalize = (s) => ({ accepted: 'ready', assigned: 'offered' }[(s || '').toLowerCase()] || (s || '').toLowerCase());
  const at = (h0) => new Date(NOW + h0 * 3_600_000).toISOString();
  const shifts = [
    { id: 1, start: at(30), end: at(38), status: 'ready' },
    { id: 2, start: at(5), end: at(13), status: 'accepted' },
    { id: 3, start: at(2), end: at(10), status: 'offered' },
    { id: 4, start: at(3), end: at(11), status: 'assigned' },
    { id: 5, start: at(4), end: at(12), status: 'cancelled' },
    { id: 6, start: at(6), end: at(14), status: 'rejected' },
    { id: 7, start: at(-3), end: at(5), status: 'in_progress' },
    { id: 8, start: at(-10), end: at(-2), status: 'ready' },
    { id: 9, start: at(50), end: at(58), status: 'ready' },
    { id: 10, start: at(70), end: at(78), status: 'ready' },
  ];
  assert.deepEqual(model.upcomingShifts(shifts, NOW, normalize).map((s) => s.id), [2, 1, 9], 'soonest three, offers and ended work excluded');
  assert.deepEqual(model.upcomingShifts(shifts, NOW, normalize, 1).map((s) => s.id), [2]);
  assert.deepEqual(model.upcomingShifts(shifts, NOW, normalize, 0), []);
  assert.deepEqual(model.upcomingShifts([{ id: 1, start: 'x', end: 'not a date', status: 'ready' }], NOW, normalize), [], 'an unreadable end is not upcoming');
});

// ═══════════════════ UX-T8 the layout matrix ═══════════════════

test('UX-T8-LAYOUT-MATRIX-FOUR-VIEWPORTS-THREE-TEXT-SCALES', () => {
  // [width, height, scale, barStacks, tileColumns]. The header is not here: since S4-UX-01.2a it wraps by content
  // (UX-T9), not by a width breakpoint, so there is no headerWraps rule left to tabulate.
  const expected = [
    [360, 640, 1.0, false, 2], [360, 640, 1.3, true, 1], [360, 640, 2.0, true, 1],
    [375, 667, 1.0, false, 2], [375, 667, 1.3, true, 1], [375, 667, 2.0, true, 1],
    [393, 852, 1.0, false, 2], [393, 852, 1.3, true, 2], [393, 852, 2.0, true, 1],
    [430, 932, 1.0, false, 2], [430, 932, 1.3, false, 2], [430, 932, 2.0, true, 1],
  ];
  for (const [width, height, fontScale, barStacks, tiles] of expected) {
    const l = layoutRules.guardHomeLayout({ width, height, fontScale });
    const at = `${width}x${height} @${fontScale}`;
    assert.ok(!('headerWraps' in l), `${at}: no width breakpoint decides the header`);
    assert.equal(l.onDutyBarStacks, barStacks, `${at} bar stacks`);
    assert.equal(l.tileColumns, tiles, `${at} tile columns`);
    assert.equal(l.compact, width < 375 || fontScale >= 1.3, `${at} compact`);
  }
  // A larger text scale never needs more horizontal room than a smaller one.
  for (const width of [360, 375, 393, 430]) {
    const [a, b, c] = [1, 1.3, 2].map((fontScale) => layoutRules.guardHomeLayout({ width, height: 800, fontScale }));
    assert.ok(a.tileColumns >= b.tileColumns && b.tileColumns >= c.tileColumns, `${width}: columns never grow with text`);
    assert.ok(!a.onDutyBarStacks || b.onDutyBarStacks, `${width}: stacking is monotonic`);
  }
  // Garbage from the platform falls back safely rather than producing NaN layouts.
  for (const bad of [{ width: 0, height: 0, fontScale: 0 }, { width: NaN, height: NaN, fontScale: NaN }]) {
    const l = layoutRules.guardHomeLayout(bad);
    assert.equal(l.fontScale, 1);
    assert.ok([1, 2].includes(l.tileColumns));
  }
  // The hook only reads the window: no scaling of the whole UI anywhere in the new components.
  for (const rel of ['src/components/guard/home/useGuardHomeLayout.ts', 'src/components/guard/home/GuardHeader.tsx', 'src/components/guard/home/GuardOnDutyBar.tsx']) {
    assert.doesNotMatch(codeOf(rel), /transform|scale\(|PixelRatio/, `${rel} does not scale the UI`);
  }
  assert.match(codeOf('src/components/guard/home/useGuardHomeLayout.ts'), /useWindowDimensions\(\)/);
});

// ═══════════════════ UX-T9 header and bar controls ═══════════════════

function flat(style) {
  const s = typeof style === 'function' ? style({ pressed: false }) : style;
  return RNW.StyleSheet.flatten(s) || {};
}

test('UX-T9-HEADER-AND-BAR-CONTROLS-ARE-LABELLED-44PT-AND-NEVER-CLIPPED', async () => {
  const { GuardHeader } = loadWith('src/components/guard/home/GuardHeader.tsx');
  const { GuardOnDutyBar, EMERGENCY_MIN_HEIGHT } = loadWith('src/components/guard/home/GuardOnDutyBar.tsx');
  assert.ok(EMERGENCY_MIN_HEIGHT >= 48);
  const { nextHeaderWrapped } = loadWith('src/components/guard/home/GuardHeader.tsx');
  // S4-UX-01.2a content-driven wrapping, with the widths measured on the CP-A emulator: mark 26pt, "Current Shift"
  // 114pt on one line, Notifications + Log out 189pt; the content box is the screen width minus 32pt.
  const fit = (wrapped, lines, rowWidth) => nextHeaderWrapped({ wrapped, lines, textWidth: 114, rowWidth, markWidth: 26, actionsWidth: 189 });
  assert.equal(fit(false, 1, 328), false, 'a title on one line keeps the actions beside it');
  assert.equal(fit(false, 2, 328), true, '360dp: the title would need two lines, so the actions wrap');
  assert.equal(fit(true, 1, 343), true, '375dp: 26+12+114+12+189 = 353 > 343, so they stay on their own row (CP-A shot 2)');
  assert.equal(fit(true, 1, 361), false, '393dp: 353 fits in 361, so they come back beside the title (CP-A shot 3)');
  assert.equal(fit(true, 2, 1000), true, 'a title that needs two lines even alone keeps the actions on their own row');
  assert.equal(fit(true, 1, 0), true, 'nothing moves before the row is measured');
  // UX-02A: with Log out gone the actions are the 48dp bell alone: 26+12+114+12+48 = 212, so the title keeps them beside
  // it on every phone at normal text (the rule itself is unchanged).
  assert.equal(nextHeaderWrapped({ wrapped: true, lines: 1, textWidth: 114, rowWidth: 328, markWidth: 26, actionsWidth: 48 }), false, 'UX-02A: the bell fits beside the title at 360dp');
  for (const title of ['Current Shift', 'A deliberately long screen title that cannot share a row']) {
    let r;
    await act(async () => {
      r = TestRenderer.create(h(GuardHeader, { title, productLabel: 'S4', productIsUat: false, notifications: h(RNW.Text, null, 'N') }));
    });
    // UX-02A: the header draws no control of its own (Log out moved to Profile > Privacy & account; Notifications is
    // passed in). The review-only SOS, when present, is the header's one control and keeps its labelled 48pt target.
    assert.equal(pressables(r.root, () => true).length, 0, 'UX-02A: no Log out in the header');
    assert.ok(!texts(r.root).includes('Log out'), 'UX-02A: no Log out text in the header');
    let withSos;
    await act(async () => {
      withSos = TestRenderer.create(h(GuardHeader, { title, productLabel: 'S4', productIsUat: false, sos: { accessibilityLabel: 'Emergency', onPress: noop }, notifications: h(RNW.Text, null, 'N') }));
    });
    const controls = pressables(withSos.root, () => true);
    assert.equal(controls.length, 1, 'the SOS is the header\'s own control (Notifications is passed in)');
    for (const c of controls) {
      assert.equal(c.props.accessibilityRole, 'button');
      assert.ok(c.props.accessibilityLabel, 'labelled');
      assert.ok(flat(c.props.style).minHeight >= 44, 'at least 44pt');
    }
    await act(async () => withSos.unmount());
    assert.ok(r.root.findAll((n) => n.props?.accessibilityRole === 'header').length >= 1, 'the title is announced as a heading');
    // Before any measurement the actions sit beside the title, in the header's first row.
    const parts = () => {
      const [header] = byTestId(r.root, 'guard-header');
      const [row] = byTestId(header, 'guard-header-row');
      const [identity] = byTestId(header, 'guard-header-title-row');
      const [actions] = byTestId(header, 'guard-header-actions');
      return { header, row, identity, actions };
    };
    let p = parts();
    assert.ok(texts(p.identity).includes(title) && texts(p.actions).includes('N'));
    assert.ok(isInside(p.actions, p.row) && !isInside(p.actions, p.identity), 'actions beside the title');
    // Drive the real handlers with device measurements: the title needs two lines at 360dp, so the actions move to
    // their own row; at 430dp the one-line title fits beside them again, so they come back.
    const titleNode = r.root.findAll((n) => typeof n.props?.onTextLayout === 'function' && n.props.accessibilityRole === 'header')[0];
    const markNode = r.root.findAll((n) => typeof n.props?.onLayout === 'function' && n.props.children === 'S4')[0];
    const layout = (node, width) => node.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } } });
    const textLayout = (widths) => titleNode.props.onTextLayout({ nativeEvent: { lines: widths.map((width) => ({ width, text: '' })) } });
    await act(async () => { layout(p.row, 328); layout(markNode, 26); layout(p.actions, 189); textLayout([90, 60]); });
    p = parts();
    assert.ok(!isInside(p.actions, p.row) && isInside(p.actions, p.header), 'wrapped: the actions are the header\'s second row');
    assert.equal(flat(p.actions.props.style).alignSelf, 'flex-end', 'right-aligned on their own row');
    await act(async () => { layout(parts().row, 398); textLayout([114]); });
    assert.ok(isInside(parts().actions, parts().row), 'room again: the actions return beside the title');
    await act(async () => r.unmount());
  }
  assert.doesNotMatch(codeOf('src/components/guard/home/GuardHeader.tsx'), /headerWraps|NARROW_WIDTH|useWindowDimensions|useGuardHomeLayout/, 'no width breakpoint in the header');
  for (const onDutyBarStacks of [false, true]) {
    let r;
    await act(async () => {
      r = TestRenderer.create(h(GuardOnDutyBar, { siteName: 'A very long site name that has to wrap onto another line at large text', emergencyLabel: 'Emergency', emergencyAccessibilityLabel: 'Emergency', layout: { onDutyBarStacks }, onEmergency: noop }));
    });
    const [emergency] = pressables(r.root, () => true);
    assert.equal(emergency.props.accessibilityRole, 'button');
    assert.equal(emergency.props.accessibilityLabel, 'Emergency');
    assert.match(emergency.props.accessibilityHint, /needs a connection/i, 'Emergency is announced as online-only');
    assert.ok(flat(emergency.props.style).minHeight >= 48, 'Emergency is at least 48pt');
    assert.equal(flat(emergency.props.style).backgroundColor, '#B42332', 'Emergency is danger red');
    // S4-UX-01.2a (CP-A shots 5 and 6): `flex: 1` gave the status a zero basis, so in the stacked column it had no
    // height and "On duty" and the site disappeared. Both containers now size from their content in either layout.
    const [status] = r.root.findAll((n) => n.props && /^On duty at /.test(String(n.props.accessibilityLabel || '')) && n.props.style);
    assert.ok(status, 'the status is announced with the site');
    assert.ok(texts(status).includes('On duty'), `On duty is rendered (stacked: ${onDutyBarStacks})`);
    const statusText = status.findAll((n) => n.props && n.props.style && texts(n).includes('On duty') && n !== status && flat(n.props.style).minWidth === 0)[0];
    for (const [name, node] of [['status', status], ['status text', statusText]]) {
      const s = flat(node.props.style);
      assert.equal(s.flex, undefined, `${name} does not use flex: 1 (a zero basis)`);
      assert.equal(s.flexBasis, 'auto', `${name} is sized from its content`);
    }
  }
  for (const rel of ['src/components/guard/home/GuardHeader.tsx', 'src/components/guard/home/GuardOnDutyBar.tsx']) {
    const src = codeOf(rel);
    assert.doesNotMatch(src, /numberOfLines|ellipsizeMode|adjustsFontSizeToFit|allowFontScaling=\{false\}/, `${rel} never truncates or blocks text scaling`);
    assert.doesNotMatch(src, /\bheight: \d/, `${rel} has no fixed heights that large text would overflow`);
  }
  // The Notifications control the dashboard passes in: UX-02A a 48dp square bell (was a 44pt text button).
  assert.match(read(SCREEN), /inboxButton: \{[^}]*minHeight: 48,\s*minWidth: 48,/);
});

// ═══════════════════ UX-T21 Stage 4A badges ═══════════════════

test('UX-T21-BADGES-SCALE-WITH-TEXT-AND-NEVER-MOVE-THE-HEADER-OR-THE-OFFERS-LABEL', async () => {
  const screen = loadWith(SCREEN, { overrides: { 'src/services/api': fakeApi().api } });
  const { unreadBadge } = loadWith('src/components/guard/guardInbox.ts');
  // Sizes measured against the scaled badge text: 18dp at 1.0x (unchanged), 23dp at 1.3x, 32dp at 2.0x.
  assert.deepEqual([1, 1.3, 2].map(screen.guardBadgeSize), [18, 23, 32]);
  for (const bad of [0, -1, NaN, Infinity]) assert.equal(screen.guardBadgeSize(bad), 18, `${bad} falls back to 1.0x`);
  assert.deepEqual(screen.guardBadgeBox(23), { minWidth: 23, minHeight: 23, borderRadius: 11.5 });
  // UX-02A accessibility correction: the header badge rises exactly the header's 8dp top padding at every text size
  // (it rose 17dp at 2.0x, into the Android status bar) and grows to the right instead, by at most 12dp, inside the
  // header's 16dp side padding. Notifications is the last header control, so nothing sits to its right.
  assert.deepEqual([18, 23, 32].map((s) => screen.guardHeaderBadgeOffset(s)), [{ top: -8, right: -4 }, { top: -8, right: -7 }, { top: -8, right: -12 }]);
  for (const s of [18, 23, 32, 40, 60]) {
    const o = screen.guardHeaderBadgeOffset(s);
    assert.ok(-o.top <= 8, `${s}dp badge: rises no further than the header's top padding`);
    assert.ok(-o.right <= 12, `${s}dp badge: stays inside the header's 16dp side padding`);
  }
  const headerSrcActions = codeOf('src/components/guard/home/GuardHeader.tsx');
  assert.ok(headerSrcActions.indexOf('{notifications}') > headerSrcActions.indexOf('testID="guard-header-sos"'), 'Notifications is the last header control');
  assert.match(headerSrcActions, /paddingHorizontal: spacing\.lg,/, '16dp side padding');
  assert.deepEqual(screen.guardOffersBadgeOffset(32), { bottom: '100%', right: -8 });
  const headerSrc = codeOf('src/components/guard/home/GuardHeader.tsx');
  assert.match(headerSrc, /header: \{[^}]*paddingTop: spacing\.sm,/, 'the header keeps 8dp above the actions');
  assert.match(headerSrc, /actions: \{[^}]*columnGap: spacing\.md, rowGap: spacing\.sm,/, '12dp between the controls, 8dp between wrapped rows');
  // No fixed badge height anywhere: the box can always grow to fit its scaled number.
  const styleBlock = (name) => { const s = codeOf(SCREEN); const i = s.indexOf(`  ${name}: {`); return s.slice(i, s.indexOf('}', i) + 1); };
  assert.doesNotMatch(styleBlock('navBadge'), /\bheight:/);
  assert.match(styleBlock('navBadgeOnHeader'), /position: 'absolute', borderWidth: 1, borderColor: '#FFFFFF'/, 'the Stage 1B outline is kept');
  assert.match(styleBlock('navBadgeOnNav'), /position: 'absolute'/);
  assert.doesNotMatch(codeOf(SCREEN), /allowFontScaling=\{false\}|maxFontSizeMultiplier/, 'badge text is never excluded from or capped in scaling');

  const offered = (n) => Array.from({ length: n }, (_, i) => ({ ...liveShift(900 + i), siteName: `Offer ${i}`, status: 'offered',
    start: new Date(NOW + (30 + i) * 3_600_000).toISOString(), end: new Date(NOW + (38 + i) * 3_600_000).toISOString() }));
  const unread = (n) => Array.from({ length: n }, (_, i) => ({ id: 500 + i, type: 'shift_offered', title: `N${i}`, message: 'm', status: 'unread',
    createdAt: new Date(NOW - i * 60_000).toISOString(), readAt: null }));
  const notificationsControl = (root) => pressables(root, (p) => /^Notifications(, .+ unread)?$/.test(String(p.accessibilityLabel || '')))[0];
  const offersTab = (root) => pressables(root, (p) => p.accessibilityRole === 'tab' && /^Offers/.test(String(p.accessibilityLabel)))[0];

  for (const fontScale of [1, 1.3, 2]) {
    const size = screen.guardBadgeSize(fontScale);
    let baseline = null;
    for (const [count, offers] of [[0, 0], [3, 3], [12, 12], [250, 12]]) {
      const at = `@${fontScale}x, ${count} unread, ${offers} offers`;
      const app = await mountApp({ shifts: [liveShift(), ...offered(offers)], notifications: unread(count), fontScale });
      const root = app.renderer.root;
      const control = notificationsControl(root);
      assert.ok(control, `${at}: the Notifications control`);
      const badges = byTestId(root, 'guard-header-unread-badge');
      const label = unreadBadge(count);
      assert.equal(control.props.accessibilityLabel, label ? `Notifications, ${label} unread` : 'Notifications', `${at}: label unchanged`);
      assert.equal(badges.length, label ? 1 : 0, `${at}: a badge only when something is unread`);
      // The control is styled identically with and without a badge: the badge never changes its width.
      const controlStyle = JSON.stringify(flat(control.props.style));
      if (baseline === null) baseline = controlStyle;
      assert.equal(controlStyle, baseline, `${at}: the Notifications control is unchanged by the badge`);
      if (label) {
        const [badge] = badges;
        assert.ok(isInside(badge, control), `${at}: the badge belongs to the Notifications control`);
        assert.ok(texts(badge).includes(label), `${at}: shows ${label}`);
        const s = flat(badge.props.style);
        assert.equal(s.position, 'absolute', `${at}: outside the control's layout`);
        assert.equal(s.height, undefined, `${at}: no fixed height`);
        assert.equal(s.minHeight, size, `${at}: ${size}dp minimum`);
        assert.equal(s.minWidth, size, `${at}: a circle at one digit, wider as needed`);
        assert.deepEqual({ top: s.top, right: s.right }, screen.guardHeaderBadgeOffset(size), `${at}: on the upper-right corner`);
        assert.equal(s.borderColor, '#FFFFFF');
      }
      const tab = offersTab(root);
      assert.equal(tab.props.accessibilityLabel, offers ? `Offers, ${offers} pending` : 'Offers', `${at}: Offers label unchanged`);
      const [offerBadge] = byTestId(tab, 'guard-offers-badge');
      assert.equal(Boolean(offerBadge), offers > 0, `${at}: an Offers badge only with pending offers`);
      // The label keeps its own one-line, shrink-no-further-than-60% rule and now the row's whole width: the badge is
      // positioned above it, outside the row's layout, so it can never be what shortens or truncates "Offers".
      const offersLabel = tab.findAll((n) => n.props?.children === 'Offers' && n.props.numberOfLines === 1)[0];
      assert.ok(offersLabel && offersLabel.props.adjustsFontSizeToFit === true && offersLabel.props.minimumFontScale === 0.6, `${at}: label rule unchanged`);
      if (offerBadge) {
        const s = flat(offerBadge.props.style);
        assert.equal(s.position, 'absolute', `${at}: the Offers badge is outside the label row's layout`);
        assert.equal(s.bottom, '100%', `${at}: it sits above the label, not beside it`);
        assert.equal(s.minHeight, size, `${at}: Offers badge ${size}dp minimum`);
        assert.equal(s.height, undefined);
        // The count is rendered as a number, exactly as before.
        assert.ok(offerBadge.findAll((n) => n.props?.children === offers).length > 0, `${at}: shows ${offers}`);
      }
      await act(async () => app.renderer.unmount());
    }
  }
});

// ═══════════════════ UX-T2 Book Off ═══════════════════

test('UX-T2-BOOK-OFF-UNCHANGED-IN-EVERY-ON-DUTY-PHASE', () => {
  const screen = codeOf(SCREEN);
  const primary = screen.slice(screen.indexOf('function getGuardPhasePrimaryLabel'), screen.indexOf('function getPrimaryActionGuidance'));
  assert.match(primary, /case 'on_shift':\s*case 'welfare_due':\s*case 'welfare_overdue':\s*case 'shift_ending_soon':\s*return getPrimaryActionLabel\('in_progress'\);/,
    'one label for every on-duty phase: no end-time dependent Book Off');
  const handler = screen.slice(screen.indexOf('function handlePrimaryHomeAction'), screen.indexOf('const historySummaryShift'));
  assert.match(handler, /if \(status === 'in_progress'\) \{[\s\S]*?setPendingBookOff\(\{[\s\S]*?decision: bookOffDecision\(/, 'every Book Off still goes through the confirmation');
  for (const rel of ['src/components/guard/home/GuardOnDutyBar.tsx', 'src/components/guard/home/GuardHeader.tsx', 'src/components/guard/home/guardHomeModel.ts', 'src/components/guard/home/guardHomeLayout.ts']) {
    assert.doesNotMatch(codeOf(rel), /Book Off|handleCheckOut|checkOutShift|setPendingBookOff/, `${rel} has no Book Off path`);
  }
});

// ═══════════════════ UX-T4 Emergency ═══════════════════

test('UX-T4-EMERGENCY-IS-OUTSIDE-THE-SCROLLVIEW-ON-EVERY-TAB-AND-OPENS-THE-EXISTING-FORM', async () => {
  const shift = liveShift();
  const { renderer, run, calls } = await mountApp({ shifts: [shift], attendance: [{ id: 1, type: 'check-in', occurredAt: shift.start, shift: { id: shift.id } }] });
  const root = renderer.root;
  const checkBar = (where) => {
    const bars = byTestId(root, 'guard-on-duty-bar');
    assert.equal(bars.length, 1, `${where}: exactly one on-duty bar`);
    for (const sv of scrollViews(root)) assert.ok(!isInside(bars[0], sv), `${where}: the bar is not inside a ScrollView`);
    assert.equal(pressables(bars[0], (p) => p.accessibilityRole === 'button').length, 1, `${where}: Emergency is in the bar`);
    assert.ok(texts(bars[0]).includes('Harbour Gate'), `${where}: the bar names the live site`);
    return bars[0];
  };
  checkBar('Home');
  for (const tab of ['Offers', 'Jobs', 'History', 'Profile', 'Home']) {
    const [button] = byLabel(root, tab);
    assert.ok(button, `${tab} tab`);
    await run(() => button.props.onPress());
    checkBar(tab);
  }
  const [inbox] = byLabel(root, 'Notifications');
  await run(() => inbox.props.onPress());
  checkBar('Notifications');
  // Exactly one Emergency launcher on screen, and it opens the full-screen two-tap confirmation (S4-EM-01); nothing is
  // sent by opening it, and one press of SEND EMERGENCY sends exactly one Emergency for the live shift.
  const emergencies = pressables(byTestId(root, 'guard-on-duty-bar')[0], (p) => p.accessibilityRole === 'button');
  assert.equal(emergencies.length, 1);
  const allEmergency = pressables(root, (p) => /emergency/i.test(String(p.accessibilityLabel || '')));
  assert.equal(allEmergency.length, 1, 'one Emergency launcher on the whole screen');
  assert.equal(byTestId(root, 'guard-emergency-screen').length, 0, 'the confirmation is closed before the press');
  await run(() => emergencies[0].props.onPress());
  assert.equal(byTestId(root, 'guard-emergency-screen').length, 1, 'the full-screen confirmation opens');
  assert.ok(texts(root).includes('Send an Emergency alert to your company?'));
  assert.ok(texts(root).includes('SEND EMERGENCY'), 'with its own SEND');
  assert.ok(!texts(root).some((t) => /Type SOS/.test(t)), 'nothing to type');
  assert.equal(calls.safetyAlerts.length, 0, 'opening it sends nothing');
  await run(() => byTestId(root, 'guard-emergency-send')[0].props.onPress());
  assert.equal(calls.safetyAlerts.length, 1, 'the second tap sends exactly one Emergency');
  assert.equal(calls.safetyAlerts[0].shiftId, shift.id);
  assert.equal(calls.safetyAlerts[0].type, 'panic');
  assert.equal(byTestId(root, 'guard-emergency-received').length, 1, 'and says S4 received it');
  await run(() => renderer.unmount());
});

test('UX-T4-NO-BAR-WHEN-AN-EMERGENCY-CANNOT-BE-RAISED', async () => {
  for (const [why, shifts, attendance] of [
    ['no shift', [], []],
    ['accepted, not booked on', [{ ...liveShift(), status: 'ready', start: new Date(NOW + 3_600_000).toISOString() }], []],
    ['booked off', [liveShift()], [{ id: 1, type: 'check-in', occurredAt: liveShift().start, shift: { id: 41 } }, { id: 2, type: 'check-out', occurredAt: new Date(NOW).toISOString(), shift: { id: 41 } }]],
  ]) {
    const { renderer, run } = await mountApp({ shifts, attendance });
    assert.equal(byTestId(renderer.root, 'guard-on-duty-bar').length, 0, `${why}: no on-duty bar`);
    assert.equal(pressables(renderer.root, (p) => /emergency/i.test(String(p.accessibilityLabel || ''))).length, 0, `${why}: no Emergency launcher`);
    await run(() => renderer.unmount());
  }
});

test('UX-T4-THE-BAR-IS-MOUNTED-OUTSIDE-EVERY-TAB-CONDITIONAL', () => {
  const screen = codeOf(SCREEN);
  const barAt = screen.indexOf('<GuardOnDutyBar');
  const mainAt = screen.indexOf('<View style={styles.mainArea}>');
  const headerAt = screen.indexOf('<GuardHeader');
  assert.ok(headerAt > 0 && headerAt < barAt && barAt < mainAt, 'header, then the bar, then the tab content');
  const between = screen.slice(screen.indexOf('/>', screen.indexOf('notifications={(() => {')), barAt);
  assert.doesNotMatch(between, /activeTab ===/, 'the bar does not depend on the tab');
  // S4-UX-01.3 (deliberate retarget): eligibility is computed once and shared by both Emergency presentations.
  assert.match(screen, /const emergencyEligible = showOnDutyBar\(currentShiftActionTarget\);/, 'eligibility is the Emergency form\'s own target');
  assert.match(screen.slice(barAt - 200, barAt), /\{emergencyEligible && emergencyPresentation === 'bar' \? \(\s*$/, 'shown exactly when the Emergency form can submit (Variant A)');
  // One Emergency launcher (S4-EM-01: it opens the full-screen confirmation); the other actions keep the existing path.
  assert.equal((screen.match(/setEmergencyOpen\(true\)/g) || []).length, 1);
  assert.equal((screen.match(/setQuickActionModal\('emergency'\)/g) || []).length, 0);
  assert.match(screen, /guardActionBlockedReason\(form\.key, \{ shift: currentShiftActionTarget, value, busy \}\)/);
});

// ═══════════════════ UX-T6 / UX-T7 the header ═══════════════════

test('UX-T6-ONE-GUARD-HEADER-LOG-OUT-SIGNS-OUT-THROUGH-APP', async () => {
  const { renderer, run, calls } = await mountApp({ shifts: [liveShift()] });
  const root = renderer.root;
  const headers = byTestId(root, 'guard-header');
  assert.equal(headers.length, 1, 'one Guard header');
  const logOutsIn = (node) => pressables(node, (p) => p.accessibilityRole === 'button').filter((n) => n.findAll((c) => c.props?.children === 'Log out').length);
  // UX-02A: no Log out on Home at all (App draws no second top bar, the Guard header has none).
  assert.equal(logOutsIn(root).length, 0, 'App does not draw a second top bar for a Guard, and the header has no Log out');
  assert.ok(!texts(root).includes('Guard'), 'App\'s "Guard" surface label is not drawn');
  assert.ok(texts(headers[0]).includes('Current Shift'), 'the Home title is in the header');
  assert.ok(!texts(root).includes('S4 UAT · STAGING'), 'the store app shows no UAT label');
  assert.ok(byLabel(headers[0], 'Notifications').length === 1, 'Notifications is in the header');
  assert.ok(byTestId(headers[0], 'guard-header-bell-icon')[0], 'UX-02A: shown as a bell');
  // The Guard's one Log out is in Profile > Privacy & account, and signs out through App exactly as before.
  await openProfile(root, run, 'privacyAccount');
  const privacy = byTestId(root, 'guard-profile-section-view-privacyAccount')[0];
  const logOuts = logOutsIn(root);
  assert.equal(logOuts.length, 1, 'one Log out');
  assert.ok(isInside(logOuts[0], privacy) && !isInside(logOuts[0], byTestId(root, 'guard-header')[0]), 'the one Log out is in Privacy & account');
  const [logOut] = byLabel(privacy, 'Log out');
  await run(() => logOut.props.onPress());
  assert.equal(calls.logout, 1, 'App\'s handleLogout ran: the session is signed out');
  assert.ok(texts(root).includes('Sign in'), 'back to the sign-in screen');
  await run(() => renderer.unmount());
});

test('UX-T6-THE-UAT-APP-KEEPS-ITS-LABEL-IN-THE-GUARD-HEADER', async () => {
  const { renderer, run } = await mountApp({ appVariant: 'uat' });
  const [header] = byTestId(renderer.root, 'guard-header');
  assert.ok(texts(header).includes('S4 UAT · STAGING'), 'a tester can never mistake the UAT app for the real S4');
  await run(() => renderer.unmount());
  const app = codeOf('App.tsx');
  assert.match(app, /productLabel=\{PRODUCT_LABEL\} productIsUat=\{APP_VARIANT === 'uat'\}/);
});

test('UX-T7-NON-GUARD-SURFACES-KEEP-APPS-TOP-BAR', async () => {
  const { renderer, run } = await mountApp({ role: 'client_admin' });
  const root = renderer.root;
  assert.ok(texts(root).includes('Client'), 'the surface label');
  assert.ok(texts(root).includes('S4'), 'the product label');
  assert.equal(byTestId(root, 'guard-header').length, 0);
  const logOut = pressables(root, (p) => p.accessibilityRole === 'button').find((n) => n.findAll((c) => c.props?.children === 'Log out').length);
  assert.ok(logOut, 'Log out stays in App\'s top bar');
  await run(() => renderer.unmount());
  const app = codeOf('App.tsx');
  assert.match(app, /\{surface !== 'company' && surface !== 'guard' \? <View style=\{styles\.topBar\}>/, 'only Guards lose App\'s top bar');
  assert.match(app, /\{PRODUCT_LABEL\}<\/Text>/);
});

// ═══════════════════ UX-T11 status bar, safe areas and tab labels (S4-UX-01.2a) ═══════════════════

const edgesOf = (n) => (n.props.edges ? n.props.edges.join(',') : n.props.nativeID);

test('UX-T11-GUARD-STATUS-BAR-SITS-ON-NAVY-AND-THE-TAB-BAR-OWNS-THE-BOTTOM-INSET', async () => {
  const { renderer, run } = await mountApp({ shifts: [liveShift()] });
  const root = renderer.root;
  // Top: a navy backdrop exactly the height of the top inset, then the navy Guard header (CP-A: white status-bar
  // content had been drawn over the light page background).
  const [backdrop] = byTestId(root, 'guard-status-bar-backdrop');
  assert.ok(backdrop, 'a status-bar backdrop is drawn for a Guard');
  assert.equal(edgesOf(backdrop), 'top', 'it insets the top edge only');
  assert.equal(flat(backdrop.props.style).backgroundColor, '#14263D', 'navy, matching the Guard header');
  const [outer] = byTestId(root, 'safe-area');
  assert.equal(edgesOf(outer), 'right,left', 'the Guard screen is not inset again at the top or the bottom');
  // Bottom: the tab bar keeps padding itself by insets.bottom, so its labels stay above the gesture indicator.
  const screen = codeOf(SCREEN);
  assert.match(screen, /styles\.bottomNav, homeLayout\.compact && styles\.bottomNavCompact, \{ paddingBottom: Math\.max\(18, insets\.bottom \+ 8\) \}/);
  // Tabs: all five destinations stay, each announced by name, each label on one line that shrinks rather than breaks.
  const tabs = pressables(root, (p) => p.accessibilityRole === 'tab');
  assert.deepEqual(tabs.map((t) => t.props.accessibilityLabel), ['Home', 'Offers', 'Jobs', 'History', 'Profile']);
  for (const tab of tabs) {
    const labels = tab.findAll((n) => n.props && n.props.numberOfLines === 1 && n.props.adjustsFontSizeToFit === true);
    assert.ok(labels.length >= 1, `${tab.props.accessibilityLabel}: one line, shrink to fit, never broken mid-word`);
    assert.ok(labels[0].props.minimumFontScale >= 0.5, 'shrinks only so far');
    assert.notEqual(labels[0].props.allowFontScaling, false, 'still follows the system text size');
  }
  await run(() => renderer.unmount());
});

test('UX-T11-NON-GUARD-SURFACES-KEEP-ALL-FOUR-SAFE-AREA-EDGES', async () => {
  const { renderer, run } = await mountApp({ role: 'client_admin' });
  assert.equal(byTestId(renderer.root, 'guard-status-bar-backdrop').length, 0, 'no Guard backdrop');
  const [outer] = byTestId(renderer.root, 'safe-area');
  assert.equal(edgesOf(outer), 'top,right,bottom,left', 'unchanged for every other surface');
  await run(() => renderer.unmount());
  assert.match(codeOf('App.tsx'), /const GUARD_SAFE_AREA_EDGES: Array<'top' \| 'right' \| 'bottom' \| 'left'> = \['right', 'left'\];/);
});

// ═══════════════════ UX-T12 … UX-T16 the On Duty Home (S4-UX-01.3) ═══════════════════

const opsOf = (welfareStatus, start) => ({
  timezone: 'Europe/London',
  welfare: {
    enabled: true, intervalMinutes: 60, status: welfareStatus,
    currentWindow: { index: 2, start: new Date(NOW - 10 * 60_000).toISOString(), end: new Date(NOW + 20 * 60_000).toISOString() },
    lastWelfareAt: new Date(NOW - 70 * 60_000).toISOString(), nextDueAt: new Date(NOW + 20 * 60_000).toISOString(),
    overdueByMinutes: welfareStatus === 'overdue' ? 12 : null, requiredCount: 2, completedCount: 1, missedCount: 0, consecutiveMissed: 0,
  },
  logBook: { required: true, intervalMinutes: 120, currentWindow: { index: 1, start, end: new Date(NOW + 90 * 60_000).toISOString() }, currentWindowSubmitted: false, lastEntryAt: null },
});
const bookedOn = (shift) => [{ id: 1, type: 'check-in', occurredAt: shift.start, shift: { id: shift.id } }];
const order = (root, ids) => {
  const all = root.findAll((n) => typeof n.props?.testID === 'string' && ids.includes(n.props.testID));
  const seen = [];
  for (const n of all) if (!seen.includes(n.props.testID)) seen.push(n.props.testID);
  return seen;
};

test('UX-T12-ON-DUTY-HOME-IS-SUMMARY-WELFARE-PATROL-RECORDS-BOOK-OFF-ACTIVITY', async () => {
  const shift = { ...liveShift(), operations: opsOf('due', new Date(NOW - 30 * 60_000).toISOString()) };
  const { renderer, run } = await mountApp({ shifts: [shift], attendance: bookedOn(shift) });
  const root = renderer.root;
  const [scroll] = scrollViews(root);
  assert.deepEqual(
    order(scroll, ['guard-shift-summary', 'guard-welfare-summary', 'guard-shift-records', 'guard-book-off', 'guard-recent-activity']),
    ['guard-shift-summary', 'guard-welfare-summary', 'guard-shift-records', 'guard-book-off', 'guard-recent-activity'],
    'the fixed On Duty order; Welfare directly above the Patrol slot',
  );
  const body = texts(scroll);
  for (const gone of ['Current Shift', 'The single most important shift on your device right now.', 'Shift details', 'Live clock', 'Main action', 'Status',
    'Background log only — use Current Shift actions above first when something needs doing.', 'Recorded against this shift.']) {
    assert.ok(!body.includes(gone), `no "${gone}" in the On Duty body`);
  }
  assert.equal(body.filter((t) => t === 'Harbour Gate').length, 0, 'Variant A: the bar names the site, the body does not repeat it');
  assert.equal(texts(byTestId(root, 'guard-on-duty-bar')[0]).filter((t) => t === 'Harbour Gate').length > 0, true);
  // Welfare: the backend's projection, unchanged, with its own launcher.
  const [welfare] = byTestId(root, 'guard-welfare-summary');
  assert.ok(texts(welfare).includes('DUE') && texts(welfare).some((t) => /^Next due /.test(t)), 'status word and next due');
  // S4-UX-01.3b (deliberate retarget): the Log Book line moved out of the Welfare card to sit beside the Log Book tile.
  assert.ok(!texts(welfare).some((t) => /^Log Book · /.test(t)), 'the Welfare card carries only Welfare');
  assert.equal(byLabel(welfare, 'Record Welfare Check').length, 1);
  // Records: Log Book, Site Request and Incident, at least 44pt (48), each its own launcher.
  const [records] = byTestId(root, 'guard-shift-records');
  assert.ok(texts(records).some((t) => /^Log Book · /.test(t)), 'the Log Book line, beside its tile');
  assert.ok(!texts(records).includes('Shift records'), 'no heading repeating what the tiles say');
  const tiles = pressables(records, (p) => p.accessibilityRole === 'button');
  assert.deepEqual(tiles.map((t) => texts(t)[0]), ['Log Book', 'Site Request', 'Incident'], 'Welfare Check is not repeated as a tile');
  for (const tile of tiles) assert.ok(flat(tile.props.style).minHeight >= 44, 'records are at least 44pt');
  await run(() => tiles[0].props.onPress());
  assert.ok(texts(root).includes('Save Log Book Entry'), 'a tile opens its existing form');
  await run(() => renderer.unmount());
});

test('UX-T13-BOOK-OFF-IS-PRESENT-IN-EVERY-ON-DUTY-PHASE-AND-CONFIRMS-FIRST', async () => {
  const start = new Date(NOW - 2 * 3_600_000).toISOString();
  const cases = [
    ['on_shift', { ...liveShift() }],
    ['welfare_due', { ...liveShift(), operations: opsOf('due', start) }],
    ['welfare_overdue', { ...liveShift(), operations: opsOf('overdue', start) }],
    ['shift_ending_soon', { ...liveShift(), end: new Date(NOW + 10 * 60_000).toISOString() }],
  ];
  for (const [phase, shift] of cases) {
    const { renderer, run, calls } = await mountApp({ shifts: [shift], attendance: bookedOn(shift) });
    const root = renderer.root;
    const [bookOff] = byTestId(root, 'guard-book-off');
    assert.ok(bookOff, `${phase}: Book Off is on the On Duty Home`);
    assert.equal(bookOff.props.accessibilityLabel, 'Book Off', `${phase}: the same label`);
    assert.ok(flat(bookOff.props.style).minHeight >= 44, `${phase}: at least 44pt`);
    const [summary] = byTestId(root, 'guard-shift-summary');
    if (phase === 'shift_ending_soon') assert.ok(texts(summary).some((t) => /end/i.test(t) && t !== 'LIVE'), 'ending soon is said once, in the summary');
    if (phase === 'on_shift') assert.ok(!texts(summary).includes('You are on shift.'), 'no line that repeats the on-duty bar');
    await run(() => bookOff.props.onPress());
    assert.ok(texts(root).some((t) => /^Book Off (early|now)\?$/.test(t)), `${phase}: the existing confirmation opens`);
    assert.equal(calls.checkOut || 0, 0, `${phase}: nothing is sent before confirming`);
    await run(() => renderer.unmount());
  }
  // Source: the same handler as the Current Shift card's Main action, never a new one.
  const screen = codeOf(SCREEN);
  const use = screen.slice(screen.indexOf('<GuardBookOff'), screen.indexOf('/>', screen.indexOf('<GuardBookOff')));
  assert.match(use, /onPress=\{handleCurrentShiftPrimaryPress\}/);
  assert.match(use, /label=\{getGuardPhasePrimaryLabel\(guardShiftPhase, currentHomeShift\) as string\}/);
});

test('UX-T14-THE-PATROL-PANEL-HAS-ONE-STABLE-SLOT-FOR-EVERY-HOME-STATE', () => {
  const screen = codeOf(SCREEN);
  const slotAt = screen.indexOf('<View style={styles.homePatrolSlot}>');
  assert.ok(slotAt > 0, 'the slot exists');
  // Unconditional: the slot follows a closed conditional ({… : null}) and is not itself inside one, so its position
  // among the Home children never changes with the phase — Book On, phase changes and Book Off never remount it.
  const before = screen.slice(screen.lastIndexOf('{welfareCard ? (', slotAt), slotAt);
  // (codeOf strips the JSX comment between them to `{}`.)
  assert.match(before, /\) : null\}\s*(\{\}\s*)?$/, 'the Welfare block before it is a closed conditional');
  assert.ok(screen.slice(slotAt, screen.indexOf('</View>', screen.indexOf('</View>', slotAt) + 1)).includes('<GuardPatrolPanel'), 'the panel is in the slot');
  assert.equal((screen.match(/<GuardPatrolPanel\b/g) || []).length, 1, 'mounted once');
  // The panel sits between Welfare and the routine records, so both obligations are adjacent near the top.
  assert.ok(screen.indexOf('<GuardWelfareSummary') < slotAt && slotAt < screen.indexOf('{homeShiftLive ? renderHomeQuickActions() : null}'));
});

test('UX-T15-ON-DUTY-HOME-TEXT-WRAPS-NATURALLY-AT-ANY-TEXT-SCALE', async () => {
  const src = codeOf('src/components/guard/home/GuardOnDutyHome.tsx');
  assert.doesNotMatch(src, /numberOfLines|ellipsizeMode|adjustsFontSizeToFit|allowFontScaling=\{false\}/, 'no truncation, no shrinking, no opting out of the text scale');
  assert.doesNotMatch(src.replace(/liveDot: \{[^}]*\}/, ''), /\b(width|height): \d/, 'no fixed sizes around text (the live dot excepted)');
  assert.doesNotMatch(src, /\bflex: 1\b/, 'nothing sized from a zero basis');
  const { GuardShiftRecords, RECORD_TILE_MIN_WIDTH } = loadWith('src/components/guard/home/GuardOnDutyHome.tsx');
  for (const fontScale of [1, 1.3, 2]) {
    let r;
    await act(async () => {
      r = TestRenderer.create(h(GuardShiftRecords, { items: [{ key: 'logBook', title: 'Log Book', accessibilityLabel: 'Log Book' }], fontScale, onOpen: noop }));
    });
    const [tile] = pressables(r.root, () => true);
    assert.equal(flat(tile.props.style).flexBasis, RECORD_TILE_MIN_WIDTH * fontScale, `@${fontScale}: tiles widen with the text, then wrap`);
    await act(async () => r.unmount());
  }
});

// S4-UX-04B-S1: word widths are the Inter Bold 15 label words as laid out on Android 16 (S4_UX01_CPA, Stage 4A dumps;
// single words derived from the measured labels), at 1.0x, 1.3x and 2.0x. Row widths are the records card's content
// width on each phone (width − 2 × 16 page − 2 × 12 card).
const RECORD_WORDS = {
  1: { Log: 26, Book: 38, Site: 30, Request: 58, Incident: 59, Welfare: 55, Check: 44 },
  1.3: { Log: 35, Book: 51, Site: 40, Request: 78, Incident: 79, Welfare: 74, Check: 59 },
  2: { Log: 47, Book: 70, Site: 54, Request: 104, Incident: 107, Welfare: 100, Check: 80 },
};
const RECORD_ROWS = { 360: 304, 375: 319, 393: 337, 430: 374 };
const RECORD_ITEMS = [
  { key: 'logBook', title: 'Log Book', accessibilityLabel: 'Add Log Book entry' },
  { key: 'siteRequest', title: 'Site Request', accessibilityLabel: 'Raise Site Request' },
  { key: 'incident', title: 'Incident', accessibilityLabel: 'Report Incident' },
];

test('UX-T22-RECORD-TILES-SHARE-ONE-ROW-WHEN-EVERY-WORD-FITS-THEN-REFLOW', async () => {
  const { recordTileColumns, recordLabelWords, GuardShiftRecords, RECORD_TILE_MIN_WIDTH, RECORD_TILE_MIN_HEIGHT, RECORD_TILE_COMPACT_MIN_HEIGHT } =
    loadWith('src/components/guard/home/GuardOnDutyHome.tsx');
  // S4-UX-04B-S3A: one-row tiles are no taller than the others (48, at least 44pt); a label that needs two lines grows its tile.
  assert.equal(RECORD_TILE_COMPACT_MIN_HEIGHT, 48);
  assert.equal(RECORD_TILE_COMPACT_MIN_HEIGHT, RECORD_TILE_MIN_HEIGHT);
  assert.deepEqual(recordLabelWords('Site Request'), ['Site', 'Request']);
  const longest = (scale, titles) => titles.map((t) => Math.max(...recordLabelWords(t).map((w) => RECORD_WORDS[scale][w])));
  const three = ['Log Book', 'Site Request', 'Incident'];
  // The matrix: one row at 1.0x and 1.3x on every phone; at 2.0x, 2 + 1 except on the 430dp phone.
  const expected = { 1: { 360: 3, 375: 3, 393: 3, 430: 3 }, 1.3: { 360: 3, 375: 3, 393: 3, 430: 3 }, 2: { 360: 2, 375: 2, 393: 2, 430: 3 } };
  for (const scale of [1, 1.3, 2]) {
    for (const [phone, rowWidth] of Object.entries(RECORD_ROWS)) {
      assert.equal(recordTileColumns({ rowWidth, longestWords: longest(scale, three) }), expected[scale][phone], `${phone}dp @${scale}x`);
    }
  }
  // Four tiles (no Welfare card: Welfare Check is a tile) go 2 + 2, never 3 + 1.
  assert.equal(recordTileColumns({ rowWidth: 304, longestWords: longest(1, ['Welfare Check', ...three]) }), 2);
  // Nothing fits two abreast: one column. Not measured yet: null (the previous rule applies).
  assert.equal(recordTileColumns({ rowWidth: 304, longestWords: [200, 60, 60] }), 1);
  assert.equal(recordTileColumns({ rowWidth: 0, longestWords: [60, 60, 60] }), null);
  assert.equal(recordTileColumns({ rowWidth: 304, longestWords: [60, 0, 60] }), null);

  // The component, measured as a phone would: the row's width and each hidden word's laid-out width.
  for (const [scale, phone, columns] of [[1, 360, 3], [1.3, 360, 3], [2, 360, 2], [2, 430, 3]]) {
    let r;
    const opened = [];
    await act(async () => {
      r = TestRenderer.create(h(GuardShiftRecords, { items: RECORD_ITEMS, note: 'Log Book · ENTRY DUE · By 19:17', fontScale: scale, onOpen: (k) => opened.push(k) }));
    });
    const tileRow = r.root.find((n) => n.props?.testID === 'guard-shift-records-tiles' && typeof n.props.onLayout === 'function');
    const measure = r.root.find((n) => n.props?.testID === 'guard-shift-records-measure' && n.props.importantForAccessibility);
    // Before measuring: the previous wrapping rule, unchanged.
    let tiles = pressables(r.root, (p) => p.accessibilityRole === 'button');
    assert.equal(flat(tiles[0].props.style).flexBasis, RECORD_TILE_MIN_WIDTH * scale);
    // The measuring words are hidden from touch and from screen readers, and take no space in the card.
    assert.equal(measure.props.pointerEvents, 'none');
    assert.equal(measure.props.importantForAccessibility, 'no-hide-descendants');
    assert.equal(measure.props.accessibilityElementsHidden, true);
    assert.equal(flat(measure.props.style).position, 'absolute');
    await act(async () => {
      tileRow.props.onLayout({ nativeEvent: { layout: { width: RECORD_ROWS[phone] } } });
      for (const word of measure.findAll((n) => typeof n.props?.onLayout === 'function' && typeof n.props.children === 'string')) {
        word.props.onLayout({ nativeEvent: { layout: { width: RECORD_WORDS[scale][word.props.children] } } });
      }
    });
    tiles = pressables(r.root, (p) => p.accessibilityRole === 'button');
    assert.deepEqual(tiles.map((t) => texts(t)[0]), ['Log Book', 'Site Request', 'Incident'], 'complete labels, in order');
    assert.deepEqual(tiles.map((t) => t.props.accessibilityLabel), ['Add Log Book entry', 'Raise Site Request', 'Report Incident']);
    const basis = (RECORD_ROWS[phone] - 8 * (columns - 1)) / columns - 0.5;
    const widestWord = Math.max(...longest(scale, three));
    for (const t of tiles) {
      const s = flat(t.props.style);
      assert.equal(s.flexBasis, basis, `${phone}dp @${scale}x: ${columns} per row`);
      assert.equal(s.minHeight, columns === 3 ? RECORD_TILE_COMPACT_MIN_HEIGHT : RECORD_TILE_MIN_HEIGHT);
      assert.ok(s.minHeight >= 44, 'at least a 44pt target');
      assert.ok(widestWord <= basis - s.paddingHorizontal * 2, 'the longest word fits inside the padding: no word is broken');
    }
    assert.ok(columns * basis + 8 * (columns - 1) <= RECORD_ROWS[phone], 'the row never overflows its card');
    assert.ok(texts(r.root).some((t) => /^Log Book · /.test(t)), 'the Log Book status line is kept');
    for (const t of tiles) await act(async () => t.props.onPress());
    assert.deepEqual(opened, ['logBook', 'siteRequest', 'incident'], 'every tile keeps its handler');
    await act(async () => r.unmount());
  }
  // Text is never shrunk, truncated or opted out of the system text scale.
  assert.doesNotMatch(codeOf('src/components/guard/home/GuardOnDutyHome.tsx'), /maxFontSizeMultiplier|allowFontScaling|adjustsFontSizeToFit|numberOfLines/);
});

// S4-UX-04B-S2: Inter widths at 1.0x as laid out on Android 16 (Stage 4A dumps; single words derived), and the Welfare
// card's content width on each phone (width − 2 × 16 page − 2 × 16 card).
const WELFARE_WIDTHS = {
  'Welfare Check': 111, DUE: 30, OVERDUE: 62, MISSED: 50, COMPLETED: 76, 'Next due 18:07': 101,
  Every: 38, 60: 17, min: 26, 12: 17, over: 30, 1: 8, 2: 9, missed: 48, in: 12, a: 8, row: 27, this: 26, shift: 31, Last: 30, '17:07': 36,
  'Every 60 min': 87, '12 min over': 80, '1 missed this shift': 125, '2 missed in a row': 117, 'Last 17:07': 70,
  'Record Welfare Check': 174,
};
// One-line heights: the section label is 16/16, the status lines 20, the action's label 22.
const welfareHeight = (text) => (text === 'Welfare Check' ? 16 : text === 'Record Welfare Check' ? 22 : 20);
const WELFARE_ROWS = { 360: 296, 375: 311, 393: 329, 430: 366 };
const WELFARE_CARDS = {
  due: { label: 'DUE', tone: 'neutral', nextDue: '18:07', detail: 'Every 60 min', missedSummary: null, actionUrgent: false },
  overdue: { label: 'OVERDUE', tone: 'warning', nextDue: '18:07', detail: '12 min over', missedSummary: '1 missed this shift', actionUrgent: true },
  missed: { label: 'MISSED', tone: 'danger', nextDue: '18:07', detail: 'Every 60 min', missedSummary: '2 missed in a row', actionUrgent: true },
  routine: { label: 'COMPLETED', tone: 'good', nextDue: '18:07', detail: 'Last 17:07', missedSummary: null, actionUrgent: false },
};

test('UX-T23-WELFARE-STATUS-AND-ACTION-SHARE-A-ROW-ONLY-AT-NORMAL-TEXT-WHEN-EVERYTHING-FITS', async () => {
  const base = loadWith('src/components/guard/home/GuardOnDutyHome.tsx');
  const { welfareSideBySide, WELFARE_ACTION_LABEL } = base;
  assert.equal(WELFARE_ACTION_LABEL, 'Record Welfare Check', 'the label stays in full');
  const sz = (text, scale = 1) => ({ width: WELFARE_WIDTHS[text] * scale, height: welfareHeight(text) * scale });
  const ln = (text, scale = 1) => (text ? { ...sz(text, scale), longestWord: Math.max(...text.split(' ').map((w) => WELFARE_WIDTHS[w])) * scale } : null);
  const input = (card, rowWidth, fontScale = 1) => ({
    fontScale, rowWidth, action: sz('Record Welfare Check', fontScale), name: sz('Welfare Check', fontScale), status: sz(card.label, fontScale),
    next: sz(`Next due ${card.nextDue}`, fontScale), detail: ln(card.detail, fontScale), missed: ln(card.missedSummary, fontScale),
  });
  // At 1.0x the full action (174 + 2 × 16) and a column for "WELFARE CHECK" (111) need 333dp: only the 430dp phone has
  // room. There, DUE and COMPLETED are shorter side by side; OVERDUE and MISSED carry two more facts and are not, so they
  // stay stacked.
  const sideStates = ['DUE', 'COMPLETED'];
  for (const [phone, rowWidth] of Object.entries(WELFARE_ROWS)) {
    for (const card of Object.values(WELFARE_CARDS)) {
      assert.equal(welfareSideBySide(input(card, rowWidth)), phone === '430' && sideStates.includes(card.label), `${phone}dp ${card.label}`);
      // Larger text: always stacked, however wide the phone.
      for (const fontScale of [1.3, 2]) assert.equal(welfareSideBySide(input(card, 1000, fontScale)), false, `${card.label} @${fontScale}x`);
    }
  }
  // Not measured yet: stacked.
  const due = WELFARE_CARDS.due;
  assert.equal(welfareSideBySide({ ...input(due, 0) }), false);
  assert.equal(welfareSideBySide({ ...input(due, 366), action: { width: 0, height: 0 } }), false);
  assert.equal(welfareSideBySide({ ...input(due, 366), detail: { width: 87, height: 20, longestWord: 0 } }), false);

  // The component, measured as a phone would, in every state: 430 @1.0 (DUE and COMPLETED side by side), 360 @1.0 and
  // 430 @1.3 (all stacked).
  for (const [phone, fontScale, sideFor] of [[430, 1, sideStates], [360, 1, []], [430, 1.3, []]]) {
    const { GuardWelfareSummary } = loadWith('src/components/guard/home/GuardOnDutyHome.tsx', {
      overrides: { 'src/components/guard/home/useGuardHomeLayout': { useGuardHomeLayout: () => layoutRules.guardHomeLayout({ width: phone, height: 800, fontScale }) } },
    });
    for (const [name, card] of Object.entries(WELFARE_CARDS)) {
      let r;
      let recorded = 0;
      await act(async () => { r = TestRenderer.create(h(GuardWelfareSummary, { card, onRecord: () => { recorded += 1; } })); });
      const measure = r.root.find((n) => n.props?.testID === 'guard-welfare-measure' && n.props.importantForAccessibility);
      assert.equal(measure.props.importantForAccessibility, 'no-hide-descendants');
      assert.equal(measure.props.accessibilityElementsHidden, true);
      assert.equal(measure.props.pointerEvents, 'none');
      assert.equal(flat(measure.props.style).position, 'absolute', 'it takes no space');
      const layoutNode = () => r.root.find((n) => n.props?.testID === 'guard-welfare-layout' && typeof n.props.onLayout === 'function');
      assert.notEqual(flat(layoutNode().props.style).flexDirection, 'row', `${name}: stacked until measured`);
      await act(async () => {
        layoutNode().props.onLayout({ nativeEvent: { layout: { width: WELFARE_ROWS[phone], height: 100 } } });
        for (const t of measure.findAll((n) => typeof n.props?.onLayout === 'function' && typeof n.props.children === 'string')) {
          const text = t.props.children;
          t.props.onLayout({ nativeEvent: { layout: { width: WELFARE_WIDTHS[text] * fontScale, height: welfareHeight(text) * fontScale } } });
        }
      });
      const layout = layoutNode();
      const side = sideFor.includes(card.label);
      assert.equal(flat(layout.props.style).flexDirection === 'row', side, `${phone}dp @${fontScale}x ${name}: ${side ? 'side by side' : 'stacked'}`);
      // Every status, warning and the action, visible (outside the hidden measuring words).
      const shown = texts(layout);
      for (const t of ['Welfare Check', card.label, `Next due ${card.nextDue}`, card.detail, card.missedSummary].filter(Boolean)) assert.ok(shown.includes(t), `${name}: "${t}" shown`);
      const [action] = byLabel(layout, 'Record Welfare Check');
      assert.ok(action, `${name}: one action`);
      assert.equal(texts(action)[0], 'Record Welfare Check', 'the full label');
      const s = flat(action.props.style);
      assert.ok(s.minHeight >= 44, 'at least a 44pt target');
      assert.equal(s.backgroundColor, card.actionUrgent ? '#B42332' : '#087F8C', `${name}: ${card.actionUrgent ? 'red, the priority' : 'teal'}`);
      if (side) assert.equal(s.flexShrink, 0, 'beside the status it is never squeezed');
      const cardStyle = flat(r.root.find((n) => n.props?.testID === 'guard-welfare-summary' && n.props.style).props.style);
      assert.equal(cardStyle.borderColor, card.tone === 'danger' ? '#B42332' : '#D7E0E8', `${name}: the red outline only when MISSED`);
      if (card.missedSummary) {
        const missed = layout.findAll((n) => n.props?.children === card.missedSummary)[0];
        assert.equal(flat(missed.props.style).color, '#B42332', 'the missed count stays red');
      }
      await act(async () => action.props.onPress());
      assert.equal(recorded, 1, 'the same handler');
      await act(async () => r.unmount());
    }
  }
  assert.doesNotMatch(codeOf('src/components/guard/home/GuardOnDutyHome.tsx'), /maxFontSizeMultiplier|allowFontScaling|adjustsFontSizeToFit|numberOfLines/);
});

test('UX-T16-EMERGENCY-VARIANT-B-IS-REVIEW-ONLY-AND-USES-THE-SAME-HANDLER', async () => {
  const { guardEmergencyPresentation, DEFAULT_GUARD_EMERGENCY_PRESENTATION } = loadWith('src/components/guard/home/guardEmergencyPresentation.ts');
  assert.equal(DEFAULT_GUARD_EMERGENCY_PRESENTATION, 'bar', 'Variant A ships');
  assert.equal(guardEmergencyPresentation(undefined, false), 'bar');
  assert.equal(guardEmergencyPresentation('header', false), 'bar', 'a release build ignores the preview flag');
  assert.equal(guardEmergencyPresentation('header', true), 'header', 'only a development bundle can preview Variant B');
  assert.equal(guardEmergencyPresentation('bar', true), 'bar');
  // Render Variant B through the real App.
  const prevDev = global.__DEV__;
  const prevEnv = process.env.EXPO_PUBLIC_S4_SOS_PREVIEW;
  global.__DEV__ = true;
  process.env.EXPO_PUBLIC_S4_SOS_PREVIEW = 'header';
  try {
    const shift = liveShift();
    const { renderer, run, calls } = await mountApp({ shifts: [shift], attendance: bookedOn(shift) });
    const root = renderer.root;
    assert.equal(byTestId(root, 'guard-on-duty-bar').length, 0, 'never both presentations');
    const check = (where) => {
      const [header] = byTestId(root, 'guard-header');
      const [sos] = byTestId(header, 'guard-header-sos');
      assert.ok(sos, `${where}: SOS is in the header`);
      for (const sv of scrollViews(root)) assert.ok(!isInside(sos, sv), `${where}: outside every ScrollView`);
      const s = flat(sos.props.style);
      assert.ok(s.minHeight >= 48 && s.minWidth >= 48, `${where}: at least 48pt`);
      assert.equal(s.backgroundColor, '#B42332', 'danger red');
      assert.match(sos.props.accessibilityLabel, /emergency/i, 'announced as Emergency');
      assert.match(sos.props.accessibilityHint, /needs a connection/i);
      return sos;
    };
    check('Home');
    // Variant B shows no bar, so the summary names the site instead.
    assert.ok(texts(byTestId(root, 'guard-shift-summary')[0]).includes('Harbour Gate'), 'the summary names the site');
    for (const tab of ['Offers', 'Jobs', 'History', 'Profile', 'Home']) {
      await run(() => byLabel(root, tab)[0].props.onPress());
      check(tab);
    }
    const allEmergency = pressables(root, (p) => /emergency/i.test(String(p.accessibilityLabel || '')));
    assert.equal(allEmergency.length, 1, 'one Emergency launcher on the whole screen');
    await run(() => check('Home').props.onPress());
    assert.ok(texts(root).includes('SEND EMERGENCY'), 'the Emergency confirmation (S4-EM-01: two taps, no typed word)');
    assert.equal(calls.safetyAlerts.length, 0, 'opening it sends nothing');
    await run(() => renderer.unmount());
    // Not eligible (before Book On): no SOS either.
    const ready = { ...liveShift(), status: 'accepted', start: new Date(NOW + 3_600_000).toISOString() };
    const off = await mountApp({ shifts: [ready] });
    assert.equal(byTestId(off.renderer.root, 'guard-header-sos').length, 0, 'no SOS when an Emergency cannot be raised');
    await off.run(() => off.renderer.unmount());
  } finally {
    if (prevDev === undefined) delete global.__DEV__; else global.__DEV__ = prevDev;
    if (prevEnv === undefined) delete process.env.EXPO_PUBLIC_S4_SOS_PREVIEW; else process.env.EXPO_PUBLIC_S4_SOS_PREVIEW = prevEnv;
  }
});

// ═══════════════════ UX-T17 … UX-T20 the Off Duty Home (S4-UX-01.4) ═══════════════════

const HOUR = 3_600_000;
const readyShift = (id, startInHours, siteName, extra = {}) => ({
  id,
  siteName,
  start: new Date(NOW + startInHours * HOUR).toISOString(),
  end: new Date(NOW + (startInHours + 8) * HOUR).toISOString(),
  status: 'accepted',
  companyId: 3,
  checkCallIntervalMinutes: 60,
  instructions: null,
  site: { timezone: 'Europe/London' },
  ...extra,
});

test('UX-T17-OFF-DUTY-HOME-SHOWS-THE-NEXT-SHIFT-ITS-BOOK-ON-AND-THREE-UPCOMING', async () => {
  const shifts = [
    readyShift(61, 30, 'Delta Yard'),
    readyShift(60, 3, 'North Gate', { instructions: '  Use the north gate. Radio channel 4.  ' }),
    readyShift(62, 54, 'Echo Quay'),
    readyShift(63, 78, 'Foxtrot Mill'),
    readyShift(64, 102, 'Golf Tower'),
  ];
  const { renderer, run } = await mountApp({ shifts });
  const root = renderer.root;
  const [card] = byTestId(root, 'guard-shift-card');
  assert.ok(card, 'the shift card');
  const cardText = texts(card);
  assert.ok(cardText.includes('Next shift') && cardText.includes('North Gate'), 'the soonest accepted shift, named');
  assert.ok(cardText.some((t) => / – /.test(t)), 'its time range');
  assert.equal(byTestId(root, 'guard-on-duty-bar').length, 0, 'off duty: no on-duty bar');
  assert.equal(byTestId(root, 'guard-welfare-summary').length, 0);
  // The filler and the duplicated headings are gone.
  const body = texts(scrollViews(root)[0]);
  for (const gone of ['What to do now', 'Quick links', 'Shift details', 'Main action', 'Status', 'Upcoming shift — get on site, then Book On.']) {
    assert.ok(!body.includes(gone), `no "${gone}"`);
  }
  assert.ok(!body.some((t) => /Book On is available now/.test(t)), 'no status line repeating the date and time');
  // Instructions: exactly the API's text, behind a 44pt control, only on request.
  assert.equal(byTestId(root, 'guard-shift-instructions').length, 0, 'collapsed at first');
  const [toggle] = byLabel(card, 'Show shift instructions');
  assert.ok(toggle && flat(toggle.props.style).minHeight >= 44, 'a 44pt control');
  await run(() => toggle.props.onPress());
  assert.deepEqual([...new Set(texts(byTestId(root, 'guard-shift-instructions')[0]))], ['Use the north gate. Radio channel 4.'], 'the API text, trimmed, nothing invented');
  assert.equal(byLabel(root, 'Hide shift instructions').length, 1);
  // Upcoming: the next three accepted shifts after the card's, soonest first, never the card's again.
  const [upcoming] = byTestId(root, 'guard-upcoming-shifts');
  const listed = [...new Set(texts(upcoming).filter((t) => / · /.test(t)))];
  assert.deepEqual(listed.map((t) => t.split(' · ').pop()), ['Delta Yard', 'Echo Quay', 'Foxtrot Mill'], 'three, in order, without North Gate');
  // Book On: the existing label and handler, so the early confirmation still asks first.
  const [bookOn] = byLabel(card, 'Book On early');
  assert.ok(bookOn && flat(bookOn.props.style).minHeight >= 44, 'Book On early, at least 44pt');
  assert.ok(texts(card).some((t) => /You can Book On before your scheduled start/.test(t)), 'the early Book On rule');
  await run(() => bookOn.props.onPress());
  assert.ok(texts(root).includes('Book on early?'), 'the existing early Book On confirmation opens');
  await run(() => renderer.unmount());
});

test('UX-T18-NO-INSTRUCTIONS-CONTROL-WITHOUT-INSTRUCTIONS-AND-A-COMPACT-NO-SHIFT-STATE', async () => {
  for (const instructions of [null, '', '   ']) {
    const { renderer, run } = await mountApp({ shifts: [readyShift(70, 3, 'North Gate', { instructions })] });
    assert.equal(byTestId(renderer.root, 'guard-shift-instructions-toggle').length, 0, `no control for ${JSON.stringify(instructions)}`);
    assert.equal(byTestId(renderer.root, 'guard-upcoming-shifts').length, 0, 'no Upcoming card for a single shift');
    await run(() => renderer.unmount());
  }
  const { renderer, run } = await mountApp({ shifts: [] });
  const [none] = byTestId(renderer.root, 'guard-no-shift');
  assert.ok(none, 'between shifts');
  assert.ok(texts(none).includes('No shifts booked'));
  const links = pressables(none, (p) => p.accessibilityRole === 'button');
  assert.deepEqual(links.map((l) => l.props.accessibilityLabel), ['Review shift offers', 'Past shifts & timesheets', 'Browse jobs'], 'the same three destinations');
  for (const link of links) assert.ok(flat(link.props.style).minHeight >= 44, 'at least 44pt');
  assert.ok(!texts(renderer.root).some((t) => /same tabs as before/.test(t)), 'no explanatory filler');
  await run(() => renderer.unmount());
});

test('UX-T19-AN-OFFER-AND-A-FINISHED-SHIFT-KEEP-THEIR-EXISTING-ACTIONS', async () => {
  const offer = readyShift(80, 20, 'Offer Site', { status: 'assigned' });
  const a = await mountApp({ shifts: [offer] });
  const [offerCard] = byTestId(a.renderer.root, 'guard-shift-card');
  assert.ok(texts(offerCard).includes('Shift offer'));
  assert.equal(byLabel(offerCard, 'Review Offer').length, 1, 'Review Offer, as before');
  await a.run(() => a.renderer.unmount());

  const done = { ...readyShift(81, -10, 'Done Site'), status: 'completed' };
  const b = await mountApp({ shifts: [done] });
  const [lastCard] = byTestId(b.renderer.root, 'guard-shift-card');
  assert.ok(texts(lastCard).includes('Last shift'));
  assert.equal(byLabel(lastCard, 'View Summary').length, 1, 'the read-only summary action, as before');
  assert.equal(byTestId(b.renderer.root, 'guard-recent-activity').length, 1, 'its recap, in the compact list');
  await b.run(() => b.renderer.unmount());
});

test('UX-T20-OFF-DUTY-ORDER-KEEPS-THE-PATROL-SLOT-AND-ONE-PRIMARY-HANDLER', () => {
  const screen = codeOf(SCREEN);
  const slotAt = screen.indexOf('<View style={styles.homePatrolSlot}>');
  assert.ok(screen.indexOf('<GuardShiftCard') < slotAt && screen.indexOf('<GuardNoShift') < slotAt, 'the shift card comes before the Patrol slot');
  assert.ok(slotAt < screen.indexOf('<GuardUpcomingShifts'), 'Upcoming comes after it, so the slot never moves');
  const card = screen.slice(screen.indexOf('<GuardShiftCard'), screen.indexOf('/>', screen.indexOf('<GuardShiftCard')));
  assert.match(card, /onPress: handleCurrentShiftPrimaryPress/, 'Book On, Review Offer and View Summary keep their one handler');
  assert.match(card, /disabled: primaryDisabled/, 'disabled only while a request is in flight');
  assert.doesNotMatch(codeOf('src/components/guard/home/GuardOffDutyHome.tsx'), /checkIn|checkOut|bookOnDecision|setPendingBookOff|api\./, 'the components decide nothing');
});

// ═══════════════════ UX-T24 Shift Operations grouping (S4-UX-04B-S3) ═══════════════════

test('UX-T24-SHIFT-OPERATIONS-GROUPS-HOME-WITHOUT-EVER-REMOUNTING-THE-PATROL-PANEL', async () => {
  // Source: one group, always mounted, holding Welfare → the Patrol slot → the records → a rule and Book Off.
  const screen = codeOf(SCREEN);
  const groupAt = screen.indexOf('<View style={styles.homeOperations} testID="guard-shift-operations">');
  assert.ok(groupAt > 0, 'the group exists');
  assert.match(screen.slice(groupAt - 300, groupAt), /\)\}\s*(\{\}\s*)?$/, 'it follows the closed shift-summary conditional and is not itself conditional');
  const seq = ['<GuardWelfareSummary', '<View style={styles.homePatrolSlot}>', '{homeShiftLive ? renderHomeQuickActions() : null}', 'styles.homeOperationsSeparator', '<GuardBookOff'].map((m) => screen.indexOf(m));
  assert.ok(seq.every((at, i) => at > groupAt && (i === 0 || at > seq[i - 1])), 'Welfare, Patrol, records, the rule, then Book Off, all inside the group');
  assert.ok(screen.indexOf('<GuardUpcomingShifts') > seq[4], 'Upcoming and Recent activity stay after the group');
  assert.equal((screen.match(/<GuardBookOff\b/g) || []).length, 1, 'one Book Off');
  assert.equal((screen.match(/<GuardOnDutyBar\b/g) || []).length, 1, 'one Emergency launcher, unchanged');

  // Runtime: a probe in place of the Patrol panel counts mounts through Book On, Book Off and No Shift.
  const probe = { mounts: 0, unmounts: 0, shifts: [] };
  const PatrolProbe = ({ shift }) => {
    React.useEffect(() => { probe.mounts += 1; return () => { probe.unmounts += 1; }; }, []);
    probe.shifts.push(shift ? shift.status : null);
    return h(RNW.Text, { testID: 'patrol-probe' }, 'patrol');
  };
  const moduleOverrides = { 'src/components/guard/patrol/GuardPatrolPanel': { GuardPatrolPanel: PatrolProbe } };
  const ids = ['guard-welfare-summary', 'patrol-probe', 'guard-shift-records', 'guard-shift-operations-separator', 'guard-book-off'];
  const shift = readyShift(90, -0.1, 'Probe Gate', { operations: opsOf('due', new Date(NOW - 6 * 60_000).toISOString()) });
  const shifts = [shift];
  const attendance = [];
  const lifecycle = {
    checkInShift: async ({ shiftId }) => { shift.status = 'in_progress'; attendance.push({ id: 1, type: 'check-in', occurredAt: new Date().toISOString(), shift: { id: shiftId } }); return { id: 1 }; },
    checkOutShift: async ({ shiftId }) => { shift.status = 'completed'; attendance.push({ id: 2, type: 'check-out', occurredAt: new Date().toISOString(), shift: { id: shiftId } }); return { id: 2 }; },
  };
  const confirm = (root) => root.findAll((n) => n.props?.visible === true && typeof n.props.onConfirm === 'function')[0];
  const a = await mountApp({ shifts, attendance, apiOverrides: lifecycle, moduleOverrides });
  const root = a.renderer.root;
  const group = () => byTestId(root, 'guard-shift-operations')[0];
  // Off Duty (before Book On): the group is there, holding only the Patrol slot; no heading.
  assert.ok(group() && byTestId(group(), 'patrol-probe').length === 1, 'off duty: the Patrol slot is in the group');
  assert.ok(!texts(group()).includes('Shift operations'), 'off duty: no heading');
  const [bookOn] = byLabel(byTestId(root, 'guard-shift-card')[0], 'Book On now');
  assert.ok(bookOn, 'the existing Book On');
  await a.run(() => bookOn.props.onPress());
  // On Duty: the existing parts in order, Book Off last and set apart by a rule. S4-UX-04B-S3B: no heading of its own.
  assert.equal(byTestId(root, 'guard-shift-summary').length, 1, 'on duty after Book On');
  assert.ok(!texts(group()).some((t) => /^shift operations$/i.test(t)), 'no Shift operations heading');
  assert.equal(group().findAll((n) => n.props?.accessibilityRole === 'header').length, 0, 'the group adds no header of its own');
  assert.deepEqual(order(group(), ids), ids, 'Welfare, Patrol, records, rule, Book Off');
  assert.equal(isInside(byTestId(root, 'guard-shift-summary')[0], group()), false, 'the compact summary stays above, outside the group');
  const [scroll] = scrollViews(root);
  const [bar] = byTestId(root, 'guard-on-duty-bar');
  assert.ok(bar && !isInside(bar, scroll), 'Emergency stays outside the scroll area');
  assert.ok(byTestId(group(), 'guard-shift-operations-separator')[0].props.accessibilityElementsHidden, 'the rule is hidden from screen readers');
  // S4-UX-04B-S3A: 8dp inside the group (the cards' borders separate them), no frame or padding of its own.
  const groupStyle = flat(group().props.style);
  assert.equal(groupStyle.gap, 8);
  for (const k of ['padding', 'paddingVertical', 'paddingTop', 'borderWidth', 'backgroundColor']) assert.equal(groupStyle[k], undefined, `the group adds no ${k}`);
  assert.equal(byLabel(group(), 'Record Welfare Check').length, 1);
  assert.deepEqual(pressables(byTestId(group(), 'guard-shift-records')[0], (p) => p.accessibilityRole === 'button').map((t) => texts(t)[0]), ['Log Book', 'Site Request', 'Incident']);
  // Book Off through the existing confirmation, then Off Duty with the last shift.
  await a.run(() => byTestId(root, 'guard-book-off')[0].props.onPress());
  const dialog = confirm(root);
  assert.ok(dialog, 'the existing Book Off confirmation');
  await a.run(() => dialog.props.onConfirm());
  assert.equal(byTestId(root, 'guard-shift-summary').length, 0, 'off duty after Book Off');
  assert.ok(texts(byTestId(root, 'guard-shift-card')[0]).includes('Last shift'));
  assert.ok(group() && byTestId(group(), 'patrol-probe').length === 1 && !texts(group()).includes('Shift operations'), 'the group and its Patrol slot remain; no heading');
  assert.deepEqual([probe.mounts, probe.unmounts], [1, 0], 'Book On and Book Off never remounted the Patrol panel');
  assert.deepEqual([...new Set(probe.shifts)], ['ready', 'in_progress', 'completed'], 'it saw every state of the same shift (normalised)');
  await a.run(() => a.renderer.unmount());

  // On Duty → No Shift (the shift leaves the list after Book Off): still the same mount.
  probe.mounts = 0; probe.unmounts = 0;
  const live = { ...liveShift(91), operations: opsOf('due', new Date(NOW - 2 * 3_600_000).toISOString()) };
  const list = [live];
  const b = await mountApp({ shifts: list, attendance: bookedOn(live), apiOverrides: { checkOutShift: async () => { list.length = 0; return { id: 3 }; } }, moduleOverrides });
  await b.run(() => byTestId(b.renderer.root, 'guard-book-off')[0].props.onPress());
  await b.run(() => confirm(b.renderer.root).props.onConfirm());
  assert.equal(byTestId(b.renderer.root, 'guard-no-shift').length, 1, 'No Shift');
  assert.equal(byTestId(byTestId(b.renderer.root, 'guard-shift-operations')[0], 'patrol-probe').length, 1, 'the group and the Patrol slot are still mounted');
  assert.deepEqual([probe.mounts, probe.unmounts], [1, 0], 'On Duty → No Shift never remounted the Patrol panel');
  await b.run(() => b.renderer.unmount());
  assert.equal(probe.unmounts, 1, 'unmounted once, with the app');
});

test('UX-T25-REVIEW-OFFERS-ANSWERS-A-44PT-HIT-AREA-WITHOUT-GROWING', async () => {
  // Source: the button keeps its 36pt look; 4pt of hit slop above and below makes 44pt, inside the strip's 12pt padding.
  const block = (name) => { const s = codeOf(SCREEN); const i = s.indexOf(`  ${name}: {`); return s.slice(i, s.indexOf('}', i) + 1); };
  assert.match(block('homeOffersStripBtn'), /minHeight: 36,/, 'the visible button is unchanged');
  assert.doesNotMatch(block('homeOffersStripBtn'), /\bheight:|padding(Vertical|Top|Bottom)?:/, 'no fixed height and no added padding');
  assert.match(block('homeOffersStripBtnText'), /color: colors\.warning, fontWeight: '700', fontSize: 13/, 'type and colour unchanged');
  const stripPad = Number(block('homeOffersStrip').match(/paddingVertical: (\d+)/)[1]);
  const offered = (n) => Array.from({ length: n }, (_, i) => ({ ...liveShift(900 + i), siteName: `Offer ${i}`, status: 'offered',
    start: new Date(NOW + (30 + i) * 3_600_000).toISOString(), end: new Date(NOW + (38 + i) * 3_600_000).toISOString() }));
  for (const fontScale of [1, 2]) {
    const at = `@${fontScale}x, 360dp`;
    const { renderer, run } = await mountApp({ shifts: [liveShift(), ...offered(3)], fontScale });
    const root = renderer.root;
    const buttons = pressables(root, (p) => p.accessibilityLabel === 'Review shift offers' && p.accessibilityRole === 'button');
    const [review] = buttons.filter((b) => texts(b).includes('Review Offers'));
    assert.ok(review, `${at}: the Review Offers button`);
    assert.equal(buttons.filter((b) => texts(b).includes('Review Offers')).length, 1, `${at}: exactly one`);
    const slop = review.props.hitSlop;
    assert.ok(slop, `${at}: a hit slop`);
    const style = flat(review.props.style);
    assert.equal(style.minHeight, 36, `${at}: 36pt visible minimum`);
    assert.ok(style.minHeight + slop.top + slop.bottom >= 44, `${at}: at least 44pt to touch`);
    assert.ok(slop.top <= stripPad && slop.bottom <= stripPad, `${at}: the extra area stays inside the strip's padding`);
    assert.equal(slop.left, 0, `${at}: nothing added sideways (the message beside it is plain text)`);
    assert.equal(slop.right, 0, `${at}: nothing added sideways`);
    assert.ok(texts(root).includes('3 shift offers waiting for your response'), `${at}: offer count unchanged`);
    // The same handler: it opens Offers.
    await run(() => review.props.onPress());
    const offersTab = pressables(root, (p) => p.accessibilityRole === 'tab' && /^Offers/.test(String(p.accessibilityLabel)))[0];
    assert.equal(offersTab.props.accessibilityState?.selected, true, `${at}: Review Offers opens the Offers tab`);
    await run(() => renderer.unmount());
  }
});

// ═══════════════════ UX-T26..T31 the Guard Profile release patch ═══════════════════

const profileRules = loadTs('src/components/guard/profile/guardProfileSave.ts');

/** A fake server record that, like PATCH /guards/me (Object.assign), keeps every field a request leaves out. */
function profileServer({ failLoads = 0, failSaves = 0, record = { fullName: 'Dana Guard', phone: '07000 000001', locationSharingEnabled: false, siaLicenseNumber: 'SIA-FICTIONAL' } } = {}) {
  const state = { loads: 0, saves: [], record: { ...record } };
  const api = {
    getMyGuard: async () => {
      state.loads += 1;
      if (state.loads <= failLoads) throw new Error('network down (fictional)');
      return { ...state.record };
    },
    updateMyGuard: async (payload) => {
      state.saves.push(payload);
      if (state.saves.length <= failSaves) throw new Error('server unavailable (fictional)');
      Object.assign(state.record, payload);
      return { ...state.record };
    },
  };
  return { state, api };
}
// Profile Phase 2C: the Profile tab opens on its overview; a section opens from its row. `section` null: the overview.
const openSection = async (root, run, section) => {
  const row = byTestId(root, `guard-profile-section-${section}`)[0];
  assert.ok(row, `the Profile overview is showing, with its ${section} row`);
  await run(() => row.props.onPress());
};
const openProfile = async (root, run, section = 'personal') => {
  await run(() => byLabel(root, 'Profile')[0].props.onPress());
  if (section) await openSection(root, run, section);
};
const profileInput = (root, id) => byTestId(root, id)[0];
const profileSave = (root) => byTestId(root, 'guard-profile-save')[0];

test('UX-T26-PROFILE-SAVE-RULES-NEVER-SEND-BLANKS-OR-UNCHANGED-FIELDS', () => {
  const { planGuardProfileSave: plan, guardProfileFieldsFrom: from } = profileRules;
  const loaded = from({ fullName: 'Dana Guard', phone: '07000 000001', locationSharingEnabled: false });
  assert.deepEqual(loaded, { fullName: 'Dana Guard', phone: '07000 000001', locationSharing: false });
  assert.deepEqual(from({ fullName: null, phone: null, locationSharingEnabled: undefined }), { fullName: '', phone: '', locationSharing: false });
  const form = (patch) => ({ ...loaded, ...patch });
  assert.equal(plan(null, form({})).kind, 'unavailable', 'nothing can be saved before a record has loaded');
  assert.equal(plan(null, form({})).message, profileRules.PROFILE_UNAVAILABLE_MESSAGE);
  for (const fullName of ['', '   ']) assert.deepEqual(plan(loaded, form({ fullName })), { kind: 'invalid', message: profileRules.PROFILE_NAME_REQUIRED_MESSAGE }, `name ${JSON.stringify(fullName)}`);
  for (const phone of ['', '  ']) assert.deepEqual(plan(loaded, form({ phone })), { kind: 'invalid', message: profileRules.PROFILE_PHONE_REQUIRED_MESSAGE }, `a stored phone is never blanked (${JSON.stringify(phone)})`);
  assert.deepEqual(plan(loaded, form({})), { kind: 'unchanged', message: profileRules.PROFILE_UNCHANGED_MESSAGE });
  assert.deepEqual(plan(loaded, form({ phone: ' 07000 000002 ' })), { kind: 'save', payload: { phone: '07000 000002' } }, 'only the phone, trimmed');
  assert.deepEqual(plan(loaded, form({ fullName: ' Dana Q Guard ' })), { kind: 'save', payload: { fullName: 'Dana Q Guard' } }, 'only the name, trimmed');
  assert.deepEqual(plan(loaded, form({ locationSharing: true })), { kind: 'save', payload: { locationSharingEnabled: true } }, 'only the switch');
  // A Guard with no stored phone can still save other changes; the empty phone is simply not sent.
  const noPhone = from({ fullName: 'Dana Guard', phone: '', locationSharingEnabled: false });
  assert.deepEqual(plan(noPhone, { ...noPhone, fullName: 'Dana Q Guard' }), { kind: 'save', payload: { fullName: 'Dana Q Guard' } });
  assert.deepEqual(plan(noPhone, { ...noPhone, phone: '07000 000003' }), { kind: 'save', payload: { phone: '07000 000003' } });
});

test('UX-T27-PROFILE-AFTER-A-FAILED-LOAD-CANNOT-BE-EDITED-OR-SAVED-AND-RECOVERS', async () => {
  const server = profileServer({ failLoads: 1 });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: server.api });
  const root = renderer.root;
  await openProfile(root, run);
  const [box] = byTestId(root, 'guard-profile-unavailable');
  assert.ok(box, 'a recoverable error instead of a usable form');
  assert.ok(texts(box).includes(profileRules.PROFILE_UNAVAILABLE_MESSAGE), 'says why nothing can be saved');
  assert.equal(profileInput(root, 'guard-profile-full-name').props.editable, false, 'the name cannot be edited');
  assert.equal(profileInput(root, 'guard-profile-phone').props.editable, false, 'the phone cannot be edited');
  assert.equal(profileInput(root, 'guard-profile-full-name').props.value, '', 'the form is empty, as before');
  const save = profileSave(root);
  assert.equal(save.props.disabled, true, 'Save is disabled');
  assert.equal(save.props.accessibilityState.disabled, true, 'and announced as disabled');
  await run(() => save.props.onPress());
  assert.equal(server.state.saves.length, 0, 'even a forced press sends nothing');
  const [retry] = byLabel(box, 'Try loading your profile again');
  assert.ok(retry && flat(retry.props.style).minHeight >= 44, 'Try again, at least 44pt');
  await run(() => retry.props.onPress());
  assert.equal(byTestId(root, 'guard-profile-unavailable').length, 0, 'the error clears once the record loads');
  assert.equal(profileInput(root, 'guard-profile-full-name').props.value, 'Dana Guard', 'the stored name is shown');
  assert.equal(profileInput(root, 'guard-profile-phone').props.value, '07000 000001', 'the stored phone is shown');
  assert.equal(profileInput(root, 'guard-profile-full-name').props.editable, true);
  assert.equal(profileSave(root).props.disabled, false, 'Save is available again');
  assert.equal(server.state.saves.length, 0, 'nothing was sent along the way');
  await run(() => renderer.unmount());
});

test('UX-T28-PROFILE-REFUSES-AN-EMPTY-NAME-OR-PHONE-WITHOUT-CALLING-THE-SERVER', async () => {
  const server = profileServer();
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: server.api });
  const root = renderer.root;
  await openProfile(root, run);
  await run(() => profileInput(root, 'guard-profile-full-name').props.onChangeText('   '));
  await run(() => profileSave(root).props.onPress());
  assert.equal(server.state.saves.length, 0, 'a blank name is never sent');
  const [message] = byTestId(root, 'guard-profile-form-message');
  assert.equal(message.props.children, profileRules.PROFILE_NAME_REQUIRED_MESSAGE);
  assert.equal(message.props.accessibilityRole, 'alert', 'announced to screen readers');
  await run(() => profileInput(root, 'guard-profile-full-name').props.onChangeText('Dana Guard'));
  assert.equal(byTestId(root, 'guard-profile-form-message').length, 0, 'editing clears the message');
  await run(() => profileInput(root, 'guard-profile-phone').props.onChangeText(''));
  await run(() => profileSave(root).props.onPress());
  assert.equal(server.state.saves.length, 0, 'a stored phone is never blanked');
  assert.equal(byTestId(root, 'guard-profile-form-message')[0].props.children, profileRules.PROFILE_PHONE_REQUIRED_MESSAGE);
  assert.deepEqual(server.state.record, { fullName: 'Dana Guard', phone: '07000 000001', locationSharingEnabled: false, siaLicenseNumber: 'SIA-FICTIONAL' }, 'the stored record is untouched');
  await run(() => renderer.unmount());
});

test('UX-T29-PROFILE-SENDS-ONLY-CHANGES-AND-A-REFRESH-NEVER-OVERWRITES-UNSAVED-EDITS', async () => {
  const server = profileServer();
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: server.api });
  const root = renderer.root;
  await openProfile(root, run);
  await run(() => profileInput(root, 'guard-profile-phone').props.onChangeText('07000 000002'));
  // A background refresh (here the Offers pull-to-refresh) re-reads the record while the edit is unsaved.
  const loadsBefore = server.state.loads;
  await run(() => byLabel(root, 'Offers')[0].props.onPress());
  const workspace = root.findAll((n) => typeof n.props?.onRefresh === 'function' && Array.isArray(n.props.offers))[0];
  assert.ok(workspace, 'the Offers workspace and its refresh');
  await run(() => workspace.props.onRefresh());
  assert.ok(server.state.loads > loadsBefore, 'the record really was re-read');
  await openProfile(root, run);
  assert.equal(profileInput(root, 'guard-profile-phone').props.value, '07000 000002', 'the unsaved edit survives the refresh');
  await run(() => profileSave(root).props.onPress());
  assert.deepEqual(server.state.saves, [{ phone: '07000 000002' }], 'only the changed field is sent');
  assert.equal(server.state.record.fullName, 'Dana Guard', 'the name is kept');
  assert.ok(texts(root).includes('Profile updated'), 'the existing success feedback');
  // Saved: a later refresh shows the server's record again, and an unchanged form sends nothing.
  await run(() => byLabel(root, 'Offers')[0].props.onPress());
  await run(() => root.findAll((n) => typeof n.props?.onRefresh === 'function' && Array.isArray(n.props.offers))[0].props.onRefresh());
  await openProfile(root, run);
  assert.equal(profileInput(root, 'guard-profile-phone').props.value, '07000 000002');
  await run(() => profileSave(root).props.onPress());
  assert.equal(server.state.saves.length, 1, 'no change, no request');
  assert.equal(byTestId(root, 'guard-profile-form-message')[0].props.children, profileRules.PROFILE_UNCHANGED_MESSAGE);
  // The location switch saves on its own, too.
  const sw = root.findAll((n) => n.props?.accessibilityLabel === 'Live location sharing' && typeof n.props.onValueChange === 'function')[0];
  await run(() => sw.props.onValueChange(true));
  await run(() => profileSave(root).props.onPress());
  assert.deepEqual(server.state.saves[1], { locationSharingEnabled: true });
  await run(() => renderer.unmount());
});

test('UX-T30-PROFILE-SAVE-ERROR-KEEPS-THE-EDITS-AND-THE-NEXT-SAVE-SENDS-THEM', async () => {
  const server = profileServer({ failSaves: 1 });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: server.api });
  const root = renderer.root;
  await openProfile(root, run);
  await run(() => profileInput(root, 'guard-profile-full-name').props.onChangeText('Dana Q Guard'));
  await run(() => profileSave(root).props.onPress());
  assert.deepEqual(server.state.saves, [{ fullName: 'Dana Q Guard' }]);
  assert.ok(texts(root).includes('Profile update failed'), 'the existing failure feedback');
  assert.equal(profileInput(root, 'guard-profile-full-name').props.value, 'Dana Q Guard', 'the edit is kept');
  assert.equal(server.state.record.fullName, 'Dana Guard', 'nothing changed on the server');
  assert.equal(profileSave(root).props.disabled, false, 'Save is available to try again');
  await run(() => profileSave(root).props.onPress());
  assert.deepEqual(server.state.saves[1], { fullName: 'Dana Q Guard' }, 'the retry sends the same change');
  assert.equal(server.state.record.fullName, 'Dana Q Guard');
  await run(() => renderer.unmount());
});

test('UX-T31-PROFILE-CHIPS-WRAP-AT-44PT-GUARD-TEAL-AND-AN-HONEST-SIA-UPDATE-ROUTE', async () => {
  const hex = (c) => { const n = c.replace('#', ''); return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255); };
  const lum = (c) => hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const server = profileServer();
  const driving = { guardId: 107, licenceStatus: 'FULL', licenceNumberSet: false, licenceNumberMasked: null, licenceCategories: null, licenceExpiryDate: null,
    willingToDriveToWork: null, ownsVehicle: null, hasVehicleAccess: null, primaryTravelMethod: 'PUBLIC_TRANSPORT', maxTravelDistanceMiles: 30 };
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: { ...server.api, getMyDrivingTransport: async () => driving, getMyEmergencyContact: async () => null } });
  const root = renderer.root;
  // A chip's label exactly as its Text renders it ("{d}mi" is two children).
  const chipLabel = (chip) => { const t = chip.findAll((n) => n.type === RNW.Text)[0]; return [].concat(t.props.children).join(''); };
  const radios = (group) => pressables(group, (p) => p.accessibilityRole === 'radio');
  const groupOf = (label) => outermost(root.findAll((n) => n.props?.accessibilityRole === 'radiogroup' && n.props.style)).find((g) => radios(g).some((c) => chipLabel(c) === label));
  // Driving and travel live in Availability & travel; the emergency contact in Personal details (Profile Phase 2C).
  const expected = [
    ['availability', 'Full', ['None', 'Provisional', 'Full', 'Other/Foreign'], 'Full'],
    ['availability', 'Public transport', ['Car', 'Motorcycle', 'Public transport', 'Bicycle', 'Walk', 'Other'], 'Public transport'],
    ['availability', '30mi', ['10mi', '20mi', '30mi', '50mi', '75mi', '100mi'], '30mi'],
    ['personal', 'Spouse/Partner', ['Spouse/Partner', 'Parent', 'Sibling', 'Child', 'Relative', 'Friend', 'Other'], null],
  ];
  let open = null;
  for (const [section, probe, labels, selected] of expected) {
    if (open !== section) {
      await openProfile(root, run, section);
      open = section;
      if (section === 'personal') {
        const add = root.findAll((n) => typeof n.props?.onPress === 'function' && texts(n).includes('Add emergency contact'))[0];
        assert.ok(add, 'Add emergency contact');
        await run(() => add.props.onPress());
      }
    }
    const group = groupOf(probe);
    assert.ok(group, `${probe}: a choice group`);
    const row = flat(group.props.style);
    assert.equal(row.flexWrap, 'wrap', `${probe}: the row wraps`);
    const chips = radios(group);
    assert.deepEqual(chips.map(chipLabel), labels, `${probe}: the same labels, in order`);
    for (const chip of chips) {
      const s = flat(chip.props.style);
      const label = chipLabel(chip);
      assert.ok(s.minHeight >= 44 && s.minWidth >= 44, `${label}: at least 44pt`);
      assert.equal(s.flex, undefined, `${label}: no flex:1 squeezing every chip into one row`);
      assert.equal(s.flexShrink, 0, `${label}: never squeezed below its label`);
      assert.equal(s.maxWidth, '100%', `${label}: a label wider than the row wraps between words inside its own chip`);
      assert.ok(!chip.findAll((n) => n.props?.numberOfLines !== undefined).length, `${label}: never truncated`);
      const isSelected = label === selected;
      assert.equal(chip.props.accessibilityState.checked, isSelected, `${label}: selection announced`);
      const textColour = flat(chip.findAll((n) => n.type === RNW.Text)[0].props.style).color;
      if (isSelected) {
        assert.equal(s.backgroundColor, '#087F8C', `${label}: Guard teal when selected`);
        assert.equal(textColour, '#FFFFFF');
        assert.ok(contrast('#FFFFFF', s.backgroundColor) >= 4.5, `${label}: selected text at least 4.5:1`);
      } else {
        assert.ok(contrast(textColour, s.backgroundColor) >= 4.5, `${label}: unselected text at least 4.5:1`);
      }
    }
  }
  // The relationship handler is unchanged: tapping a chip selects it.
  const parent = radios(groupOf('Spouse/Partner')).find((c) => chipLabel(c) === 'Parent');
  await run(() => parent.props.onPress());
  const nowParent = radios(groupOf('Spouse/Partner')).find((c) => chipLabel(c) === 'Parent');
  assert.equal(nowParent.props.accessibilityState.checked, true, 'Parent is selected');
  assert.equal(flat(nowParent.props.style).backgroundColor, '#087F8C');
  // Emergency contact Save: Guard teal, white text.
  const ecSave = root.findAll((n) => typeof n.props?.onPress === 'function' && texts(n).includes('Save') && flat(n.props.style).backgroundColor === '#087F8C');
  assert.ok(ecSave.length >= 1, 'the emergency contact Save is Guard teal');
  for (const b of ecSave) assert.equal(flat(b.findAll((n) => n.props?.children === 'Save')[0].props.style).color, '#FFFFFF');
  // Source: every Profile Save on teal now has white text, and the old low-contrast teal is gone from the screen.
  const src = codeOf(SCREEN);
  assert.doesNotMatch(src, /colors\.accentTeal/, 'no #16A6A1 fills left on the Guard screen');
  // UX-02 Package B: every Profile Save (emergency contact, bank details, NINO, UTR, licence number, Save profile) is the
  // one shared ProfilePrimaryButton: Guard teal fill, white text, full width, at least 48dp, no shadow.
  assert.equal(src.split('styles.guardProfilePrimarySave,').length - 1, 0, 'no Save keeps the old one-off teal style');
  for (const [label, n] of [['Save emergency contact', 1], ['Save bank details', 1], ['Save National Insurance number', 1], ['Save Unique Taxpayer Reference', 1], ['Save driving licence number', 1], ['Save profile', 1]]) {
    assert.equal(src.split(`spokenLabel="${label}"`).length - 1, n, `${label} is a ProfilePrimaryButton`);
  }
  const cardSrc = read('src/components/guard/profile/ProfileCard.tsx');
  const primaryStyle = cardSrc.split('  primary: {')[1].split('},')[0];
  assert.match(primaryStyle, /backgroundColor: t\.colors\.accent,/);
  assert.match(primaryStyle, /minHeight: PROFILE_BUTTON_MIN_HEIGHT,/);
  assert.match(primaryStyle, /alignSelf: 'stretch',/);
  assert.doesNotMatch(primaryStyle, /shadow|elevation/);
  assert.match(cardSrc, /export const PROFILE_BUTTON_MIN_HEIGHT = 48;/);
  assert.match(cardSrc, /primaryText: \{ \.\.\.t\.type\.button, color: t\.colors\.onAccent,/, 'white text');
  const tokens = loadTs('src/components/guard/profile/profileTheme.ts').profileTokens;
  assert.equal(tokens.colors.accent, '#087F8C');
  assert.equal(tokens.colors.onAccent, '#FFFFFF');
  assert.ok(contrast('#FFFFFF', '#087F8C') >= 4.5);
  // SIA: no "Compliance tab" wording, and no plain "Manage compliance" on the Profile. SIA & compliance names the only
  // update route there is — the optional S4 screening file — for what it is (Profile Phase 2C).
  assert.doesNotMatch(read(SCREEN), /Compliance tab/);
  await openProfile(root, run, 'compliance');
  assert.ok(!texts(root).includes('Manage compliance'), 'no unlabelled compliance action');
  const [route] = byTestId(root, 'guard-compliance-update-in-screening');
  assert.ok(route, 'the update route');
  assert.equal(route.props.accessibilityLabel, 'Update your SIA licence or right to work in your optional S4 screening file');
  assert.ok(texts(route).includes('Update in S4 screening file'));
  await run(() => renderer.unmount());
});

// Profile Phase 2A: rendered, not just read. Fictional data only.
test('UX-T32-PROFILE-2A-ACCURATE-PRIVACY-OPTIONAL-SCREENING-LABELLED-CONTROLS-AND-AN-UNCHANGED-REVEAL', async () => {
  const profileCopy = loadTs('src/components/guard/profile/profileCopy.ts');
  const server = profileServer();
  const reveals = [];
  const apiOverrides = {
    ...server.api,
    getMyPersonnelIdentity: async () => ({ guardId: 107, ninoSet: true, ninoMasked: 'QQ •• •• •• C', utrSet: false, utrMasked: null }),
    revealMyPersonnelField: async (field) => { reveals.push(field); return { field, revealedValue: 'QQ 12 34 56 C' }; },
    getMyDrivingTransport: async () => ({ guardId: 107, licenceStatus: 'FULL', licenceNumberSet: true, licenceNumberMasked: '••••••••••ABC', licenceCategories: null, licenceExpiryDate: null,
      willingToDriveToWork: true, ownsVehicle: false, hasVehicleAccess: null, primaryTravelMethod: 'CAR', maxTravelDistanceMiles: 20 }),
    getMyEmergencyContact: async () => ({ guardId: 107, contactName: 'Fictional Contact', relationship: 'SPOUSE_PARTNER', customRelationship: null, primaryPhone: '07000 000009', alternatePhone: null, updatedAt: '2030-01-01' }),
    getMyBankDetails: async () => ({ guardId: 107, bankSet: true, accountHolderNameMasked: 'F•••••', sortCodeMasked: '••-••-00', accountNumberMasked: '••••0000', updatedAt: '2030-01-01' }),
    getMyEmployments: async () => [{ companyGuardId: 1, companyId: 3, companyName: 'Fictional Guarding Ltd', guardId: 107, engagementType: 'SELF_EMPLOYED_CONTRACTOR', jobRole: 'CCTV_OPERATOR', customRole: null,
      workingArrangement: 'ZERO_HOURS', startDate: '2030-01-01', endDate: null, payBasis: 'HOURLY', noticePeriodDays: null, updatedAt: '2030-01-01' }],
    getMyPayrollAdmin: async () => [{ companyGuardId: 1, guardId: 107, companyId: 3, companyName: 'Fictional Guarding Ltd', payFrequency: 'FOUR_WEEKLY', payrollStatus: 'ON_HOLD', payrollStartDate: null, payrollEndDate: null, updatedAt: '2030-01-01' }],
    getMyScreening: async () => ({ id: 9, status: 'IN_PROGRESS', progress: 40, requirements: { remediation: [] }, evidence: [] }),
  };
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides });
  const root = renderer.root;
  // Profile Phase 2C: the Profile is an overview and seven sections, so every section is visited in turn.
  const shown = [];
  const controls = [];
  for (const section of PROFILE_SECTION_KEYS) {
    await openProfile(root, run, section);
    shown.push(...texts(root));
    for (const control of [...root.findAll((n) => n.type === 'test-text-input'), ...root.findAll((n) => n.type === RNW.Switch)]) {
      controls.push({ section, label: control.props.accessibilityLabel, id: control.props.testID || control.props.placeholder || String(control.props.value) });
    }
  }

  // Privacy: each note is the table's sentence, and the old inaccurate ones are gone.
  for (const topic of ['taxIdentifiers', 'drivingLicence', 'emergencyContact', 'bankDetails']) {
    assert.ok(shown.includes(profileCopy.PRIVACY_COPY[topic].note), `${topic}: the accurate note is shown`);
  }
  const joined = shown.join('\n');
  for (const old of ['Only you can view or update them from this app', 'Employers see sort code and account number only', 'only visible to you']) {
    assert.ok(!joined.includes(old), `gone: ${old}`);
  }

  // Screening: optional, separate from company checks, and never "Work eligibility" from screening.
  assert.ok(shown.includes(profileCopy.SCREENING_COPY.optionalStatement), 'screening is optional');
  assert.ok(shown.includes(profileCopy.SCREENING_COPY.separateFromCompanyChecks), 'separate from company checks');
  assert.ok(shown.includes(profileCopy.SCREENING_COPY.deploymentLine));
  assert.ok(!/Work eligibility:|Not yet eligible|become eligible/.test(joined), 'no screening-derived eligibility');
  assert.ok(shown.includes(profileCopy.COMPLIANCE_COPY.deploymentNote), 'the compliance panel says its status is not from screening');
  assert.ok(shown.includes('Compliance checks') && !shown.includes('Vetting'), 'company checks are not called Vetting');

  // Readable enum labels on the read-only records.
  for (const label of ['CCTV operator', 'Self-employed contractor', 'Zero hours', 'Hourly', 'Every four weeks', 'On hold', 'Spouse or partner']) {
    assert.ok(shown.includes(label), `shows "${label}"`);
  }
  assert.ok(!/SELF EMPLOYED|ZERO HOURS|CCTV OPERATOR|ON HOLD/.test(joined), 'no raw enum text');

  // Every rendered input and switch, in every section, has an accessible name.
  assert.ok(controls.filter((c) => c.section === 'personal').length >= 3, 'name, phone and the location switch');
  assert.ok(controls.filter((c) => c.section === 'availability').length >= 3, 'the travel switches and availability fields');
  for (const control of controls) {
    assert.ok(typeof control.label === 'string' && control.label.trim(), `labelled (${control.section}): ${control.id}`);
  }
  // Edit mode inputs are labelled too.
  await openProfile(root, run, 'employmentPay');
  await run(() => byLabel(root, 'Edit National Insurance number')[0].props.onPress());
  assert.ok(root.findAll((n) => n.type === 'test-text-input' && n.props.accessibilityLabel === 'National Insurance number').length === 1, 'NINO input labelled');
  await run(() => byLabel(root, 'Cancel editing National Insurance number')[0].props.onPress());
  await openProfile(root, run, 'personal');
  await run(() => byLabel(root, 'Edit emergency contact')[0].props.onPress());
  for (const label of ['Emergency contact name', 'Emergency contact primary phone number', 'Emergency contact alternative phone number (optional)']) {
    assert.equal(root.findAll((n) => n.type === 'test-text-input' && n.props.accessibilityLabel === label).length, 1, label);
  }
  await run(() => byLabel(root, 'Cancel editing emergency contact')[0].props.onPress());

  // Reveal behaviour is unchanged: Show calls the same reveal, shows the value, Hide masks it again.
  await openProfile(root, run, 'employmentPay');
  const masked = root.findAll((n) => n.props?.accessibilityLabel === 'National Insurance number, hidden' && typeof n.props.children !== 'undefined');
  assert.ok(masked.length >= 1, 'the masked NINO announces itself as hidden');
  await run(() => byLabel(root, 'Show National Insurance number')[0].props.onPress());
  assert.deepEqual(reveals, ['nino'], 'one reveal request for the NINO');
  assert.ok(texts(root).includes('QQ 12 34 56 C'), 'the revealed value is shown');
  const countdown = root.findAll((n) => n.type === RNW.Text && Array.isArray(n.props.children) && /^Hiding automatically in \d+s$/.test(n.props.children.join('')));
  assert.ok(countdown.length >= 1, 'with its countdown');
  assert.equal(countdown[0].props.children.join(''), 'Hiding automatically in 10s', 'the same 10-second reveal');
  await run(() => byLabel(root, 'Hide National Insurance number')[0].props.onPress());
  assert.ok(!texts(root).includes('QQ 12 34 56 C'), 'Hide masks it again');
  assert.ok(byLabel(root, 'Show National Insurance number').length === 1, 'and Show is back');
  await run(() => renderer.unmount());
});

// ═══════════════════ UX-T33..T38 Profile Phase 2C: the overview and its seven sections ═══════════════════

const PROFILE_SECTION_KEYS = ['personal', 'companies', 'compliance', 'availability', 'employmentPay', 'screening', 'privacyAccount'];
const PROFILE_SECTION_TITLES = ['Personal details', 'Companies & invitations', 'SIA & compliance', 'Availability & travel', 'Employment & pay', 'Optional S4 screening', 'Privacy & account'];
const profileTab = (root) => pressables(root, (p) => p.accessibilityRole === 'tab' && p.accessibilityLabel === 'Profile')[0];
/** A server with an expired SIA licence, a compliance blocker, no company and no emergency contact (fictional). */
function overviewServer(patch = {}) {
  const server = profileServer();
  return {
    server,
    api: {
      ...server.api,
      getMyGuardComplianceStatus: async () => ({ guardId: 107, fullName: 'Dana Guard', assignable: false, blockingReasons: ['SIA licence expired'], expiringReasons: [], missingDocuments: [], documents: [], complianceStatus: 'blocked', siaExpiryDate: '2020-01-01' }),
      getMyScreening: async () => ({ status: 'NOT_STARTED', progress: 0 }),
      listMyCompanies: async () => [],
      getMyEmergencyContact: async () => null,
      ...patch,
    },
  };
}

test('UX-T33-PROFILE-OVERVIEW-HEADER-AVATAR-FACTS-ATTENTION-AND-SEVEN-SECTIONS', async () => {
  const { api } = overviewServer();
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  await openProfile(root, run, null);
  const [overview] = byTestId(root, 'guard-profile-overview');
  assert.ok(overview, 'the Profile tab opens on its overview');
  assert.equal(profileTab(root).props.accessibilityState.selected, true, 'Profile is selected');
  // Header: name, phone, avatar initials, and only facts the backend reports.
  assert.equal(byTestId(root, 'guard-profile-name')[0].props.children, 'Dana Guard');
  assert.equal(byTestId(root, 'guard-profile-phone-summary')[0].props.children, '07000 000001');
  const [avatar] = byTestId(root, 'guard-profile-avatar');
  assert.equal(byTestId(avatar, 'guard-profile-avatar-initials')[0].props.children, 'DG', 'initials placeholder');
  assert.equal(byTestId(root, 'guard-profile-avatar-image').length, 0, 'no photo: capture and upload are not built');
  assert.equal(avatar.props.accessibilityElementsHidden, true, 'decorative: the name is read out instead');
  assert.equal(avatar.props.importantForAccessibility, 'no-hide-descendants');
  assert.equal(flat(avatar.props.style).borderRadius, flat(avatar.props.style).width / 2, 'circular');
  // Phase 2D: two equal fact cells, a caption and a short value; the full sentence is what a screen reader hears.
  const cell = (id) => root.findAll((n) => n.props?.testID === id && typeof n.props.accessibilityLabel === 'string')[0];
  const siaCell = cell('guard-profile-sia-status');
  const deploymentCell = cell('guard-profile-deployment-status');
  assert.deepEqual([...new Set(texts(siaCell))], ['Declared SIA licence', 'Declared · expired 01/01/2020']);
  assert.equal(siaCell.props.accessibilityLabel, 'Self-declared SIA (unverified) · expired 01/01/2020');
  assert.deepEqual([...new Set(texts(deploymentCell))], ['Deployment', 'Not eligible'], 'from `assignable` only');
  assert.equal(deploymentCell.props.accessibilityLabel, 'Not eligible for deployment');
  // Needs attention: facts, most serious first, at most three; each one opens its section.
  const attention = pressables(byTestId(root, 'guard-profile-attention')[0], () => true);
  assert.deepEqual(attention.map((a) => a.props.testID), ['guard-profile-attention-sia-expired', 'guard-profile-attention-deployment-blocked', 'guard-profile-attention-no-company']);
  for (const item of attention) assert.ok(flat(item.props.style({ pressed: false })).minHeight >= 44, `${item.props.testID}: 44pt`);
  // Seven sections in order, each a labelled button with its requirement in plain words; Companies is not just "Optional".
  const rows = PROFILE_SECTION_KEYS.map((key) => byTestId(root, `guard-profile-section-${key}`)[0]);
  assert.ok(rows.every(Boolean), 'all seven sections');
  assert.deepEqual(rows.map((r) => texts(r)[0]), PROFILE_SECTION_TITLES);
  for (const row of rows) {
    assert.equal(row.props.accessibilityRole, 'button');
    assert.match(row.props.accessibilityLabel, /^.+, .+\. .+$/, 'title, requirement and summary are announced');
    assert.ok(flat(row.props.style({ pressed: false })).minHeight >= 44);
  }
  assert.ok(texts(rows[1]).includes('By invitation') && !texts(rows[1]).includes('Optional'), 'Companies & invitations: By invitation');
  // UX-02A: the screening title already says Optional, so its row shows no separate requirement text (still announced).
  assert.ok(texts(rows[5])[0].startsWith('Optional') && rows[5].props.accessibilityLabel.includes(', Optional. '), 'S4 screening: Optional');
  assert.equal(byTestId(rows[5], 'guard-profile-requirement-optional').length, 0, 'UX-02A: no repeated Optional on the screening row');
  // UX-02A: requirement levels are plain secondary text, never a pill: no surface, one neutral colour.
  const requirementTexts = root.findAll((n) => /^guard-profile-requirement-/.test(n.props?.testID ?? '') && n.props.style);
  assert.equal(requirementTexts.length, 6, 'six requirement texts (every row but screening)');
  assert.ok(requirementTexts.every((n) => n.type === RNW.Text && flat(n.props.style).backgroundColor === undefined), 'UX-02A: plain text, no grey pill');
  const requirementColours = new Set(requirementTexts.map((n) => flat(n.props.style).color));
  assert.equal(requirementColours.size, 1, 'requirement texts are all one neutral colour');
  assert.ok(!['#B42318', '#A15C07', '#15803D'].includes(String([...requirementColours][0]).toUpperCase()), 'not a danger, warning or success colour');
  // No invented completion figure, and no forms on the overview itself.
  // UX-02A (decision R1): no percentage at all on the overview, not even the screening file's progress.
  assert.ok(!texts(overview).some((t) => /%/.test(t)), 'no percentage on the overview');
  assert.equal(overview.findAll((n) => n.type === 'test-text-input' || n.type === RNW.Switch).length, 0, 'the overview has no form controls');
  // The attention item opens the right section.
  await run(() => attention[2].props.onPress());
  assert.ok(byTestId(root, 'guard-profile-section-view-companies')[0], 'no-company opens Companies & invitations');
  await run(() => renderer.unmount());
});

test('UX-T34-PROFILE-SECTIONS-OPEN-ONE-AT-A-TIME-RETURN-TO-THE-OVERVIEW-AND-KEEP-PROFILE-SELECTED', async () => {
  const { api } = overviewServer();
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  await openProfile(root, run, null);
  for (const [index, key] of PROFILE_SECTION_KEYS.entries()) {
    await openSection(root, run, key);
    const views = root.findAll((n) => /^guard-profile-section-view-/.test(n.props?.testID ?? ''));
    assert.deepEqual([...new Set(views.map((v) => v.props.testID))], [`guard-profile-section-view-${key}`], `${key}: only this section is open`);
    assert.equal(byTestId(root, 'guard-profile-overview').length, 0, `${key}: the overview is replaced`);
    assert.ok(texts(root).includes(PROFILE_SECTION_TITLES[index]), `${key}: titled`);
    assert.equal(profileTab(root).props.accessibilityState.selected, true, `${key}: Profile stays selected`);
    const [back] = byTestId(root, 'guard-profile-back');
    assert.equal(back.props.accessibilityLabel, 'Back to Profile overview');
    assert.ok(flat(back.props.style({ pressed: false })).minHeight >= 44, 'Back is at least 44pt');
    await run(() => back.props.onPress());
    assert.ok(byTestId(root, 'guard-profile-overview')[0], `${key}: Back returns to the overview`);
  }
  // Tapping Profile in the bar while a section is open returns to the overview; another tab and back does too.
  await openSection(root, run, 'employmentPay');
  await run(() => profileTab(root).props.onPress());
  assert.ok(byTestId(root, 'guard-profile-overview')[0], 'the Profile tab returns to the overview');
  await openSection(root, run, 'availability');
  await run(() => byLabel(root, 'Home')[0].props.onPress());
  assert.equal(profileTab(root).props.accessibilityState.selected, false, 'Home is now selected');
  await run(() => profileTab(root).props.onPress());
  assert.ok(byTestId(root, 'guard-profile-overview')[0], 'coming back to Profile shows the overview');
  // Every navigation path goes through the one scroll reset (the ScrollView is shared by every tab), after the
  // Phase 2D unsaved-edit check (which, once answered Discard, repeats the same move).
  const src = read(SCREEN);
  const hold = (call) => `\\s*if \\(holdForUnsavedEdits\\(\\(\\) => ${call}\\)\\) return;`;
  assert.match(src, new RegExp(`const selectTab = useCallback\\(\\(tab: GuardTab\\) => \\{${hold('selectTab\\(tab\\)')}\\s*setActiveTab\\(tab\\);\\s*\\/\\/[^\\n]*\\n\\s*if \\(tab === 'profile'\\) setProfileSection\\(null\\);\\s*scrollToTop\\(\\);`));
  assert.match(src, new RegExp(`const openProfileSection = useCallback\\(\\(section: ProfileSectionKey \\| null\\) => \\{${hold('openProfileSection\\(section\\)')}\\s*setActiveTab\\('profile'\\);\\s*setProfileSection\\(section\\);\\s*scrollToTop\\(\\);`));
  assert.match(src, new RegExp(`const openScreeningJourney = useCallback\\(\\(from: ProfileSectionKey\\) => \\{${hold('openScreeningJourney\\(from\\)')}\\s*screeningReturnSectionRef\\.current = from;\\s*setActiveTab\\('screening'\\);\\s*scrollToTop\\(\\);`));
  assert.match(src, /const scrollToTop = useCallback\(\(\) => \{\s*try \{\s*screeningScrollRef\.current\?\.scrollTo\(\{ y: 0, animated: false \}\);/);
  await run(() => renderer.unmount());
});

test('UX-T35-PROFILE-LEAVING-A-SECTION-HIDES-REVEALED-VALUES-AND-CLOSES-MASKED-EDITS', async () => {
  const reveals = [];
  const { api } = overviewServer({
    getMyPersonnelIdentity: async () => ({ guardId: 107, ninoSet: true, ninoMasked: 'QQ •• •• •• C', utrSet: false, utrMasked: null }),
    revealMyPersonnelField: async (field) => { reveals.push(field); return { field, revealedValue: 'QQ 12 34 56 C' }; },
    getMyDrivingTransport: async () => ({ guardId: 107, licenceStatus: 'FULL', licenceNumberSet: true, licenceNumberMasked: '••••••••••ABC', licenceCategories: null, licenceExpiryDate: null,
      willingToDriveToWork: null, ownsVehicle: null, hasVehicleAccess: null, primaryTravelMethod: 'CAR', maxTravelDistanceMiles: 20 }),
    revealMyDrivingLicenceNumber: async () => { reveals.push('licence'); return { revealedValue: 'FICTI701010AB9CD' }; },
  });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  // NINO revealed, then Back to the overview and into the section again: hidden, with no new reveal request.
  await openProfile(root, run, 'employmentPay');
  await run(() => byLabel(root, 'Show National Insurance number')[0].props.onPress());
  assert.ok(texts(root).includes('QQ 12 34 56 C'));
  await run(() => byTestId(root, 'guard-profile-back')[0].props.onPress());
  await openSection(root, run, 'employmentPay');
  assert.ok(!texts(root).includes('QQ 12 34 56 C'), 'the NINO is hidden again after leaving the section');
  assert.equal(byLabel(root, 'Show National Insurance number').length, 1, 'Show is back');
  // A NINO being typed is discarded when the Guard leaves.
  await run(() => byLabel(root, 'Edit National Insurance number')[0].props.onPress());
  const ninoInput = () => root.findAll((n) => n.type === 'test-text-input' && n.props.accessibilityLabel === 'National Insurance number')[0];
  await run(() => ninoInput().props.onChangeText('QQ123456C'));
  // Phase 2D: a typed, unsaved value is not dropped silently. Leaving asks first; Keep editing stays put.
  ALERTS.length = 0;
  await run(() => profileTab(root).props.onPress());
  assert.equal(ALERTS.length, 1, 'leaving with a typed NINO asks first');
  const [title, message, buttons] = ALERTS[0];
  assert.equal(title, 'Discard unsaved changes?');
  assert.match(message, /not been saved/);
  assert.deepEqual(buttons.map((b) => [b.text, b.style]), [['Keep editing', 'cancel'], ['Discard', 'destructive']]);
  assert.ok(ninoInput() && ninoInput().props.value !== '', 'nothing is discarded before the Guard answers');
  assert.ok(!byTestId(root, 'guard-profile-overview')[0], 'and the section is still open');
  await run(() => buttons[0].onPress?.());
  assert.ok(ninoInput() && ninoInput().props.value !== '', 'Keep editing keeps what was typed');
  // Discard carries on with the same move: the overview, with the edit closed and what was typed gone.
  ALERTS.length = 0;
  await run(() => profileTab(root).props.onPress());
  await run(() => ALERTS[0][2][1].onPress());
  assert.ok(byTestId(root, 'guard-profile-overview')[0], 'Discard completes the move');
  await openSection(root, run, 'employmentPay');
  assert.ok(!ninoInput(), 'the NINO editor is closed'); // boolean: a failing equal() would print the whole render tree
  await run(() => byLabel(root, 'Edit National Insurance number')[0].props.onPress());
  assert.equal(ninoInput().props.value, '', 'and what was typed is gone');
  // Licence revealed, then another tab: hidden when the Guard returns.
  await openProfile(root, run, 'availability');
  await run(() => byLabel(root, 'Show driving licence number')[0].props.onPress());
  assert.ok(texts(root).includes('FICTI701010AB9CD'), 'the licence number is shown');
  await run(() => byLabel(root, 'Home')[0].props.onPress());
  await openProfile(root, run, 'availability');
  assert.ok(!texts(root).includes('FICTI701010AB9CD'), 'the licence number is hidden after leaving the Profile');
  assert.deepEqual(reveals, ['nino', 'licence'], 'one audited reveal call each; leaving never calls the server');
  // The masking, timers and confirmation themselves are unchanged (REVEAL-01 in guard-profile-foundations).
  await run(() => renderer.unmount());
});

test('UX-T36-PROFILE-COMPLIANCE-IS-SEPARATE-FROM-OPTIONAL-SCREENING', async () => {
  const { api } = overviewServer();
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  const profileCopy = loadTs('src/components/guard/profile/profileCopy.ts');
  // SIA & compliance: the backend's own status, and the update route named for what it is.
  await openProfile(root, run, 'compliance');
  const shown = texts(root);
  // Phase 2D: the panel no longer repeats the section title as its own heading; it is found by its testID.
  assert.ok(byTestId(root, 'guard-compliance-summary')[0] && shown.includes('Not eligible'), 'the compliance status from the backend');
  assert.equal(root.findAll((n) => n.type === RNW.Text && n.props.children === 'Not eligible').length, 1, 'the eligibility is shown once, not twice');
  assert.ok(!shown.includes('Compliance summary'), 'no duplicate heading under SIA & compliance');
  assert.ok(shown.includes(profileCopy.COMPLIANCE_COPY.deploymentNote), 'not derived from screening');
  assert.ok(!shown.includes('Manage compliance'), 'no unlabelled route into screening');
  assert.ok(!shown.includes(profileCopy.SCREENING_COPY.optionalStatement), 'the screening summary is not part of compliance');
  assert.ok(shown.includes(profileCopy.COMPLIANCE_COPY.updateBody) && shown.includes(profileCopy.COMPLIANCE_COPY.companyChecks));
  // Choosing the labelled route opens the screening file, keeps Profile lit, and Back returns to SIA & compliance.
  await run(() => byTestId(root, 'guard-compliance-update-in-screening')[0].props.onPress());
  assert.equal(byTestId(root, 'guard-profile-overview').length + byTestId(root, 'guard-profile-section-view-compliance').length, 0, 'the screening file is open');
  assert.ok(texts(root).includes('Screening'), 'titled Screening');
  assert.equal(profileTab(root).props.accessibilityState.selected, true, 'Profile stays selected');
  // Phase 2D: the same short Back control as the sections, announced as Back to Profile.
  const journeyBack = () => byTestId(root, 'guard-screening-journey-back')[0];
  assert.ok(texts(journeyBack()).includes('‹ Back') && journeyBack().props.accessibilityLabel === 'Back to Profile');
  assert.ok(flat(journeyBack().props.style).minHeight >= 44, 'a 44pt target');
  await run(() => journeyBack().props.onPress());
  assert.ok(byTestId(root, 'guard-profile-section-view-compliance')[0], 'Back returns to SIA & compliance');
  // Optional S4 screening: its own section, optional, and its journey returns there.
  await openProfile(root, run, 'screening');
  assert.ok(texts(root).includes(profileCopy.SCREENING_COPY.optionalStatement));
  assert.ok(!byTestId(root, 'guard-compliance-summary')[0], 'compliance is not part of screening');
  const section = byTestId(root, 'guard-profile-section-view-screening')[0];
  const action = pressables(section, (p) => p.accessibilityRole === 'button' && p.testID !== 'guard-profile-back')[0];
  assert.ok(action, 'the screening action');
  await run(() => action.props.onPress());
  await run(() => journeyBack().props.onPress());
  assert.ok(byTestId(root, 'guard-profile-section-view-screening')[0], 'Back returns to Optional S4 screening');
  await run(() => renderer.unmount());
});

test('UX-T37-PROFILE-OVERVIEW-ADAPTS-TO-SMALL-PHONES-AND-LARGE-TEXT', async () => {
  for (const [width, fontScale, compact] of [[412, 1, false], [360, 1, true], [320, 1, true], [412, 1.3, true], [360, 2, true]]) {
    const { api } = overviewServer();
    const { renderer, run } = await mountApp({
      shifts: [liveShift()],
      apiOverrides: api,
      moduleOverrides: { 'src/components/guard/home/useGuardHomeLayout': { useGuardHomeLayout: () => layoutRules.guardHomeLayout({ width, height: 700, fontScale }) } },
    });
    const root = renderer.root;
    const at = `${width}pt @ ${fontScale}x`;
    await openProfile(root, run, null);
    const avatar = flat(byTestId(root, 'guard-profile-avatar')[0].props.style);
    // Phase 2D: one 48pt avatar everywhere, a true circle with every dimension pinned.
    assert.deepEqual([avatar.width, avatar.height, avatar.minWidth, avatar.maxWidth, avatar.minHeight, avatar.maxHeight, avatar.borderRadius], [48, 48, 48, 48, 48, 48, 24], `${at}: avatar circle`);
    for (const key of PROFILE_SECTION_KEYS) {
      const row = byTestId(root, `guard-profile-section-${key}`)[0];
      // UX-02A: one content-driven rule at every width and text size: the requirement text follows the title on the same
      // line and wraps under it only when the pair does not fit (no breakpoint, no forced stack).
      const requirement = row.findAll((n) => /^guard-profile-requirement-/.test(n.props?.testID ?? '') && n.props.style)[0];
      if (key === 'screening') {
        assert.equal(requirement, undefined, `${at} ${key}: the title says Optional itself`);
      } else {
        assert.ok(requirement, `${at} ${key}: the title and its requirement`);
        let titleBox = requirement.parent;
        while (titleBox && !(titleBox.type === RNW.View && titleBox.props.style && flat(titleBox.props.style).flexDirection)) titleBox = titleBox.parent;
        assert.ok(texts(titleBox).length >= 2, `${at} ${key}: the requirement shares the title's box`);
        assert.deepEqual([flat(titleBox.props.style).flexDirection, flat(titleBox.props.style).flexWrap], ['row', 'wrap'], `${at} ${key}: beside the title, wrapping by content (compact: ${compact})`);
      }
      for (const text of row.findAll((n) => n.type === RNW.Text)) assert.equal(text.props.numberOfLines, undefined, `${at} ${key}: never truncated`);
    }
    // UX-02A accessibility correction: the two facts are equal growing cells whose basis follows the text scale, in a
    // wrapping row, so at large text each takes its own full-width row instead of breaking the date or "Deployment".
    const basis = loadWith('src/components/guard/profile/GuardProfileOverview.tsx').profileFactBasis(fontScale);
    for (const id of ['guard-profile-sia-status', 'guard-profile-deployment-status']) {
      const cellNode = root.findAll((n) => n.props?.testID === id && n.props.style)[0];
      const cell = flat(cellNode.props.style);
      assert.deepEqual([cell.flexGrow, cell.flexShrink, cell.flexBasis, cell.minWidth, cell.maxWidth], [1, 1, basis, 0, '100%'], `${at} ${id}: an equal, growing cell`);
      assert.equal(cell.flex, undefined, `${at} ${id}: no flex:1 (a zero basis never wraps)`);
      for (const text of cellNode.findAll((n) => n.type === RNW.Text)) assert.equal(text.props.numberOfLines, undefined, `${at} ${id}: never truncated`);
    }
    const facts = flat(byTestId(root, 'guard-profile-facts')[0].props.style);
    assert.deepEqual([facts.flexDirection, facts.flexWrap, facts.gap], ['row', 'wrap', 8], `${at}: the facts row wraps by content`);
    // Whether they share a row, from the card's inner width (16 gutter, 1 border and 12 padding each side; on device the
    // facts span 302dp of a 360dp screen): side by side up to about 1.3x on 360dp, stacked at 2.0x.
    const sideBySide = basis * 2 + 8 <= width - 2 * (16 + 1 + 12);
    const expected = { '412@1': true, '360@1': true, '320@1': true, '412@1.3': true, '360@2': false }[`${width}@${fontScale}`];
    assert.equal(sideBySide, expected, `${at}: facts ${expected ? 'share a row' : 'stack'}`);
    // Each row's tag is the short form, so it fits beside the title on a standard phone.
    assert.ok(texts(byTestId(root, 'guard-profile-section-compliance')[0]).includes('Company may ask'), `${at}: short tag`);
    await run(() => renderer.unmount());
  }
});

test('UX-T38-PROFILE-SECTIONS-KEEP-SAVE-SAFETY-AND-THE-LEAVE-COMPANY-SELECTOR', async () => {
  const leaveCompanies = [{ companyId: 3, name: 'Fictional Guarding Ltd' }, { companyId: 4, name: 'Imaginary Patrols Ltd' }];
  const { server, api } = overviewServer({ listMyLeaveCompanies: async () => leaveCompanies });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  // Personal details holds the same save-safe form (UX-T26..T30 exercise it in full).
  await openProfile(root, run, 'personal');
  await run(() => byTestId(root, 'guard-profile-phone')[0].props.onChangeText('07000 000002'));
  // Leaving and returning keeps the unsaved edit; it is only ever sent by Save.
  await run(() => byTestId(root, 'guard-profile-back')[0].props.onPress());
  assert.equal(server.state.saves.length, 0, 'leaving never saves');
  await openSection(root, run, 'personal');
  assert.equal(byTestId(root, 'guard-profile-phone')[0].props.value, '07000 000002', 'the unsaved edit is kept');
  await run(() => byTestId(root, 'guard-profile-save')[0].props.onPress());
  assert.deepEqual(server.state.saves, [{ phone: '07000 000002' }], 'only the change is sent');
  // The read-only SIA field moved to SIA & compliance; Log out moved to Privacy & account.
  const personal = byTestId(root, 'guard-profile-section-view-personal')[0];
  assert.ok(personal, 'still in Personal details after saving');
  assert.ok(!texts(personal).includes('SIA licence number'), 'no SIA field in Personal details');
  assert.equal(byLabel(personal, 'Log out').length, 0, 'no Log out in Personal details');
  await openProfile(root, run, 'privacyAccount');
  const privacy = byTestId(root, 'guard-profile-section-view-privacyAccount')[0];
  assert.equal(byLabel(privacy, 'Log out').length, 1, 'Log out in Privacy & account');
  // UX-02A: it is the section's first control, ahead of who-can-see-what and the account settings (delete account).
  // UX-02 Package B: Log out is the first action inside the account card (signed-in email, account access, Log out,
  // then Delete account), and the who-can-see-what summary follows the card. So, in render order: Log out is the
  // section's first pressable control, Delete account comes after it, and the privacy summary after both.

  const marks = privacy.findAll((n) => n.props?.testID === 'guard-profile-logout' || n.props?.testID === 'guard-privacy-summary'
    || (typeof n.props?.onPress === 'function' && n.props?.accessibilityRole === 'button')).map((n) => n.props.testID || (texts(n).join(' ')))
    // The section's Back button is navigation chrome, not a section action; host and native nodes share a testID.
    .filter((m, i, all) => m !== 'guard-profile-back' && m !== all[i - 1]);
  assert.equal(marks[0], 'guard-profile-logout', 'UX-02A: Log out comes first in Privacy & account');
  const deleteAt = marks.findIndex((m) => typeof m === 'string' && m.includes('Delete account'));
  assert.ok(deleteAt > 0, 'Delete account follows Log out');
  assert.ok(marks.indexOf('guard-privacy-summary') > deleteAt, 'the privacy summary follows the account actions');

  assert.ok(flat(byLabel(privacy, 'Log out')[0].props.style).minHeight >= 48, 'a 48dp Log out');
  assert.ok(byTestId(privacy, 'account-settings-panel')[0], 'account settings');
  assert.ok(byTestId(privacy, 'guard-privacy-summary')[0], 'who can see what');
  // Availability & travel: the leave company selector is the existing one, unchanged.
  await openProfile(root, run, 'availability');
  const radio = (name) => pressables(root, (p) => p.accessibilityRole === 'radio' && p.accessibilityLabel === name)[0];
  assert.ok(radio('Fictional Guarding Ltd') && radio('Imaginary Patrols Ltd'), 'both companies offered');
  await run(() => radio('Imaginary Patrols Ltd').props.onPress());
  assert.equal(radio('Imaginary Patrols Ltd').props.accessibilityState.checked, true, 'the choice is selected');
  assert.equal(radio('Fictional Guarding Ltd').props.accessibilityState.checked, false);
  await run(() => renderer.unmount());
});

// ═══════════════════ UX-T10 the patrol freeze ═══════════════════

// Recorded from release/s4-pilot-rc1 at 1251a8e (iOS 1.2.1 (22), the verified Photo Patrol camera fix c82c442).
const PATROL_FREEZE = {
  'src/components/guard/patrol/GuardPatrolCamera.tsx': '3a4bca4d8c4de0e8a859f411a20b3d822ceedb61a2c6060b1073d1cfb4ef271c',
  'src/components/guard/patrol/GuardPatrolPanel.tsx': '681b12abc6c2be3db8e924b7dce485527a34e139e68f1c2c8e2e0d10ad57ff53',
  'src/components/guard/patrol/GuardPatrolPanel.web.tsx': '6f65a834f039d10e8d80b925ea6a45006af33d064c995c5d9ee134370967ff7b',
  'src/components/guard/patrol/patrolCamera.ts': '3d075f66cf2a91a3d7cce5bdb979ebf9da3c32e96eb357f4b92c410308217bd1',
  'src/components/guard/patrol/patrolImage.ts': 'a92ffc48796886eaf3fdf14d71a235c4693f4a38c3d92c7a9025116104f7ee03',
  'src/components/guard/patrol/patrolOutbox.ts': 'a5acc4789c5b85f67317d8b7e40df876254a7d21d1a8fe3c613a08684ec10566',
  'src/components/guard/patrol/patrolOutboxSql.ts': 'b86fb0c409dbafc7a4ed2de825f31d560ba35fee0a55b729bb3704f1f6394542',
  'src/components/guard/patrol/patrolPlanRefresh.ts': 'e9b1529e0a3c505a6537f16a3d3c3e1d987c41c0682c7b6a4b226aa95e7d3fbb',
  'src/components/guard/patrol/patrolQrScan.ts': 'c8b10755b5ccf2c25932f3e3fbb1e31c842ec56a02bba0e9e06a4cc9dce7e77c',
  'src/components/guard/patrol/patrolState.ts': '133bbc083408aa9e9b71793b0fd9ac7f7eb2656b9e0c2e3a7fb40b3f792765d1',
  'src/components/guard/patrol/patrolTempCleanup.ts': 'a34e023a0c4689eb270b41cad85a349ae5bf648c1d824de58783ad0956ad5be6',
};

test('UX-T10-THE-PATROL-CODE-IS-BYTE-IDENTICAL-TO-BUILD-22', () => {
  const dir = path.join(ROOT, 'src/components/guard/patrol');
  const present = fs.readdirSync(dir).map((f) => `src/components/guard/patrol/${f}`).sort();
  assert.deepEqual(present, Object.keys(PATROL_FREEZE).sort(), 'no patrol file added or removed');
  for (const [rel, sha] of Object.entries(PATROL_FREEZE)) {
    // Git may check text out with CRLF on Windows; the committed bytes are LF.
    const bytes = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(crypto.createHash('sha256').update(bytes, 'utf8').digest('hex'), sha, `${rel} is unchanged`);
  }
  // And the dashboard still mounts the panel exactly as before: same props, no new ones.
  const screen = read(SCREEN);
  assert.match(screen, /<GuardPatrolPanel\s+userId=\{user\.id\}\s+shift=\{currentHomeShift \? \{ id: currentHomeShift\.id, status: normalizeShiftLifecycleStatus\(currentHomeShift\.status\), companyId: currentHomeShift\.companyId \?\? null, siteName: currentHomeShift\.siteName \} : null\}\s+\/>/);
  assert.equal((screen.match(/<GuardPatrolPanel\b/g) || []).length, 1, 'mounted once');
});

// ═══════════════════ Profile Phase 2D ═══════════════════

const EMPLOYMENT = [{ companyGuardId: 41, companyId: 3, companyName: 'Fictional Guarding Ltd', guardId: 107, engagementType: 'EMPLOYEE', jobRole: 'SECURITY_OFFICER', customRole: null,
  workingArrangement: 'PART_TIME', startDate: '2026-03-02', endDate: null, payBasis: 'HOURLY', noticePeriodDays: 7, updatedAt: '2026-03-02T09:00:00.000Z' }];
const PAYROLL = [{ companyGuardId: 41, guardId: 107, companyId: 3, companyName: 'Fictional Guarding Ltd', payFrequency: 'WEEKLY', payrollStatus: 'ACTIVE',
  payrollStartDate: '2026-03-09', payrollEndDate: null, updatedAt: '2026-03-02T09:00:00.000Z' }];

test('UX-T39-PROFILE-2D-COMPACT-RECORDS-UK-DATES-ONE-SIA-READING-AND-A-COMPACT-SECTION-HEADER', async () => {
  for (const [width, fontScale, stacked] of [[412, 1, false], [360, 1, true], [412, 1.3, true]]) {
    const at = `${width}pt @ ${fontScale}x`;
    const { api } = overviewServer({
      getMyEmployments: async () => EMPLOYMENT,
      getMyPayrollAdmin: async () => PAYROLL,
      getMyBankDetails: async () => ({ guardId: 107, bankSet: true, accountHolderNameMasked: 'D••• G••••', sortCodeMasked: '••-••-00', accountNumberMasked: '••••0000', updatedAt: '2026-04-01T09:00:00.000Z' }),
    });
    const { renderer, run } = await mountApp({
      shifts: [liveShift()],
      apiOverrides: api,
      moduleOverrides: { 'src/components/guard/home/useGuardHomeLayout': { useGuardHomeLayout: () => layoutRules.guardHomeLayout({ width, height: 700, fontScale }) } },
    });
    const root = renderer.root;
    await openProfile(root, run, 'employmentPay');
    // The section header: Back and the title share one row.
    const section = byTestId(root, 'guard-profile-section-view-employmentPay')[0];
    const headRow = section.findAll((n) => n.type === RNW.View && n.props.style && flat(n.props.style).flexDirection === 'row'
      && n.findAll((c) => c.props?.testID === 'guard-profile-back').length > 0)[0];
    assert.ok(headRow && texts(headRow).includes('Employment & pay'), `${at}: Back and title on one row`);
    // UX-02A: the requirement is one line of plain text under the title (no pill beside a separate explanation), and the
    // full level is still announced.
    const reqCopy = loadTs('src/components/guard/profile/profileCopy.ts').REQUIREMENT_LABELS.company;
    const requirement = root.findAll((n) => n.props?.testID === 'guard-profile-section-requirement' && n.props.style)[0];
    assert.equal(requirement.type, RNW.Text, `${at}: one caption line`);
    assert.deepEqual([...new Set(texts(requirement))], [reqCopy.caption], `${at}: the caption`);
    assert.equal(requirement.props.accessibilityLabel, `May be requested by company. ${reqCopy.caption}`, `${at}: announced in full`);
    assert.equal(flat(requirement.props.style).backgroundColor, undefined, `${at}: no pill`);
    // UX-02 Package B: each company's read-only record is one compact summary (company name, then "a · b · c" fact
    // lines that wrap between facts, never inside a word), read as one item; dates as DD/MM/YYYY at every width.
    void stacked;
    const hostRecord = (id) => root.findAll((n) => n.props?.testID === id && n.type === RNW.View)[0];
    const employment = hostRecord('guard-profile-employment-record');
    const payroll = hostRecord('guard-profile-payroll-record');
    assert.ok(employment && payroll, `${at}: both records`);
    const shown = [...texts(employment), ...texts(payroll)];
    for (const fact of ['Fictional Guarding Ltd', 'Security officer', 'Employee', 'Part time', 'Hourly', 'Started 02/03/2026', 'Notice 7 days', 'Weekly', 'Active', 'Since 09/03/2026']) {
      assert.ok(shown.includes(fact), `${at}: ${fact}`);
    }
    assert.ok(!shown.some((t) => /\d{4}-\d{2}-\d{2}/.test(t)), `${at}: no ISO dates`);
    assert.equal(employment.props.accessible, true, `${at}: the record is read as one`);
    assert.equal(employment.props.accessibilityLabel, 'Fictional Guarding Ltd. Security officer, Employee, Part time, Hourly. Started 02/03/2026, Notice 7 days', `${at}: spoken in full`);
    assert.equal(payroll.props.accessibilityLabel, 'Fictional Guarding Ltd. Pay: Weekly, Active. Since 09/03/2026', `${at}: pay spoken in full`);
    assert.equal(employment.findAll((n) => n.props?.onPress).length, 0, `${at}: no nested expansion`);
    // Masked bank details use the same rows; nothing is revealed by restyling.
    assert.ok(texts(root).includes('••••0000') && !texts(root).some((t) => /^\d{8}$/.test(t)), `${at}: bank stays masked`);
    // Flat Profile cards with sentence-case titles.
    for (const [id, title] of [['employment', 'Employment'], ['payroll', 'Pay administration'], ['bank', 'Bank details'], ['tax', 'Tax identifiers']]) {
      const card = root.findAll((n) => n.props?.testID === `guard-profile-card-${id}` && n.props.style)[0];
      assert.ok(card && texts(card).includes(title), `${at}: ${title}`);
      const style = flat(card.props.style);
      assert.deepEqual([style.borderRadius, style.borderWidth, style.elevation, style.shadowOpacity], [8, 1, undefined, undefined], `${at}: ${id} card is flat`);
    }
    await run(() => renderer.unmount());
  }
});

test('UX-T40-PROFILE-2D-SIA-IS-READ-THE-SAME-ON-THE-OVERVIEW-AND-IN-SIA-AND-COMPLIANCE', async () => {
  const { api } = overviewServer({
    getMyGuardComplianceStatus: async () => ({ guardId: 107, fullName: 'Dana Guard', siaLicenceNumber: 'SIA-FICTIONAL', assignable: true, blockingReasons: [], expiringReasons: [], missingDocuments: [], documents: [], complianceStatus: 'valid', siaExpiryDate: '2032-06-30' }),
  });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  await openProfile(root, run, null);
  const headerSia = root.findAll((n) => n.props?.testID === 'guard-profile-sia-status' && typeof n.props.accessibilityLabel === 'string')[0];
  // UX-02A (D4): the declared expiry moves into the caption so the date fits the half-width cell on one line; the
  // sentence read out names the declaration as unverified.
  assert.deepEqual([...new Set(texts(headerSia))], ['Declared SIA expiry', '30/06/2032']);
  assert.equal(headerSia.props.accessibilityLabel, 'Self-declared SIA (unverified) · expiry 30/06/2032');
  await openSection(root, run, 'compliance');
  const row = byTestId(root, 'guard-compliance-sia')[0];
  assert.ok(texts(row).includes('SIA-FICTIONAL') && texts(row).includes('Declared · expiry 30/06/2032'), 'the same number, date and wording');
  // Statuses in sentence case: StatusBadge does not capitalise each word here.
  const panel = byTestId(root, 'guard-compliance-summary')[0];
  const badges = panel.findAll((n) => typeof n.props?.label === 'string' && 'casing' in n.props);
  // UX-02 Package B: one chip per status fact — SIA evidence, right-to-work evidence and Deployment. Account access moved
  // to Privacy & account, the green banner repeating Deployment is gone, and optional screening is plain text.
  assert.equal(badges.length, 3, 'three status chips');
  assert.ok(badges.every((b) => b.props.casing === 'sentence'), 'every status chip in the panel is sentence case');
  for (const id of ['guard-compliance-sia-evidence', 'guard-compliance-rtw', 'guard-compliance-deployment']) {
    const host = root.findAll((n) => n.props?.testID === id && n.type === RNW.View)[0];
    assert.equal(host.findAll((n) => typeof n.props?.label === 'string' && 'casing' in n.props).length, 1, id + ' has its chip');
  }
  // The licence number is an identifier, shown as text, not as a status chip.
  assert.ok(!badges.some((b) => b.props.label === 'SIA-FICTIONAL'), 'the SIA number is not a chip');
  await run(() => renderer.unmount());
});

test('UX-T41-PROFILE-2D-DISCARD-PROMPT-ONLY-FOR-TYPED-VALUES-AND-NEVER-IN-FRONT-OF-EMERGENCY', async () => {
  const { api } = overviewServer({
    getMyPersonnelIdentity: async () => ({ guardId: 107, ninoSet: true, ninoMasked: 'QQ •• •• •• C', utrSet: false, utrMasked: null }),
    getMyBankDetails: async () => ({ guardId: 107, bankSet: false }),
  });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  // An open but empty editor leaves silently, as before.
  await openProfile(root, run, 'employmentPay');
  await run(() => byLabel(root, 'Edit National Insurance number')[0].props.onPress());
  ALERTS.length = 0;
  await run(() => byTestId(root, 'guard-profile-back')[0].props.onPress());
  assert.equal(ALERTS.length, 0, 'nothing typed: no question');
  assert.ok(byTestId(root, 'guard-profile-overview')[0], 'and the overview opens');
  // Bank details typed, then Back: asked; Keep editing keeps the form and its values.
  await openSection(root, run, 'employmentPay');
  await run(() => byLabel(root, 'Add bank details')[0].props.onPress());
  const sortCode = () => root.findAll((n) => n.type === 'test-text-input' && n.props.accessibilityLabel === 'Sort code')[0];
  await run(() => sortCode().props.onChangeText('00-00-00'));
  await run(() => byTestId(root, 'guard-profile-back')[0].props.onPress());
  assert.equal(ALERTS.length, 1, 'a typed sort code asks first');
  await run(() => ALERTS[0][2][0].onPress?.());
  assert.equal(sortCode().props.value, '00-00-00', 'Keep editing keeps it');
  // The Emergency control is never held up by the question: it opens its own form at once.
  ALERTS.length = 0;
  const emergency = root.findAll((n) => typeof n.props?.onPress === 'function' && /emergency/i.test(n.props.accessibilityLabel ?? '') && !/contact/i.test(n.props.accessibilityLabel ?? ''))[0];
  assert.ok(emergency, 'the Emergency control is on screen');
  await run(() => emergency.props.onPress());
  assert.equal(ALERTS.length, 0, 'no discard question in front of Emergency');
  assert.ok(texts(root).includes('SEND EMERGENCY'), 'the Emergency confirmation opened');
  assert.equal(sortCode().props.value, '00-00-00', 'and the typed value is untouched');
  await run(() => renderer.unmount());
});

// ═══════════════════ Profile Phase 2E — lazy, fresh and stale-safe Profile data (fictional data only) ═══════════════════

const PERSONNEL_READS = ['getMyPersonnelIdentity', 'getMyDrivingTransport', 'getMyEmergencyContact', 'getMyEmployments', 'getMyPayrollAdmin', 'getMyBankDetails'];
/** Wraps an API override set so every call is counted by name. */
function counted(api) {
  const counts = {};
  const impl = { ...api };
  const out = {};
  for (const [name, fn] of Object.entries(api)) {
    out[name] = typeof fn === 'function' ? (...args) => { counts[name] = (counts[name] ?? 0) + 1; return impl[name](...args); } : fn;
  }
  // The app copies the API when it mounts, so later changes go through set(), which the counting wrapper reads.
  return { api: out, counts, n: (name) => counts[name] ?? 0, set: (name, fn) => { impl[name] = fn; } };
}
/** A promise the test resolves or rejects itself, to hold a read in flight. */
function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
/** Moves Date.now forward (the freshness window and the dashboard's 30 s foreground rule both read it). */
function clock() {
  const real = Date.now;
  let skew = 0;
  Date.now = () => real() + skew;
  return { advance: (ms) => { skew += ms; }, restore: () => { Date.now = real; } };
}
/** Captures AppState listeners so a test can send the app to the background and back. */
function appStateHarness() {
  const listeners = [];
  const original = FakeAppState.addEventListener;
  FakeAppState.addEventListener = (_type, fn) => { listeners.push(fn); return { remove: () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); } }; };
  return { send: (state) => { FakeAppState.currentState = state; for (const fn of [...listeners]) fn(state); }, restore: () => { FakeAppState.addEventListener = original; } };
}
function personnelServer(patch = {}) {
  const { api } = overviewServer({
    getMyPersonnelIdentity: async () => ({ guardId: 107, ninoSet: true, ninoMasked: 'QQ •• •• •• C', utrSet: false, utrMasked: null }),
    revealMyPersonnelField: async (field) => ({ field, revealedValue: 'QQ 12 34 56 C' }),
    getMyDrivingTransport: async () => ({ guardId: 107, licenceStatus: 'FULL', licenceNumberSet: true, licenceNumberMasked: '••••••••••ABC', licenceCategories: null, licenceExpiryDate: null, willingToDriveToWork: true, ownsVehicle: false, hasVehicleAccess: null, primaryTravelMethod: 'CAR', maxTravelDistanceMiles: 20 }),
    revealMyDrivingLicenceNumber: async () => ({ revealedValue: 'FICTI701010AB9CD' }),
    getMyBankDetails: async () => ({ guardId: 107, bankSet: true, accountHolderNameMasked: 'D••• G••••', sortCodeMasked: '••-••-00', accountNumberMasked: '••••0000', updatedAt: '2030-01-01' }),
    revealMyBankDetails: async () => ({ accountHolderName: 'Dana Fictional', sortCode: '00-00-00', accountNumber: '00000000' }),
    getMyEmployments: async () => [{ companyGuardId: 1, companyId: 3, companyName: 'Fictional Guarding Ltd', guardId: 107, engagementType: 'EMPLOYEE', jobRole: 'SECURITY_OFFICER', customRole: null, workingArrangement: 'PART_TIME', startDate: '2030-01-01', endDate: null, payBasis: 'HOURLY', noticePeriodDays: 7, updatedAt: '2030-01-01' }],
    getMyPayrollAdmin: async () => [],
    getMyGuardComplianceStatus: async () => ({ guardId: 107, fullName: 'Dana Guard', siaLicenceNumber: 'SIA-FICTIONAL', assignable: true, blockingReasons: [], expiringReasons: [], missingDocuments: [], documents: [], complianceStatus: 'valid', siaExpiryDate: '2032-06-30' }),
    listMyCompanies: async () => [{ companyId: 3, companyName: 'Fictional Guarding Ltd', relationshipType: 'EMPLOYEE', acceptedAt: '2030-01-01T09:00:00.000Z', since: '2030-01-01T09:00:00.000Z' }],
    updateMyPersonnelIdentity: async () => { throw new Error('not expected'); },
    ...patch,
  });
  return counted(api);
}
const tabNamed = (root, label) => pressables(root, (p) => p.accessibilityRole === 'tab' && p.accessibilityLabel === label)[0];
const backToOverview = async (root, run) => run(() => byTestId(root, 'guard-profile-back')[0].props.onPress());
const personnelTotals = (c) => Object.fromEntries(PERSONNEL_READS.map((name) => [name, c.n(name)]));

test('UX-T42-PROFILE-2E-NO-PROFILE-READS-ON-HOME-EACH-VIEW-READS-ONLY-WHAT-IT-SHOWS-ONCE-PER-WINDOW', async () => {
  const c = personnelServer();
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: c.api });
  const root = renderer.root;
  // Guard Home: no personnel record, no company list, no compliance or screening summary.
  assert.deepEqual(personnelTotals(c), Object.fromEntries(PERSONNEL_READS.map((n) => [n, 0])), 'Home reads no Profile record');
  assert.equal(c.n('listMyCompanies'), 0, 'nor the company list');
  assert.equal(c.n('getMyGuardComplianceStatus') + c.n('getMyScreening'), 0, 'nor the overview summaries');
  // The overview: the five records it summarises, the company list and its two summaries — once each; no payroll.
  await openProfile(root, run, null);
  assert.deepEqual(personnelTotals(c), { getMyPersonnelIdentity: 1, getMyDrivingTransport: 1, getMyEmergencyContact: 1, getMyEmployments: 1, getMyPayrollAdmin: 0, getMyBankDetails: 1 });
  assert.deepEqual([c.n('listMyCompanies'), c.n('getMyGuardComplianceStatus'), c.n('getMyScreening')], [1, 1, 1]);
  // Sections inside the window: only what the overview did not read (pay administration) is read.
  await openSection(root, run, 'personal');
  await backToOverview(root, run);
  await openSection(root, run, 'availability');
  await backToOverview(root, run);
  await openSection(root, run, 'employmentPay');
  await backToOverview(root, run);
  await openSection(root, run, 'companies');
  await backToOverview(root, run);
  assert.deepEqual(personnelTotals(c), { getMyPersonnelIdentity: 1, getMyDrivingTransport: 1, getMyEmergencyContact: 1, getMyEmployments: 1, getMyPayrollAdmin: 1, getMyBankDetails: 1 }, 'no repeated record reads');
  assert.equal(c.n('listMyCompanies'), 1, 'the company list once');
  assert.deepEqual([c.n('getMyGuardComplianceStatus'), c.n('getMyScreening')], [1, 1], 'Back to the overview reuses its summaries');
  // The compliance section still reads fresh on opening (the authoritative SIA view).
  await openSection(root, run, 'compliance');
  assert.equal(c.n('getMyGuardComplianceStatus'), 2, 'compliance is read when its section opens');
  await backToOverview(root, run);
  assert.equal(c.n('getMyGuardComplianceStatus'), 2, 'and Back shows that reading without another request');
  // Leaving Profile and coming back inside the window reads nothing.
  await run(() => tabNamed(root, 'Home').props.onPress());
  await run(() => tabNamed(root, 'Profile').props.onPress());
  assert.equal(Object.values(personnelTotals(c)).reduce((a, b) => a + b, 0), 6, 'still one read per record');
  await run(() => renderer.unmount());
});

test('UX-T43-PROFILE-2E-FRESHNESS-WINDOW-DASHBOARD-REFRESH-AND-RETURN-FROM-BACKGROUND', async () => {
  const c = personnelServer();
  const app = appStateHarness();
  const time = clock();
  try {
    const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: c.api });
    const root = renderer.root;
    const homeReads = () => c.n('getMyGuard');
    await openProfile(root, run, 'personal');
    assert.equal(c.n('getMyEmergencyContact'), 1);
    // Older than the window: opening a view reads its records again.
    time.advance(61_000);
    await backToOverview(root, run);
    assert.deepEqual([c.n('getMyEmergencyContact'), c.n('getMyPersonnelIdentity'), c.n('getMyGuardComplianceStatus')], [2, 2, 2], 'the overview re-reads what is stale');
    // A dashboard refresh while on Home (return from background after 30 s) reads Home data, not Profile records.
    await run(() => tabNamed(root, 'Home').props.onPress());
    const before = { ...personnelTotals(c) };
    const guardReads = homeReads();
    time.advance(61_000);
    await run(() => { app.send('background'); app.send('active'); });
    assert.ok(homeReads() > guardReads, 'the dashboard refreshed');
    assert.deepEqual(personnelTotals(c), before, 'no Profile record was read for Home');
    // The same refresh while a Profile section is on screen re-reads only that section's stale records.
    await run(() => tabNamed(root, 'Profile').props.onPress());
    await openSection(root, run, 'personal');
    const ec = c.n('getMyEmergencyContact');
    const others = c.n('getMyPersonnelIdentity') + c.n('getMyBankDetails') + c.n('getMyPayrollAdmin');
    time.advance(61_000);
    await run(() => { app.send('background'); app.send('active'); });
    assert.equal(c.n('getMyEmergencyContact'), ec + 1, 'the visible section is revalidated');
    assert.equal(c.n('getMyPersonnelIdentity') + c.n('getMyBankDetails') + c.n('getMyPayrollAdmin'), others, 'nothing it does not show');
    await run(() => renderer.unmount());
  } finally {
    time.restore();
    app.restore();
  }
});

test('UX-T44-PROFILE-2E-STALE-RESPONSES-NEVER-OVERWRITE-NEWER-STATE-AND-RAPID-SWITCHING-READS-ONCE', async () => {
  // Rapid switching: three views opened while the first reads are still in flight read each record once.
  const slow = { identity: deferred(), bank: deferred() };
  const c = personnelServer({ getMyPersonnelIdentity: () => slow.identity.promise, getMyBankDetails: () => slow.bank.promise });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: c.api });
  const root = renderer.root;
  await openProfile(root, run, null);
  await openSection(root, run, 'employmentPay');
  await backToOverview(root, run);
  await openSection(root, run, 'employmentPay');
  assert.deepEqual([c.n('getMyPersonnelIdentity'), c.n('getMyBankDetails')], [1, 1], 'a read in flight is not repeated');
  assert.ok(texts(byTestId(root, 'guard-profile-card-tax')[0]).includes('Loading...'), 'not loaded yet: Loading..., never a misleading "not added"');
  assert.equal(byLabel(root, 'Add National Insurance number').length, 0);
  // The Guard saves a NINO while an older read of the record is still in flight; that old answer must not win.
  await run(() => { slow.bank.resolve({ guardId: 107, bankSet: false }); });
  await run(() => { slow.identity.resolve({ guardId: 107, ninoSet: false, ninoMasked: null, utrSet: false, utrMasked: null }); });
  assert.equal(byLabel(root, 'Add National Insurance number').length, 1, 'first load applied');
  const late = deferred();
  c.set('getMyPersonnelIdentity', () => late.promise);
  // Re-read after the window (opening the section again), then save before that read answers.
  const time = clock();
  try {
    time.advance(61_000);
    await backToOverview(root, run);
    await openSection(root, run, 'employmentPay');
    assert.equal(c.n('getMyPersonnelIdentity'), 2, 'a stale record is read again');
    let saved = 0;
    c.set('updateMyPersonnelIdentity', async ({ ninoPlaintext }) => { saved += 1; return { guardId: 107, ninoSet: Boolean(ninoPlaintext), ninoMasked: 'QQ •• •• •• C', utrSet: false, utrMasked: null }; });
    await run(() => byLabel(root, 'Add National Insurance number')[0].props.onPress());
    const input = () => root.findAll((n) => n.type === 'test-text-input' && n.props.accessibilityLabel === 'National Insurance number')[0];
    await run(() => input().props.onChangeText('AB123456C'));
    await run(() => byLabel(root, 'Save National Insurance number')[0].props.onPress());
    assert.equal(saved, 1, 'saved');
    assert.equal(byLabel(root, 'Edit National Insurance number').length, 1, 'the saved NINO is shown');
    await run(() => { late.resolve({ guardId: 107, ninoSet: false, ninoMasked: null, utrSet: false, utrMasked: null }); });
    assert.equal(byLabel(root, 'Edit National Insurance number').length, 1, 'the older read arriving afterwards is ignored');
    assert.equal(byLabel(root, 'Add National Insurance number').length, 0);
  } finally {
    time.restore();
  }
  // A read that answers after the screen has gone changes nothing (and does not throw).
  const gone = deferred();
  c.set('getMyEmergencyContact', () => gone.promise);
  await run(() => renderer.unmount());
  await quiet(async () => { gone.resolve(null); await settle(); });
});

test('UX-T45-PROFILE-2E-OFFLINE-AND-ERRORS-KEEP-GOOD-DATA-AND-UNSAVED-INPUT-AND-RETRY-ON-NEXT-OPEN', async () => {
  let bankFails = true;
  let ecFails = false;
  const c = personnelServer({
    getMyBankDetails: async () => { if (bankFails) throw new Error('offline'); return { guardId: 107, bankSet: true, accountHolderNameMasked: 'D••• G••••', sortCodeMasked: '••-••-00', accountNumberMasked: '••••0000', updatedAt: '2030-01-01' }; },
    getMyEmergencyContact: async () => { if (ecFails) throw new Error('offline'); return { guardId: 107, contactName: 'Fictional Contact', relationship: 'SPOUSE_PARTNER', customRelationship: null, primaryPhone: '07000 000009', alternatePhone: null, updatedAt: '2030-01-01' }; },
  });
  const app = appStateHarness();
  const time = clock();
  try {
    const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: c.api });
    const root = renderer.root;
    // A first load that fails says so; the rest of the section still renders.
    await openProfile(root, run, 'employmentPay');
    assert.ok(texts(root).includes('Bank details could not be loaded.'), 'the error is shown');
    assert.ok(byLabel(root, 'Edit National Insurance number').length === 1, 'other cards are unaffected');
    // Opening it again retries (a failed read never counts as fresh), and the error clears.
    bankFails = false;
    await backToOverview(root, run);
    await openSection(root, run, 'employmentPay');
    assert.ok(!texts(root).includes('Bank details could not be loaded.'), 'retried and loaded');
    assert.ok(byLabel(root, 'Show bank details').length === 1);
    // Offline later: a failed refresh keeps the good data on screen, without an error.
    bankFails = true;
    time.advance(61_000);
    await backToOverview(root, run);
    await openSection(root, run, 'employmentPay');
    assert.ok(byLabel(root, 'Show bank details').length === 1, 'the last good bank details stay');
    assert.ok(!texts(root).includes('Bank details could not be loaded.'), 'no error over good data');
    // Unsaved input survives a failed background refresh of the same record.
    await backToOverview(root, run);
    await openSection(root, run, 'personal');
    await run(() => byLabel(root, 'Edit emergency contact')[0].props.onPress());
    const nameInput = () => root.findAll((n) => n.type === 'test-text-input' && n.props.accessibilityLabel === 'Emergency contact name')[0];
    await run(() => nameInput().props.onChangeText('Typed Fictional Name'));
    ecFails = true;
    time.advance(61_000);
    await run(() => { app.send('background'); app.send('active'); });
    assert.ok(c.n('getMyEmergencyContact') >= 2, 'the refresh was attempted');
    assert.equal(nameInput()?.props.value, 'Typed Fictional Name', 'the editor and what was typed are kept');
    assert.ok(!texts(root).includes('Emergency contact could not be loaded.'), 'no error replaces the editor');
    await run(() => renderer.unmount());
  } finally {
    time.restore();
    app.restore();
  }
});

test('UX-T46-PROFILE-2E-REVEALED-VALUES-CLEARED-ON-BACKGROUND-NEVER-CACHED-REVEALS-UNCHANGED', async () => {
  const reveals = [];
  const c = personnelServer({
    revealMyPersonnelField: async (field) => { reveals.push(field); return { field, revealedValue: 'QQ 12 34 56 C' }; },
    revealMyDrivingLicenceNumber: async () => { reveals.push('licence'); return { revealedValue: 'FICTI701010AB9CD' }; },
    revealMyBankDetails: async () => { reveals.push('bank'); return { accountHolderName: 'Dana Fictional', sortCode: '00-00-00', accountNumber: '00000000' }; },
  });
  const app = appStateHarness();
  try {
    const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: c.api });
    const root = renderer.root;
    // NINO: shown, then the app is backgrounded — hidden at once, and still hidden on return.
    await openProfile(root, run, 'employmentPay');
    await run(() => byLabel(root, 'Show National Insurance number')[0].props.onPress());
    assert.ok(texts(root).includes('QQ 12 34 56 C'), 'revealed');
    await run(() => app.send('background'));
    assert.ok(!texts(root).includes('QQ 12 34 56 C'), 'hidden when backgrounded');
    await run(() => app.send('active'));
    assert.ok(!texts(root).includes('QQ 12 34 56 C'), 'still hidden on return');
    // Bank details keep their confirmation, then clear the same way.
    ALERTS.length = 0;
    await run(() => byLabel(root, 'Show bank details')[0].props.onPress());
    assert.equal(ALERTS.length, 1, 'the confirmation is unchanged');
    const confirm = ALERTS[0][2].find((b) => b.style !== 'cancel');
    await run(() => confirm.onPress());
    assert.ok(texts(root).some((t) => t.includes('00000000')), 'revealed after confirming');
    await run(() => app.send('inactive'));
    assert.ok(!texts(root).some((t) => t.includes('00000000')), 'hidden when the app goes inactive');
    // Driving licence (Availability & travel).
    await backToOverview(root, run);
    await openSection(root, run, 'availability');
    await run(() => byLabel(root, 'Show driving licence number')[0].props.onPress());
    assert.ok(texts(root).some((t) => t.includes('FICTI701010AB9CD')), 'licence revealed');
    await run(() => app.send('background'));
    assert.ok(!texts(root).some((t) => t.includes('FICTI701010AB9CD')), 'licence hidden when backgrounded');
    // Each reveal is the single audited call it was; returning does not reveal again on its own.
    await run(() => app.send('active'));
    assert.deepEqual(reveals, ['nino', 'bank', 'licence'], 'one reveal call per press, none automatic');
    // The read tracker and the overview cache hold no revealed (or masked) value at all.
    const data = read('src/components/guard/profile/profileData.ts');
    assert.ok(!/revealedValue|accountNumber|sortCode|ninoMasked|licenceNumber/.test(data), 'profileData.ts touches no record values');
    await run(() => renderer.unmount());
  } finally {
    app.restore();
  }
});

test('UX-T47-PROFILE-2E-SIA-AND-COMPANY-STATUS-STAY-CONSISTENT-ACROSS-OVERVIEW-AND-SECTIONS', async () => {
  let expired = false;
  let companies = [];
  const c = personnelServer({
    getMyGuardComplianceStatus: async () => ({ guardId: 107, fullName: 'Dana Guard', siaLicenceNumber: 'SIA-FICTIONAL', assignable: !expired, blockingReasons: expired ? ['SIA licence expired'] : [], expiringReasons: [], missingDocuments: [], documents: [], complianceStatus: expired ? 'blocked' : 'valid', siaExpiryDate: expired ? '2020-01-01' : '2032-06-30' }),
    listMyCompanies: async () => companies,
  });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: c.api });
  const root = renderer.root;
  const headerSia = () => root.findAll((n) => n.props?.testID === 'guard-profile-sia-status' && typeof n.props.accessibilityLabel === 'string')[0].props.accessibilityLabel;
  const headerDeployment = () => root.findAll((n) => n.props?.testID === 'guard-profile-deployment-status' && typeof n.props.accessibilityLabel === 'string')[0].props.accessibilityLabel;
  await openProfile(root, run, null);
  assert.equal(headerSia(), 'Self-declared SIA (unverified) · expiry 30/06/2032');
  // The backend changes; the compliance section reads it fresh, and Back shows the same reading at once.
  expired = true;
  await openSection(root, run, 'compliance');
  assert.ok(texts(byTestId(root, 'guard-compliance-sia')[0]).includes('Declared · expired 01/01/2020'), 'the section shows the new status');
  const reads = c.n('getMyGuardComplianceStatus');
  await backToOverview(root, run);
  assert.equal(headerSia(), 'Self-declared SIA (unverified) · expired 01/01/2020', 'the overview agrees with the section');
  assert.match(headerDeployment(), /Not eligible/, 'deployment comes from the backend assignable flag');
  assert.equal(c.n('getMyGuardComplianceStatus'), reads, 'without another request');
  // Companies: the overview and the section share one list; the section's Refresh always reads (invitations).
  assert.equal(c.n('listMyCompanies'), 1);
  companies = [{ companyId: 3, companyName: 'Fictional Guarding Ltd', relationshipType: 'EMPLOYEE', acceptedAt: '2030-01-01T09:00:00.000Z', since: '2030-01-01T09:00:00.000Z' }];
  await openSection(root, run, 'companies');
  assert.equal(c.n('listMyCompanies'), 1, 'fresh inside the window');
  const refresh = root.findAll((n) => typeof n.props?.onRefresh === 'function')[0];
  assert.ok(refresh, 'the companies panel has its refresh');
  await run(() => refresh.props.onRefresh());
  assert.equal(c.n('listMyCompanies'), 2, 'an explicit refresh always reads');
  await backToOverview(root, run);
  assert.ok(texts(root).some((t) => t.includes('Fictional Guarding Ltd')), 'the overview shows the refreshed list');
  await run(() => renderer.unmount());
});

// ═══════════════════ UX-02 Package B ═══════════════════

test('UX-T50-PKGB-RIGHT-TO-WORK-STATUS-IS-DESCRIBED-NEVER-SHOWN-RAW-AND-MATCHES-THE-BACKEND', () => {
  const rtw = loadTs('src/components/guard/profile/profileCompliance.ts');
  // The two lists are copies of what the backend does with the free-text status; they must never drift.
  const backend = fs.readFileSync(path.join(ROOT, '../security-backend-nest/src/compliance/guard-compliance.service.ts'), 'utf8');
  const listAfter = (marker) => {
    const at = backend.indexOf(marker);
    assert.ok(at >= 0, `backend marker ${marker}`);
    const open = backend.lastIndexOf('[', backend.indexOf('].includes(', at));
    return backend.slice(open + 1, backend.indexOf(']', open)).split(',').map((v) => v.trim().replace(/^'|'$/g, ''));
  };
  assert.deepEqual([...rtw.RTW_NOT_VALID_STATUSES], listAfter("} else if (['invalid'"), 'not-valid list matches assessGuardDeclarations');
  assert.deepEqual([...rtw.RTW_NO_EXPIRY_STATUSES], listAfter('private requiresRightToWorkExpiry('), 'no-expiry list matches requiresRightToWorkExpiry');
  assert.match(backend, /const rightToWorkStatus = \(guard\.rightToWorkStatus \|\| ''\)\.trim\(\)\.toLowerCase\(\);/, 'the backend compares trimmed lower case, as the app does');

  const d = rtw.rightToWorkStatusDescription;
  // R4: a code with no agreed meaning ("Psw") is never shown; it is described by what the backend does with it.
  assert.deepEqual(d('Psw', '2027-09-30'), { text: 'Self-declared (unverified) · expiry 30/09/2027', tone: 'neutral' });
  assert.deepEqual(d('Psw', null), { text: 'Self-declared · expiry date needed', tone: 'warning' });
  assert.deepEqual(d(' Settled ', null), { text: 'Self-declared (unverified) · no expiry date needed', tone: 'neutral' });
  assert.deepEqual(d('EXPIRED', '2027-01-01'), { text: 'Self-declared as not valid (unverified)', tone: 'danger' });
  for (const empty of [null, undefined, '', '   ']) assert.deepEqual(d(empty, null), { text: 'Status not added yet', tone: 'warning' });
  for (const value of ['Psw', 'psw', 'Skilled worker', 'british', 'revoked']) {
    assert.ok(!d(value, '2027-09-30').text.toLowerCase().includes(value.toLowerCase()), `the raw status "${value}" is never echoed`);
  }
  // No invented meaning: the backend only asks unrecognised values (including typos) for an expiry date, so the app never
  // calls them time-limited, verified, eligible or valid; a missing expiry is the backend's own blocker ("expiry date").
  // "unverified" is required here: it marks the declaration, and is not a verification claim.
  for (const value of ['Psw', 'permanant', 'zzz', 'Skilled worker']) {
    for (const date of ['2027-09-30', null]) {
      assert.doesNotMatch(d(value, date).text, /time-limited|(?<!un)verified|eligible|\bvalid\b|approved/i, `${value} / ${date}: declared wording only`);
      assert.match(d(value, date).text, /Self-declared/);
    }
  }
  assert.match(backend, /this\.pushExpiryState\('Right-to-work clearance', guard\.rightToWorkExpiryDate \|\| null, state, true\)/, 'unrecognised values do need an expiry date');
});

test('UX-T51-PKGB-SIA-AND-COMPLIANCE-SHOWS-FIVE-SEPARATE-FACTS-AND-NO-RAW-CODE', async () => {
  const { api } = overviewServer({
    getMyGuard: async () => ({ id: 107, userId: 7, fullName: 'Dana Guard', siaLicenseNumber: 'SIA-FICTIONAL', rightToWorkStatus: 'Psw', rightToWorkExpiryDate: '2027-09-30', siaExpiryDate: '2032-06-30' }),
    getMyGuardComplianceStatus: async () => ({ guardId: 107, fullName: 'Dana Guard', siaLicenceNumber: 'SIA-FICTIONAL', assignable: false, blockingReasons: ['Right-to-work document not verified'], expiringReasons: [], missingDocuments: [], documents: [], complianceStatus: 'pending', siaExpiryDate: '2032-06-30', rightToWorkStatus: 'Psw', rightToWorkExpiryDate: '2027-09-30' }),
    getMyScreening: async () => ({ id: 9, status: 'IN_PROGRESS', progress: 89, requirements: { remediation: [] }, evidence: [] }),
  });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  await openProfile(root, run, null);
  await openSection(root, run, 'compliance');
  const panel = byTestId(root, 'guard-compliance-summary')[0];
  const shown = texts(panel);
  // One row per fact, in the specified order.
  const order = panel.findAll((n) => n.type === RNW.View && /^guard-compliance-(sia|sia-evidence|rtw|deployment|screening)$/.test(n.props?.testID || '')).map((n) => n.props.testID);
  assert.deepEqual(order, ['guard-compliance-sia', 'guard-compliance-sia-evidence', 'guard-compliance-rtw', 'guard-compliance-deployment', 'guard-compliance-screening']);
  for (const label of ['Declared SIA licence', 'SIA evidence', 'Right-to-work evidence', 'Deployment', 'Optional S4 screening']) assert.ok(shown.includes(label), label);
  // R4: no raw code, the declared description instead.
  assert.ok(!shown.some((t) => /\bPsw\b/.test(t)), 'the raw code is never shown');
  assert.ok(shown.includes('Self-declared (unverified) · expiry 30/09/2027'));
  assert.ok(!shown.some((t) => /Vetted|SIA valid to|Valid to /.test(t)), 'self-declared data is never shown as Vetted or valid');
  // Deployment keeps the backend's own result and every genuine blocking reason; it is not merged with screening.
  assert.ok(shown.includes('Not eligible') && shown.includes('Right-to-work document not verified'), 'the blocker is kept');
  assert.ok(byTestId(panel, 'guard-compliance-blockers')[0], 'blockers listed under Deployment');
  const screeningRow = root.findAll((n) => n.props?.testID === 'guard-compliance-screening' && n.type === RNW.View)[0];
  assert.ok(!texts(screeningRow).includes('Not eligible') && !texts(screeningRow).some((t) => /%/.test(t)), 'screening is its own fact, with no percentage');
  // The duplicates are gone: no "Work eligibility" wording, no Account access row here, no green banner.
  assert.ok(!shown.some((t) => /Work eligibility|Account access/.test(t)), 'no duplicate rows');
  await run(() => renderer.unmount());
});

test('UX-T52-PKGB-WEEKDAYS-ARE-SEVEN-EQUAL-COLUMNS-ONLY-WHEN-THEY-FIT-OTHERWISE-4-PLUS-3', () => {
  const a = loadTs('src/components/guard/profile/profileAvailability.ts');
  assert.equal(a.WEEKDAY_MIN_TARGET, 48);
  // Phones: 360dp and 411dp at 1.0×, and any phone at 1.3× / 2.0×, use the balanced 4 + 3 grid.
  for (const [w, s] of [[360, 1], [411, 1], [411, 1.3], [360, 2], [411, 2]]) assert.equal(a.weekdayColumns(w, s), 4, `${w}dp @ ${s}x`);
  // Seven equal columns only when every cell is at least 48dp and fits its label.
  assert.equal(a.weekdayColumns(500, 1), 7);
  assert.equal(a.weekdayColumns(768, 2), 7);
  assert.equal(a.weekdayColumns(500, 2), 4, 'large text falls back to 4 + 3');
  for (const [w, s] of [[300, 1], [360, 1], [411, 1], [500, 1], [600, 1.3], [768, 2], [1024, 1]]) {
    if (a.weekdayColumns(w, s) !== 7) continue;
    const cell = (w - 58 - 6 * a.WEEKDAY_GAP) / 7;
    assert.ok(cell >= 48, `${w}dp @ ${s}x: seven cells of at least 48dp`);
  }
  assert.deepEqual(a.weekdayRows(7), [[0, 1, 2, 3, 4, 5, 6]]);
  assert.deepEqual(a.weekdayRows(4), [[0, 1, 2, 3], [4, 5, 6]], 'never one day alone on a row');
  assert.equal(a.weekdayRows(4).flat().length, 7);
  // The screen uses it, and each day is a 48dp control with its full name and selected state.
  const screen = read('src/screens/GuardAvailabilityScreen.tsx');
  assert.match(screen, /weekdayRows\(weekdayColumns\(width, fontScale\)\)/);
  assert.match(screen, /dayChip:\{flex:1,flexBasis:0,minWidth:WEEKDAY_MIN_TARGET,minHeight:WEEKDAY_MIN_TARGET,/);
  // The Available / Unavailable choice and Try again are 48dp too (found at 44dp on the emulator).
  assert.match(screen, /choice:\{minHeight:WEEKDAY_MIN_TARGET,/);
  assert.match(screen, /retry:\{minHeight:WEEKDAY_MIN_TARGET,/);
  assert.doesNotMatch(screen, /minHeight:control\.minTouchTarget/, 'no 44dp control left on the screen');
  assert.match(screen, /accessibilityRole="button" accessibilityLabel=\{WEEKDAY_NAMES\[i\]\} accessibilityState=\{\{ selected \}\}/, 'full day name and selected state');
});

test('UX-T53-PKGB-EMPLOYMENT-AND-PAY-SUMMARIES-ARE-COMPACT-AND-CARRY-NO-SENSITIVE-VALUES', () => {
  const e = loadTs('src/components/guard/profile/profileEmployment.ts');
  const emp = { companyGuardId: 1, companyId: 3, companyName: 'Fictional Guarding Ltd', guardId: 107, engagementType: 'SELF_EMPLOYED_CONTRACTOR', jobRole: 'OTHER', customRole: 'Event lead',
    workingArrangement: 'ZERO_HOURS', startDate: '2026-03-02', endDate: '2026-10-31', payBasis: 'DAILY', noticePeriodDays: 1, updatedAt: '2026-03-02' };
  const lines = e.employmentSummaryLines(emp).map(e.summaryLineText);
  assert.equal(lines.length, 2, 'two fact lines');
  assert.equal(lines[1], 'Started 02/03/2026, Ended 31/10/2026, Notice 1 day');
  assert.ok(lines[0].startsWith('Event lead, Self-employed contractor, Zero hours'), lines[0]);
  const rec = { companyGuardId: 1, guardId: 107, companyId: 3, companyName: 'Fictional Guarding Ltd', payFrequency: 'MONTHLY', payrollStatus: 'NOT_STARTED', payrollStartDate: null, payrollEndDate: null, updatedAt: '2026-03-02' };
  assert.deepEqual(e.payrollSummaryLines(rec).map(e.summaryLineText).length, 1, 'no empty date line');
  // Nothing sensitive can reach a summary: the helpers never read bank, NINO, UTR, licence or internal fields.
  const src = read('src/components/guard/profile/profileEmployment.ts');
  assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, ''), /sortCode|accountNumber|accountHolder|nino|utr|licen[cs]eNumber|internalNote|payrollReference|payrollPaymentMethod|payrollNote/i);
  // Employment & pay order: bank details, then tax identifiers, then the company summaries.
  const screen = codeOf(SCREEN);
  const at = (id) => screen.indexOf(`testID="guard-profile-card-${id}"`);
  assert.ok(at('bank') > 0 && at('bank') < at('tax') && at('tax') < at('employment') && at('employment') < at('payroll'), 'bank, tax, employment, pay');
});

test('UX-T54-PKGB-SCREENING-SUMMARY-HAS-STATUS-AND-CHECKLIST-BUT-NO-PERCENTAGE-OR-BAR', async () => {
  const { api } = overviewServer({ getMyScreening: async () => ({ id: 9, status: 'IN_PROGRESS', progress: 89, requirements: { remediation: [] }, evidence: [] }) });
  const { renderer, run } = await mountApp({ shifts: [liveShift()], apiOverrides: api });
  const root = renderer.root;
  await openProfile(root, run, null);
  await openSection(root, run, 'screening');
  const summary = root.findAll((n) => n.props?.testID === 'guard-screening-summary' && n.type === RNW.View)[0];
  assert.ok(summary, 'the summary card');
  const shown = texts(summary);
  const copy = loadTs('src/components/guard/profile/profileCopy.ts').SCREENING_COPY;
  assert.ok(shown.includes('Screening status') && shown.includes(copy.optionalStatement) && shown.includes(copy.separateFromCompanyChecks), 'status and optional wording');
  assert.ok(!shown.some((t) => /\d+%/.test(t)) && !shown.includes(copy.eyebrow), 'no percentage and no eyebrow');
  assert.ok(!/required|mandatory|must complete/i.test(shown.join(' ')), 'no mandatory language');
  const items = summary.findAll((n) => n.type === RNW.Text && Array.isArray(n.props.children) && /^[✓○]$/.test(String(n.props.children[0])));
  assert.ok(items.length >= 4, 'the checklist is kept');
  const cont = byLabel(summary, 'Continue screening')[0] || pressables(summary, (p) => p.testID === 'guard-screening-continue')[0];
  assert.ok(cont && flat(cont.props.style).minHeight >= 48, 'Continue screening, at least 48dp');
  await run(() => renderer.unmount());
});

(async () => {
  for (const [name, fn] of pending) {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  }
  console.log(`\n${passed} Guard Home UX-01 checks passed`);
  process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
