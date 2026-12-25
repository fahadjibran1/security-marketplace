import { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View, Pressable, Text } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CompanyDashboardScreen } from './src/screens/CompanyDashboardScreen';
import { ClientPortalScreen } from './src/screens/ClientPortalScreen';
import { GuardDashboardScreen } from './src/screens/GuardDashboardScreen';
import { AdminDashboardScreen } from './src/screens/AdminDashboardScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { StatePanel } from './src/components/StatePanel';
import { adoptSharedSession, clearLocalSession, fetchCurrentUser, getRefreshToken, logout, restoreSession, setRefreshCoordination, setRefreshPersister, setUnauthorizedHandler } from './src/services/api';
import { browserCrossTabEnv, installCrossTabAuth } from './src/services/crossTabAuth';
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import { AccountLinkScreen } from './src/screens/AccountLinkScreen';
import { StaffInvitationScreen } from './src/screens/StaffInvitationScreen';
import { AccountLink, takeAccountLink } from './src/components/account/accountLinks';
import { installAttendanceLocationTransport } from './src/services/attendanceTransport';
import { SESSION_KEY, clearStoredSession, isStoredRefreshToken, loadStoredSession, persistSession } from './src/services/session';
import { AuthSession } from './src/types/models';
import { getAppSurface } from './src/navigation/role-routing';
import { brand, colors, control, radii, spacing, typography } from './src/theme';
import { guardColors } from './src/theme/guard';
import { loadGuardFonts } from './src/theme/guardFonts';
import Constants from 'expo-constants';
import { productLabelFor, resolveAppVariant } from './src/services/appVariant';
import { configureWelfareNotifications, registerWelfarePush, subscribeTokenChanges, subscribeWelfareResponses, unregisterWelfarePush, type DevicePushToken, type PushRegistration } from './src/services/pushNotifications';
import { WelfareCheckPrompt } from './src/components/guard/WelfareCheckPrompt';
import type { WelfareIntent } from './src/components/guard/welfarePush';

const IS_WEB = typeof document !== 'undefined';
// The store app resolves to 'production' and keeps its label; only the staging-only UAT app reads "S4 UAT · STAGING".
const APP_VARIANT = resolveAppVariant(Constants.expoConfig?.extra);
const PRODUCT_LABEL = productLabelFor(APP_VARIANT, brand.appName);

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [booting, setBooting] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  // An emailed link (/reset-password, /verify-email, /confirm-email-change, /join-company) opened on the S4 web app. Read once at start-up,
  // with the token stripped from the address bar in the same step.
  const [accountLink, setAccountLink] = useState<AccountLink | null>(() =>
    IS_WEB && typeof window !== 'undefined' ? takeAccountLink(window.location, window.history) : null,
  );

  // S4-UX Stage 2: the Guard Home's Inter fonts load alongside the session restore. Only the Guard workspace waits for
  // them, and never for more than GUARD_FONT_TIMEOUT_MS: loaded, failed or timed out, it then renders (a failure falls
  // back to the system font). Other workspaces never wait.
  const [guardFontsSettled, setGuardFontsSettled] = useState(false);
  useEffect(() => {
    let live = true;
    void loadGuardFonts().then(() => { if (live) setGuardFontsSettled(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => installAttendanceLocationTransport(), []);
  // Welfare Check notifications. A tap is held here until a Guard session is showing; it is submitted straight away
  // only while the session that received it is still live (`sessionLive`), never after a sign-in.
  const [welfareTap, setWelfareTap] = useState<{ intent: WelfareIntent; sessionLive: boolean } | null>(null);
  const [pushState, setPushState] = useState<PushRegistration | null>(null);
  const [pushNoticeDismissed, setPushNoticeDismissed] = useState(false);
  useEffect(() => {
    void configureWelfareNotifications();
    return subscribeWelfareResponses((intent) => setWelfareTap({ intent, sessionLive: true }));
  }, []);
  // Web portal: tabs share the stored session, so renewals are serialised across tabs and a rotation or sign-out in one
  // tab reaches the others (services/crossTabAuth). Installed before the session restore below. Never on native.
  useEffect(() => {
    if (!IS_WEB) return undefined;
    return installCrossTabAuth({
      api: { setRefreshCoordination, adoptSharedSession, clearLocalSession, getRefreshToken },
      env: browserCrossTabEnv(),
      sessionKey: SESSION_KEY,
      onSignedOutElsewhere: (message) => { setSession(null); setAuthNotice(message); },
    });
  }, []);
  useEffect(() => {
    async function bootstrapSession() {
      try {
        const storedSession = await loadStoredSession();
        if (storedSession) {
          // No access token is ever persisted. A v3 session carries the renewable refresh token
          // and the very first authenticated call mints an access token through the 401 path;
          // a pre-v1.0.4 session carries only its old access token and no way to renew.
          restoreSession({
            accessToken: storedSession.legacyAccessToken,
            refreshToken: storedSession.refreshToken,
          });
          setSession({ accessToken: storedSession.legacyAccessToken ?? '', user: storedSession.user });
          // Refresh effective permissions from the live server; update in-memory
          // and persisted session so next boot also has fresh permissions. For a v3 session this
          // call is also what silently establishes the access token for this launch.
          fetchCurrentUser().then(freshUser => {
            setSession({ accessToken: '', user: freshUser });
            const rotated = getRefreshToken();
            // Web: skip the write if another tab has rotated or ended the shared session meanwhile.
            if (rotated && (!IS_WEB || isStoredRefreshToken(rotated))) persistSession({ user: freshUser, refreshToken: rotated });
          }).catch(() => { /* offline — keep the cached user; the 401 path handles a dead session */ });
        }
      }
      finally { setBooting(false); }
    }
    bootstrapSession();
  }, []);
  useEffect(() => {
    setUnauthorizedHandler(async (message: string) => { await clearStoredSession(); setSession(null); setAuthNotice(message); });
    // Every silent rotation must reach SecureStore immediately: the token it replaces is already
    // dead server-side, so a missed write would strand the device on the next cold start.
    setRefreshPersister(async ({ user, refreshToken }) => { await persistSession({ user, refreshToken }); });
    return () => { setUnauthorizedHandler(null); setRefreshPersister(null); };
  }, []);

  async function handleLoggedIn(nextSession: AuthSession) {
    if (getAppSurface(nextSession.user.role) === 'denied') { await logout(); await clearStoredSession(); setSession(null); setAuthNotice('This account role is not supported. Contact an administrator.'); return; }
    restoreSession(nextSession); if (nextSession.refreshToken) await persistSession({ user: nextSession.user, refreshToken: nextSession.refreshToken }); setAuthNotice(null); setSession(nextSession);
  }
  async function handleLogout() { await unregisterWelfarePush(); await logout(); await clearStoredSession(); setAuthNotice(null); setSession(null); }
  // Every server session was revoked by the deletion itself, so only local state is left to clear.
  async function handleAccountDeleted(message: string) { clearLocalSession(); await clearStoredSession(); setSession(null); setAuthNotice(message); }
  function leaveAccountLink() {
    try { if (IS_WEB && typeof window !== 'undefined') window.history.replaceState(null, '', '/'); } catch { /* best effort */ }
    setAccountLink(null);
  }

  const surface = session ? getAppSurface(session.user.role) : null;
  // Signed out (expired, revoked, or never signed in): a held tap must be confirmed on screen after signing in.
  useEffect(() => {
    if (!booting && !session) setWelfareTap((tap) => (tap && tap.sessionLive ? { ...tap, sessionLive: false } : tap));
  }, [booting, session]);
  // Register this phone for the signed-in Guard (Welfare Check reminders, shift notifications) — and, S4-EM-01, for a
  // signed-in company user, so an Emergency at their company reaches this phone when their role is responsible for
  // responding (the server decides who; see the backend's emergency-alert.ts). Web registers nothing.
  const pushUserId = surface === 'guard' || surface === 'company' ? session?.user.id ?? null : null;
  useEffect(() => {
    if (!pushUserId) { setPushState(null); return; }
    let live = true;
    // A rotated token is passed through, so it is registered without fetching it again (a fetch reports it once more).
    const register = (rotated?: DevicePushToken) => registerWelfarePush(rotated).then((state) => { if (live) setPushState(state); });
    void register();
    const unsubscribe = subscribeTokenChanges((token) => { void register(token); });
    return () => { live = false; unsubscribe(); };
  }, [pushUserId]);
  const surfaceLabel = surface === 'admin' ? 'Platform Admin' : surface === 'company' ? 'Company' : surface === 'client' ? 'Client' : surface === 'guard' ? 'Guard' : 'Access Denied';

  return <SafeAreaProvider><AppErrorBoundary onSignOut={session ? handleLogout : undefined}>
    {accountLink ? <SafeAreaView style={styles.safeArea} edges={['top','right','bottom','left']}><StatusBar barStyle="dark-content" backgroundColor={colors.background}/>{accountLink.kind === 'join-company' ? <StaffInvitationScreen link={accountLink} onDone={leaveAccountLink} /> : <AccountLinkScreen link={accountLink} onDone={leaveAccountLink} />}</SafeAreaView>
    : booting || (surface === 'guard' && !guardFontsSettled) ? <SafeAreaView style={styles.safeArea} edges={['top','right','bottom','left']}><StatusBar barStyle="dark-content" backgroundColor={colors.background}/><View style={styles.loadingContainer}><StatePanel title={`Loading ${brand.appName}`} message="Restoring your secure session." tone="info" loading /></View></SafeAreaView>
    : !session ? <SafeAreaView style={styles.safeArea} edges={['top','right','bottom','left']}><StatusBar barStyle="dark-content" backgroundColor={colors.background}/><AuthScreen onLoggedIn={handleLoggedIn} noticeMessage={authNotice} onDismissNotice={() => setAuthNotice(null)} /></SafeAreaView>
    : <SafeAreaView style={styles.safeArea} edges={surface === 'guard' ? GUARD_SAFE_AREA_EDGES : ['top','right','bottom','left']}><StatusBar barStyle="light-content" backgroundColor={colors.primaryNavy}/>{surface === 'guard' ? <SafeAreaView edges={['top']} style={styles.guardStatusBarBackdrop} testID="guard-status-bar-backdrop" /> : null}<View style={styles.screenContainer}>
        {surface !== 'company' && surface !== 'guard' ? <View style={styles.topBar}><View style={styles.brandBlock}><Text style={styles.brandMark}>{brand.shortBrand}</Text><View><Text style={styles.surfaceName}>{surfaceLabel}</Text><Text style={[styles.productLabel, APP_VARIANT === 'uat' ? styles.uatLabel : null]}>{PRODUCT_LABEL}</Text></View></View><Pressable accessibilityRole="button" onPress={handleLogout} style={({ pressed }: { pressed: boolean }) => [styles.logoutButton, pressed && styles.pressed]}><Text style={styles.logoutText}>Log out</Text></Pressable></View> : null}
        {surface === 'guard' && pushState === 'denied' && !pushNoticeDismissed ? <Pressable accessibilityRole="button" accessibilityHint="Dismiss" onPress={() => setPushNoticeDismissed(true)} style={styles.pushNotice}><Text style={styles.pushNoticeText}>Notifications are off, so Welfare Check reminders will not appear. Your Welfare Checks still work in S4. Turn notifications on for S4 in your phone's Settings.  ✕</Text></Pressable> : null}
        {surface === 'guard' && welfareTap ? <View key={welfareTap.intent.key} style={styles.promptHost}><WelfareCheckPrompt intent={welfareTap.intent} sessionLive={welfareTap.sessionLive} onClose={() => setWelfareTap(null)} /></View> : null}
        {surface === 'admin' ? <AdminDashboardScreen /> : surface === 'company' ? <CompanyDashboardScreen user={session.user} onLogout={handleLogout} onAccountDeleted={handleAccountDeleted} /> : surface === 'client' ? <ClientPortalScreen user={session.user} /> : surface === 'guard' ? <GuardDashboardScreen user={session.user} onLogout={handleLogout} onAccountDeleted={handleAccountDeleted} productLabel={PRODUCT_LABEL} productIsUat={APP_VARIANT === 'uat'} /> : <View style={styles.loadingContainer}><StatePanel title="Access denied" message="This account cannot open an S4 workspace. Log out and contact an administrator." tone="error" /></View>}
      </View></SafeAreaView>}
  </AppErrorBoundary></SafeAreaProvider>;
}

// S4-UX-01.2a — a Guard's safe areas. The status bar shows light content, but the top inset used to be painted with the
// light page background, so the clock and icons were white on near-white (Android edge-to-edge and iOS alike). For a
// Guard the top inset is now a navy backdrop that continues into the navy Guard header. The bottom inset is left to
// the Guard tab bar, which already pads itself by insets.bottom; insetting here as well doubled the gap and showed a
// grey strip under the tab bar. Other surfaces keep all four edges, exactly as before.
const GUARD_SAFE_AREA_EDGES: Array<'top' | 'right' | 'bottom' | 'left'> = ['right', 'left'];

const styles = StyleSheet.create({
  guardStatusBarBackdrop: { backgroundColor: guardColors.navy },
  safeArea: { flex: 1, backgroundColor: colors.background, ...(IS_WEB ? { height: '100vh', overflow: 'hidden' } : null) },
  screenContainer: { flex: 1, minHeight: 0, ...(IS_WEB ? { overflow: 'hidden' } : null) },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 62, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.primaryNavy, gap: spacing.md },
  brandBlock: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  brandMark: { color: colors.accentTeal, fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  surfaceName: { color: colors.textOnBrand, ...typography.label },
  productLabel: { color: colors.border, ...typography.caption },
  uatLabel: { color: '#FBBF24', fontWeight: '800' },
  logoutButton: { minHeight: control.minTouchTarget, justifyContent: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.primaryNavySoft, paddingHorizontal: spacing.md },
  logoutText: { color: colors.textOnBrand, ...typography.label },
  pressed: { opacity: 0.8 },
  promptHost: { position: 'absolute', width: 0, height: 0 },
  pushNotice: { backgroundColor: colors.warningSurface, borderBottomWidth: 1, borderBottomColor: colors.warningBorder, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  pushNoticeText: { color: colors.textPrimary, ...typography.caption },
});
