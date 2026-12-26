import Constants from 'expo-constants';
import { isUatBuild, resolveApiBaseUrl, resolveUatApiBaseUrl } from './api-base-url';
import type { TimesheetHistoryItem } from './timesheetReview';
import type { CompanyTeam, TeamInvitation, TeamRole } from '../components/company/companyTeam';
import type { AdminVerificationCompany, CompanyVerificationRecord, CompanyVerificationStatus, VerificationHistoryEntry } from '../navigation/company-verification';
import type { AdminMfaChallenge, AdminMfaEnrollmentRequired, AdminMfaEnrolmentSetup, AdminMfaStatus } from '../navigation/admin-mfa';
import {
  Attachment,
  AuditLog,
  AttendanceEvent,
  Assignment,
  AvailabilityOverridePayload,
  AvailabilityRulePayload,
  AuthSession,
  AuthUser,
  CompanyGuard,
  CompanyGuardInvitation,
  CompanyGuardInvitationCreated,
  CreateCompanyGuardInvitationPayload,
  GuardCompanyMembership,
  GuardInvitationAccepted,
  GuardInvitationPreview,
  GuardComplianceSummary,
  GuardDocument,
  GuardDocumentPayload,
  GuardDocumentUpload,
  GuardDocumentAccess,
  GuardDocumentUploadCompany,
  CompanyScreeningOutcome,
  ComplianceRecord,
  ComplianceRecordPayload,
  ComplianceCheck,
  RecordComplianceCheckPayload,
  CoverageShiftRow,
  ShiftOperationsRow,
  OperationsReportSheet,
  CoverageSiteRow,
  ContractPricingRule,
  ContractPricingRulePayload,
  CompanyProfile,
  Client,
  ClientPortalDashboard,
  ClientPortalIncident,
  ClientPortalInvoiceSummary,
  ClientPortalServiceRecord,
  ClientPortalSite,
  ClientPortalWelfareRow,
  CreateInvoiceBatchPayload,
  CreatePayrollBatchPayload,
  CreateClientPayload,
  CreateIncidentPayload,
  CreateJobApplicationPayload,
  CreateJobPayload,
  CreateShiftPayload,
  GuardProfile,
  GuardScreening,
  ScreeningQueueFilter,
  ScreeningQueueResponse,
  HireApplicationPayload,
  Incident,
  IncidentAnalyticsReport,
  Job,
  JobApplication,
  InvoiceBatch,
  InvoiceDocument,
  InvoiceSuggestion,
  MarginReport,
  ReviewJobApplicationPayload,
  DailyLog,
  WelfareConfirmResult,
  WelfareHelpResult,
  EligibleGuardRow,
  FinanceReceivablesResponse,
  FinanceReconciliationResponse,
  FinanceSummaryResponse,
  GuardAvailabilityOverride,
  GuardAvailabilityRule,
  GuardLeave,
  GuardLeavePayload,
  Notification,
  PayrollBatch,
  PayrollSuggestion,
  PayRuleConfig,
  PayRuleConfigPayload,
  RecordInvoicePaymentPayload,
  RegisterPayload,
  SafetyAlert,
  SiteRiskReport,
  Site,
  Shift,
  ShiftAmendment,
  ShiftAmendmentAssessment,
  ShiftAmendmentList,
  ShiftAmendmentStaffDirectory,
  ShiftPolicy,
  AttendanceCorrectionResult,
  AttendanceHistory,
  ManualAttendanceCapabilities,
  ManualAttendancePayload,
  ManualAttendanceResult,
  VerbalContactMethod,
  Timesheet,
  UpdateCompanyPayload,
  UpdateClientPayload,
  UpdateGuardPayload,
  UpdateShiftPayload,
  UpdateSitePayload,
  UpdateTimesheetPayrollPayload,
  UpdateTimesheetPayload,
  WelfareAnalyticsReport,
  RecordAttendancePayload,
  CreateSitePayload,
  CreateSafetyAlertPayload,
  CreateDailyLogPayload,
  GuardPersonnelIdentity,
  PersonnelRevealResponse,
  GuardDrivingTransport,
  DrivingLicenceRevealResponse,
  UpdateDrivingTransportPayload,
  GuardEmergencyContact,
  UpdateEmergencyContactPayload,
  GuardEmploymentRecord,
  GuardBankDetailsSummary,
  GuardBankDetailsReveal,
  CompanyGuardBankSummary,
  UpdateBankDetailsPayload,
  GuardPayrollAdminSummary,
  CompanyGuardPayrollRecord,
  UpsertPayrollAdminPayload,
  CompanyGuardEmploymentSummary,
  ClientWeeklyApprovalSummary,
  ClientWeeklyApprovalDetail,
  CreateWeeklyApprovalPayload,
  ClientDisputeItem,
  CompanyApprovalDetail,
  EligibleTimesheetRow,
  RotaWeekResponse,
  RotaSlotDetail,
  RotaSlotSummary,
  RotaCreatePayload,
  RotaUpdateMetadataPayload,
  RotaAssignMultipleResult,
} from '../types/models';
import type {
  PatrolCheckpoint,
  PatrolCheckpointInput,
  PatrolCheckpointLabel,
  PatrolConfigurationWarning,
  PatrolEffectivePolicy,
  PatrolEvidence,
  PatrolEvidenceAccessPurpose,
  PatrolEvidenceThumbnailPage,
  PatrolEvidencePatrols,
  PatrolEvidenceTree,
  PatrolSiteSetup,
  PatrolSiteSetupInput,
  PatrolException,
  PatrolExport,
  PatrolExportInput,
  PatrolHold,
  PatrolHoldInput,
  PatrolOverview,
  PatrolPolicies,
  PatrolPolicyUpdate,
  PatrolRecoveryGrant,
  PatrolRecoveryGrantInput,
  PatrolRoute,
  PatrolRouteInput,
  PatrolRunDetail,
  PatrolRunsPage,
  PatrolRunsQuery,
  PatrolSchedule,
  PatrolScheduleInput,
  PatrolSignedLink,
  PatrolStorageUsage,
  PatrolWindowsDay,
  PatrolMonitorSite,
  PatrolMonitorSummary,
  PatrolInvestigation,
  PatrolOperationsAttention,
  GuardEvidenceUploadIntent,
  GuardPatrolPlan,
  GuardPatrolRun,
  PatrolRun,
  PatrolVisit,
} from '../types/patrols';

const hasBrowserWindow =
  typeof window !== 'undefined' &&
  typeof window.location !== 'undefined' &&
  typeof window.location.hostname === 'string';
const configuredApiUrl = Constants.expoConfig?.extra?.apiBaseUrl as string | undefined;
// The UAT app fails closed: staging or nothing. It never reaches resolveApiBaseUrl and its live-API fallback, so a UAT
// build with missing or wrong API configuration sends no request anywhere and says why instead.
const uatApi = isUatBuild({
  appVariant: Constants.expoConfig?.extra?.appVariant,
  buildLabel: process.env.EXPO_PUBLIC_BUILD_LABEL,
  androidPackage: Constants.expoConfig?.android?.package,
  iosBundleIdentifier: Constants.expoConfig?.ios?.bundleIdentifier,
})
  ? resolveUatApiBaseUrl({ environmentUrl: process.env.EXPO_PUBLIC_API_URL, configuredUrl: configuredApiUrl })
  : null;
const API_BASE_URL = uatApi
  ? uatApi.ok
    ? uatApi.url
    : ''
  : resolveApiBaseUrl({
      environmentUrl: process.env.EXPO_PUBLIC_API_URL,
      configuredUrl: configuredApiUrl,
      webHostname: hasBrowserWindow ? window.location.hostname : undefined,
    });
const API_CONFIGURATION_ERROR = uatApi && !uatApi.ok ? uatApi.reason : null;

/** Every request URL comes from here, so a refused UAT configuration can never produce one. */
function apiUrl(path: string): string {
  if (API_CONFIGURATION_ERROR) throw new NetworkError(API_CONFIGURATION_ERROR);
  return `${API_BASE_URL}${path}`;
}
let accessToken: string | null = null;
/** Renewable session token. Mirrored into SecureStore by the persister below; never on web. */
let refreshToken: string | null = null;
/** Shared by all concurrent 401s so only one /auth/refresh is ever in flight. */
/**
 * renewed: a new session was issued. rejected: the server refused this session (it is over).
 * unavailable: the server could not answer (5xx, 429, unreachable) — that says nothing about the session.
 */
type RefreshOutcome = 'renewed' | 'rejected' | 'unavailable';
let inFlightRefresh: Promise<RefreshOutcome> | null = null;
let refreshPersist:
  | ((session: { user: AuthUser; refreshToken: string }) => Promise<void>)
  | null = null;
let unauthorizedHandler: ((message: string) => void | Promise<void>) | null = null;

/**
 * Web portal only (see services/crossTabAuth): browser tabs share one stored session, so a renewal must be serialised
 * across tabs and must never present a refresh token another tab has already rotated — the server rightly treats that as
 * token theft and revokes the whole session. Null on native, where the single-flight below is all that is needed.
 */
export interface RefreshCoordination {
  /** Runs `task` while holding the cross-tab renewal lock; `contended` when another tab held it first. */
  runExclusive<T>(task: (contended: boolean) => Promise<T>): Promise<T>;
  /** The stored session's refresh token; null when there is no stored session (signed out elsewhere); undefined if unknown. */
  readSharedRefreshToken(): string | null | undefined;
  /** True for a token this tab knows was already rotated or refused: it must never be presented. */
  isSpent(refreshToken: string): boolean;
  /** An access token another tab minted for `refreshToken` (never `exclude`), waiting up to `waitMs` for it to arrive. */
  awaitAccessToken(refreshToken: string, options: { exclude?: string | null; waitMs: number }): Promise<string | null>;
  /** The session another tab rotated `refreshToken` into, waiting up to `waitMs` for word of it; null if none. */
  awaitSuccessor(refreshToken: string, waitMs: number): Promise<{ refreshToken: string; accessToken: string } | null>;
  /** Tells the other tabs this tab rotated `previous` into `refreshToken`. Called after the rotation was persisted. */
  announceRotation(rotation: { previous: string; refreshToken: string; accessToken: string }): void;
  /** The server refused `refreshToken`: drop it from the shared store (if still there) before the lock is released. */
  sessionEnded(refreshToken: string): void;
}
let refreshCoordination: RefreshCoordination | null = null;

export function setRefreshCoordination(coordination: RefreshCoordination | null) {
  refreshCoordination = coordination;
}

/**
 * Another tab rotated the shared session: hold its successor from now on, so this tab never presents the token it
 * replaced. The access token is taken only when that tab handed one over; otherwise this tab's own stays in use.
 */
export function adoptSharedSession(session: { refreshToken: string; accessToken?: string }) {
  refreshToken = session.refreshToken;
  if (session.accessToken) accessToken = session.accessToken;
}

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, statusText: string, body: unknown) {
    const detail =
      typeof body === 'string'
        ? body
        : body && typeof body === 'object'
          ? JSON.stringify(body)
          : '';
    super(`${status} ${statusText}${detail ? ` - ${detail}` : ''}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export function setUnauthorizedHandler(handler: ((message: string) => void | Promise<void>) | null) {
  unauthorizedHandler = handler;
}

/**
 * S4-CV-01: every 403 COMPANY_NOT_APPROVED refusal, wherever it happens, is announced here so the company portal can
 * refresh its verification banner. The request still fails exactly as before; listeners only observe it.
 */
export const COMPANY_NOT_APPROVED_CODE = 'COMPANY_NOT_APPROVED';

/** True for the backend's 403 COMPANY_NOT_APPROVED refusal (an ApiError body or the body itself). */
export function isCompanyNotApprovedBody(body: unknown): body is { code: string; verificationStatus?: string; message?: string; capability?: string } {
  return !!body && typeof body === 'object' && (body as { code?: unknown }).code === COMPANY_NOT_APPROVED_CODE;
}

/**
 * The words for a refused action, the same wherever it happens: the backend's own message (which names the state and
 * what to do), or a fallback by state if it is missing.
 */
export function companyNotApprovedMessage(body: { verificationStatus?: string; message?: string } | null | undefined): string {
  if (body?.message && body.message.trim()) return body.message;
  switch (body?.verificationStatus) {
    case 'pending_verification': return 'Your company is awaiting verification by S4. This action becomes available once S4 has approved your company.';
    case 'rejected': return 'Your company was not approved by S4, so this action is not available. See the verification notice at the top of the page.';
    case 'suspended': return 'Your company has been suspended by S4, so this action is not available. Safety alerts and existing work continue.';
    default: return 'Your company is not approved by S4 for this action.';
  }
}

type CompanyNotApprovedListener = (refusal: { verificationStatus?: string; message?: string; capability?: string }) => void;
const companyNotApprovedListeners = new Set<CompanyNotApprovedListener>();
export function onCompanyNotApproved(listener: CompanyNotApprovedListener): () => void {
  companyNotApprovedListeners.add(listener);
  return () => { companyNotApprovedListeners.delete(listener); };
}
function announceCompanyNotApproved(body: unknown) {
  if (!isCompanyNotApprovedBody(body)) return;
  for (const listener of [...companyNotApprovedListeners]) {
    try { listener({ verificationStatus: body.verificationStatus, message: body.message, capability: body.capability }); } catch { /* a listener never breaks the request */ }
  }
}

async function parseResponseBody(response: Response) {
  const contentType = response.headers.get('content-type') || '';
  const raw = await response.text();

  if (!raw) {
    return null;
  }

  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  return raw;
}

function normalizeSession(session: AuthSession | { accessToken: string; user: AuthSession['user'] }): AuthSession {
  return {
    accessToken: session.accessToken,
    user: session.user,
  };
}

async function request<T>(path: string, options?: RequestInit, retried = false): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Captured before the call: clearing the in-memory token on a failed renewal must not stop the
  // next 401 from reaching the handler. `couldRenew` covers the cold-start case, where there is
  // no access token at all yet — the stored refresh token is what mints the first one.
  const sentAccessToken = accessToken;
  const sentWithToken = !!accessToken;
  const couldRenew = !!refreshToken;
  // A caller-supplied Authorization (only the Platform Admin enrolment token, before any session exists) is kept.
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const url = apiUrl(path);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      // headers last: it already folds in options.headers via the constructor, and spreading
      // options after it would drop the Authorization header we just set.
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new NetworkError('Request timed out. Check your connection and try again.');
    }
    // Only TypeError signals a genuine transport/network failure (React Native throws
    // TypeError: "Network request failed" on connectivity loss). Re-throw other errors
    // (e.g. semantic errors from fetch interceptors) so their message reaches the caller.
    if (!(error instanceof TypeError)) {
      throw error;
    }
    throw new NetworkError(
      error.message
        ? `Unable to reach the live API at ${API_BASE_URL}. ${error.message}`
        : `Unable to reach the live API at ${API_BASE_URL}.`,
    );
  } finally {
    clearTimeout(timeout);
  }

  const body = await parseResponseBody(response);

  if (!response.ok) {
    const isAuthEndpoint =
      path.startsWith('/auth/login') ||
      path.startsWith('/auth/mfa/verify') ||
      path.startsWith('/auth/register') ||
      path.startsWith('/auth/refresh');

    if (response.status === 401 && (sentWithToken || couldRenew) && !isAuthEndpoint) {
      // The access token has almost certainly just expired. Try to renew once — all concurrent
      // 401s share the same attempt — and replay this request exactly once. `retried` makes a
      // refresh loop impossible: a second 401 falls straight through to the handler below.
      const outcome: RefreshOutcome = retried ? 'rejected' : await refreshAccessToken(sentAccessToken);
      if (outcome === 'renewed') {
        return request<T>(path, options, true);
      }

      // The service could not renew the session right now (overloaded, restarting, unreachable).
      // That is not the session ending: keep it, so the next attempt can renew it, and report a
      // temporary failure instead of sending the person back to Login while the service recovers.
      if (outcome === 'unavailable') {
        throw new ApiError(503, 'Service Unavailable', {
          message: 'S4 is temporarily unavailable, so your session could not be renewed. You are still signed in — please try again shortly.',
        });
      }

      // Renewal is genuinely not possible: expired, revoked, reused, or no refresh token at all
      // (a pre-v1.0.4 session). Clear local auth state and hand over to Login.
      accessToken = null;
      refreshToken = null;
      if (unauthorizedHandler) {
        await unauthorizedHandler('Your session expired. Please sign in again.');
      }
    }

    if (response.status === 403) announceCompanyNotApproved(body);
    throw new ApiError(response.status, response.statusText, body);
  }

  return body as T;
}

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export function formatApiErrorMessage(error: unknown, fallbackMessage: string) {
  if (error instanceof NetworkError) {
    return 'The live backend is unreachable right now. Check internet access and server health, then retry.';
  }

  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Sign-in failed. Check your email and password, or contact support if access is restricted.';
    }

    if (error.status === 403) {
      // S4-CV-01: a refusal because the company is not approved always reads the same, wherever it happens.
      if (isCompanyNotApprovedBody(error.body)) {
        return companyNotApprovedMessage(error.body);
      }

      if (typeof error.body === 'string' && error.body.trim()) {
        return error.body;
      }

      if (error.body && typeof error.body === 'object') {
        const body = error.body as { message?: unknown; error?: unknown };
        if (typeof body.message === 'string' && body.message.trim()) {
          return body.message;
        }
        if (Array.isArray(body.message) && body.message.length > 0) {
          return body.message.join(', ');
        }
      }

      return 'You are not allowed to perform this action.';
    }

    if (typeof error.body === 'string' && error.body.trim()) {
      return error.body;
    }

    if (error.body && typeof error.body === 'object') {
      const body = error.body as { message?: unknown; error?: unknown };
      if (typeof body.message === 'string' && body.message.trim()) {
        return body.message;
      }
      if (Array.isArray(body.message) && body.message.length > 0) {
        return body.message.join(', ');
      }
      if (typeof body.error === 'string' && body.error.trim()) {
        return body.error;
      }
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallbackMessage;
}

/** A Platform Admin's password was right but a second step is needed: no session has been issued. */
export type LoginSecondStep = AdminMfaChallenge | AdminMfaEnrollmentRequired;

function isLoginSecondStep(body: unknown): body is LoginSecondStep {
  const b = body as { mfaRequired?: unknown; mfaEnrollmentRequired?: unknown } | null;
  return !!b && typeof b === 'object' && (b.mfaRequired === true || b.mfaEnrollmentRequired === true);
}

/** Holds a session the server just issued (sign-in, two-step sign-in, or enrolment), exactly as login always has. */
function adoptSession(session: AuthSession) {
  const normalizedSession = normalizeSession(session);
  accessToken = normalizedSession.accessToken;
  refreshToken = session.refreshToken ?? null;
  return { ...normalizedSession, refreshToken: refreshToken ?? undefined };
}

export async function login(email: string, password: string): Promise<AuthSession | LoginSecondStep> {
  const session = await request<AuthSession | LoginSecondStep>('/auth/login', {
    method: 'POST',
    // A header, not a body field: the backend validates bodies with forbidNonWhitelisted, so an
    // unknown property would make an older deployment reject the login with 400. A header lets a
    // new app run against an old backend — it just gets today's response and no refresh token.
    headers: { 'x-s4-client': 'mobile' },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  // Platform Admin two-step verification: nothing is signed in yet; the caller asks for the code (or enrolment).
  if (isLoginSecondStep(session)) return session;
  return adoptSession(session);
}

// ─── Platform Admin two-step verification ───────────────────────────────────

/** Second step of a Platform Admin sign-in: the challenge from login plus the authenticator code. */
export async function verifyAdminMfa(challengeToken: string, code: string) {
  const session = await request<AuthSession>('/auth/mfa/verify', {
    method: 'POST',
    headers: { 'x-s4-client': 'mobile' },
    body: JSON.stringify({ challengeToken, code }),
  });
  return adoptSession(session);
}

/** The enrolment token (from a sign-in that must enrol first) as the bearer, or the current session when absent. */
function enrolmentHeaders(enrollmentToken?: string): Record<string, string> {
  return enrollmentToken ? { Authorization: `Bearer ${enrollmentToken}` } : {};
}

export function getAdminMfaStatus(enrollmentToken?: string) {
  return request<AdminMfaStatus>('/auth/mfa/status', { headers: enrolmentHeaders(enrollmentToken) });
}

export function startAdminMfaEnrolment(enrollmentToken?: string) {
  return request<AdminMfaEnrolmentSetup>('/auth/mfa/totp/enrol', { method: 'POST', headers: enrolmentHeaders(enrollmentToken) });
}

/**
 * Confirm enrolment with a code. The server ends every earlier session of this admin and returns a fresh two-step one,
 * which replaces the current one here and, when renewable, is persisted at once (the old refresh token is dead).
 */
export async function confirmAdminMfaEnrolment(code: string, enrollmentToken?: string) {
  const session = await request<AuthSession>('/auth/mfa/totp/confirm', {
    method: 'POST',
    headers: { 'x-s4-client': 'mobile', ...enrolmentHeaders(enrollmentToken) },
    body: JSON.stringify({ code }),
  });
  const adopted = adoptSession(session);
  if (!enrollmentToken && adopted.refreshToken) await refreshPersist?.({ user: adopted.user, refreshToken: adopted.refreshToken });
  return adopted;
}

export function disableAdminMfa(code: string) {
  return request<{ enrolled: false }>('/auth/mfa/totp/disable', { method: 'POST', body: JSON.stringify({ code }) });
}

export async function clientLogin(email: string, password: string) {
  const session = await request<AuthSession>('/auth/client-login', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), password }),
  });

  const normalizedSession = normalizeSession(session);
  accessToken = normalizedSession.accessToken;
  return normalizedSession;
}

/** A new account must verify its email address before it can sign in, so registration yields no session. */
export interface RegistrationPending {
  verificationRequired: true;
  email: string;
  message: string;
}

export async function register(payload: RegisterPayload): Promise<AuthSession | RegistrationPending> {
  const result = await request<AuthSession | RegistrationPending>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ ...payload, email: payload.email.trim() }),
  });

  if (isRegistrationPending(result)) return result;

  // A backend from before email verification still answers with a session.
  const normalizedSession = normalizeSession(result as AuthSession);
  accessToken = normalizedSession.accessToken;
  return normalizedSession;
}

export function isRegistrationPending(value: unknown): value is RegistrationPending {
  return !!value && typeof value === 'object' && (value as { verificationRequired?: unknown }).verificationRequired === true;
}

/** True when sign-in was refused only because the email address is not verified yet. */
export function isEmailVerificationRequired(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 403) return false;
  const body = error.body as { code?: unknown; message?: unknown } | null;
  return !!body && typeof body === 'object' && (body.code === 'EMAIL_VERIFICATION_REQUIRED');
}

// ── Account recovery (unauthenticated) ─────────────────────────────────────────────────────────────
//
// Tokens travel in request bodies only, never in a URL the app builds, so they cannot land in request
// logs or browser history from here.

export interface AccountMessage {
  message: string;
}

export function requestPasswordReset(email: string) {
  return request<AccountMessage & { accepted: boolean }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim() }),
  });
}

export function resetPassword(token: string, newPassword: string) {
  return request<AccountMessage & { passwordReset: boolean }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}

export function verifyEmailAddress(token: string) {
  return request<AccountMessage & { emailVerified: boolean }>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export function confirmEmailChange(token: string) {
  return request<AccountMessage & { emailChanged: boolean }>('/auth/confirm-email-change', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export function resendVerificationEmail(email: string) {
  return request<AccountMessage & { accepted: boolean }>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim() }),
  });
}

// ── Account deletion (authenticated) ───────────────────────────────────────────────────────────────

export interface AccountDeletionStatus {
  deletionRequestedAt: string | null;
  deletionCompletedAt: string | null;
  selfServiceAvailable: boolean;
  blocker: 'platform_admin' | 'company_owner' | 'client_portal' | null;
  blockerMessage: string | null;
}

export function getAccountDeletionStatus() {
  return request<AccountDeletionStatus>('/account/deletion');
}

/** Records the request. A client portal login uses the same call; S4 completes it from the admin queue. */
export function requestAccountDeletion() {
  return request<AccountDeletionStatus>('/account/deletion/request', { method: 'POST', body: '{}' });
}

export function confirmAccountDeletion(password: string) {
  return request<{ deleted: boolean; deletionCompletedAt: string; message: string }>('/account/deletion/confirm', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

// ── Account deletion requests (Platform Admin) ─────────────────────────────────────────────────────

export type DeletionRequestAccountType = 'guard' | 'company_owner' | 'company_member' | 'platform_admin' | 'client_user' | 'client_portal';

export interface AdminDeletionRequest {
  kind: 'user' | 'client_portal_user';
  id: number;
  email: string;
  name: string | null;
  role: string;
  accountType: DeletionRequestAccountType;
  requestedAt: string;
  requestedBy: 'self' | 'admin';
  companies: Array<{ id: number; name: string; verificationStatus: string; closed: boolean; shiftsInProgress: number; futureShifts: number }>;
  client: { id: number; name: string; companyId: number | null; companyName: string | null } | null;
  blockedCode: string | null;
  blockedReason: string | null;
}

/** One owned company in the pre-completion summary: ids and counts only. */
export interface AdminDeletionCompanySummary {
  companyId: number;
  verificationStatus: string;
  closed: boolean;
  shiftsInProgress: number;
  futureShifts: number;
  timesheetsAwaitingApproval: number;
  approvedTimesheetsNotPaid: number;
  invoiceBatchesNotPaid: number;
  payrollBatchesNotPaid: number;
  clientWeeklyApprovalsOpen: number;
  clientShiftDisputesOpen: number;
}

export interface AdminDeletionPreview {
  kind: 'user';
  userId: number;
  accountType: DeletionRequestAccountType;
  requestedVia: 'in_app' | 'admin_recorded';
  identityConfirmationRequired: boolean;
  companies: AdminDeletionCompanySummary[];
  blockedCode: string | null;
  canComplete: boolean;
}

export type DeletionVerificationMethod = 'request_from_registered_email' | 'confirmed_in_app_by_user' | 'other_verified';

export interface AdminDeletionCompletion {
  deleted: boolean;
  kind: 'user' | 'client_portal_user';
  id: number;
  accountType: DeletionRequestAccountType;
  deletionCompletedAt: string;
  ownedCompanyIds: number[];
}

export function listAccountDeletionRequests() {
  return request<AdminDeletionRequest[]>('/admin/account-deletion-requests');
}

export type EmailCorrectionVerificationMethod = 'sia_licence_and_identity' | 'phone_and_identity' | 'in_person' | 'other_verified';

export interface GuardEmailCorrectionRecord {
  id: number;
  userId: number;
  guardId: number;
  currentEmail: string;
  replacementEmail: string;
  verificationMethod: string;
  identityConfirmed: boolean;
  reason: string;
  status: string;
  initiatedByAdminId: number;
  expiresAt: string;
  completedAt: string | null;
  createdAt: string;
  isEmailVerified: boolean;
  siaLicenseNumber: string;
  fullName: string;
}

export interface GuardEmailCorrectionLookup {
  userId: number;
  guardId: number;
  fullName: string;
  email: string;
  siaLicenseNumber: string;
  isEmailVerified: boolean;
  emailVerificationRequired: boolean;
  status: string;
  pendingCorrection: GuardEmailCorrectionRecord | null;
}

export function listGuardEmailCorrections() {
  return request<GuardEmailCorrectionRecord[]>('/admin/guard-email-corrections');
}

export function lookupGuardForEmailCorrection(q: string) {
  return request<GuardEmailCorrectionLookup[]>(`/admin/guard-email-corrections/lookup?q=${encodeURIComponent(q.trim())}`);
}

export function initiateGuardEmailCorrection(payload: {
  userId: number;
  guardId: number;
  replacementEmail: string;
  verificationMethod: EmailCorrectionVerificationMethod;
  identityConfirmed: true;
  reason: string;
}) {
  return request<GuardEmailCorrectionRecord>('/admin/guard-email-corrections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** The read-only summary shown before completing a user's request. */
export function getAccountDeletionPreview(userId: number) {
  return request<AdminDeletionPreview>(`/admin/account-deletion-requests/users/${userId}/preview`);
}

/** Record a deletion request received by email, for the account registered with `email`, with how it was verified. */
export function recordAccountDeletionRequest(email: string, verificationMethod: DeletionVerificationMethod, verificationNote: string) {
  return request<{ alreadyRequested: boolean; request: AdminDeletionRequest }>('/admin/account-deletion-requests', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), verificationMethod, verificationNote: verificationNote.trim() }),
  });
}

/** Complete a request. identityConfirmed is required (true) for a request recorded from an email. */
export function completeAccountDeletionRequest(kind: AdminDeletionRequest['kind'], id: number, options: { identityConfirmed?: boolean } = {}) {
  const path = kind === 'client_portal_user' ? 'client-portal-users' : 'users';
  const body = options.identityConfirmed ? { identityConfirmed: true } : {};
  return request<AdminDeletionCompletion>(`/admin/account-deletion-requests/${path}/${id}/complete`, { method: 'POST', body: JSON.stringify(body) });
}

/**
 * Drop local auth state without calling the server. Used after account deletion, when every session
 * has already been revoked server-side and a logout call would only bounce off a 401.
 */
export function clearLocalSession() {
  accessToken = null;
  refreshToken = null;
  inFlightRefresh = null;
}

export function restoreSession(session: { accessToken?: string; refreshToken?: string }) {
  accessToken = session.accessToken ?? null;
  refreshToken = session.refreshToken ?? null;
}

/**
 * Exchange the stored refresh token for a fresh access token, rotating the refresh token.
 *
 * Single-flight: every caller that hits a 401 at the same moment awaits the same promise, so a
 * burst of concurrent requests produces exactly one /auth/refresh call. Without this, each
 * request would rotate the token independently and all but one would then be presenting a
 * rotated token — which the server correctly treats as theft and revokes the whole family.
 */
async function refreshAccessToken(sentAccessToken?: string | null): Promise<RefreshOutcome> {
  if (!refreshToken) return 'rejected';
  if (inFlightRefresh) return inFlightRefresh;

  const presented = refreshToken;
  const coordination = refreshCoordination;
  if (!coordination) {
    // Native (and any context without cross-tab coordination): exactly the single-flight renewal it always was.
    inFlightRefresh = (async () => {
      try {
        return await exchangeRefreshToken(presented, null);
      } finally {
        inFlightRefresh = null;
      }
    })();
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      return await coordination.runExclusive(async (contended) => {
        // Under the cross-tab lock. Another tab may have rotated the shared session while this one waited (or before
        // this tab heard about it): present only the current token. The one it replaced is already dead server-side,
        // and presenting it again is exactly what reuse detection exists to catch.
        const shared = coordination.readSharedRefreshToken();
        if (shared === null) return 'rejected'; // signed out in another tab: the session is over here too
        let current = shared ?? refreshToken;
        if (!current) return 'rejected';
        if (contended && current === presented) {
          // The tab that held the lock may have rotated this very token; word of it (storage write, broadcast) can trail
          // the lock's release by a moment. Wait briefly for it rather than risk presenting a rotated token.
          const successor = await coordination.awaitSuccessor(current, 300);
          if (successor) {
            refreshToken = successor.refreshToken;
            accessToken = successor.accessToken;
            return 'renewed';
          }
          const again = coordination.readSharedRefreshToken();
          if (again === null) return 'rejected';
          if (again) current = again;
        }
        // Known spent (rotated or refused elsewhere) with no successor known yet: never present it. Keep the session; the
        // other tab's word arrives and the next attempt renews with the current token.
        if (coordination.isSpent(current)) return 'unavailable';
        const rotatedElsewhere = current !== presented;
        if (rotatedElsewhere) refreshToken = current;
        // The tab that rotated it hands over the access token it was issued with, so this tab needs no renewal of its own.
        const handed = await coordination.awaitAccessToken(current, { exclude: sentAccessToken, waitMs: rotatedElsewhere ? 1_500 : 0 });
        if (handed) {
          accessToken = handed;
          return 'renewed';
        }
        const outcome = await exchangeRefreshToken(current, coordination);
        // Refused: the session is over for every tab. Clear the shared copy while still holding the lock, so a tab
        // waiting for it finds no session instead of presenting the refused token a second time.
        if (outcome === 'rejected') coordination.sessionEnded(current);
        return outcome;
      });
    } catch {
      // The lock could not be taken. Not an auth failure: keep the session for a later attempt.
      return 'unavailable';
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

/** One POST /auth/refresh presenting `presented`, adopting and persisting the rotated session it returns. */
async function exchangeRefreshToken(presented: string, coordination: RefreshCoordination | null): Promise<RefreshOutcome> {
  // The same 30 s limit as every other request. Without it a stalled renewal left every request waiting on it (each
  // 401 retry shares this promise) hanging for good; a timeout is the service being unavailable, not the session ending.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(apiUrl('/auth/refresh'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: presented }),
      signal: controller.signal,
    });
    if (!response.ok) {
      // Only a refusal ends the session. A server error or rate limit is the service, not the session.
      return response.status >= 500 || response.status === 429 ? 'unavailable' : 'rejected';
    }

    const body = (await response.json()) as AuthSession;
    if (!body?.accessToken || !body?.refreshToken) return 'rejected';

    accessToken = body.accessToken;
    refreshToken = body.refreshToken;
    // Persist the rotated token immediately: the presented one is already dead server-side, so
    // losing the successor here would strand the device.
    await refreshPersist?.({ user: body.user, refreshToken: body.refreshToken });
    // Web: only now, with the successor stored, tell the other tabs (still under the cross-tab lock).
    coordination?.announceRotation({ previous: presented, refreshToken: body.refreshToken, accessToken: body.accessToken });
    return 'renewed';
  } catch {
    // Offline or unreachable — not an auth failure. Keep the token so a later attempt can work.
    return 'unavailable';
  } finally {
    clearTimeout(timeout);
  }
}

export function setRefreshPersister(
  persist: ((session: { user: AuthUser; refreshToken: string }) => Promise<void>) | null,
) {
  refreshPersist = persist;
}

export function getRefreshToken() {
  return refreshToken;
}

/**
 * Fetch the current user's profile with fresh effective company permissions
 * from GET /auth/me. Call after restoreSession() on app bootstrap so stale
 * cached permissions are replaced with the live server state.
 */
export function fetchCurrentUser(): Promise<AuthUser> {
  return request<AuthUser>('/auth/me');
}

/**
 * Revoke the renewable session server-side, then drop local auth state.
 *
 * The local clear happens in `finally` so a logout with no signal still signs the Guard out of
 * this device — the session then simply expires on its own schedule server-side.
 */
export async function logout() {
  // Web: another tab may have rotated the shared session since this tab last heard; revoking a rotated token is a
  // silent no-op server-side, so present the stored (current) one to actually end the session.
  const shared = refreshCoordination?.readSharedRefreshToken();
  const presented = typeof shared === 'string' && refreshToken ? shared : refreshToken;
  try {
    if (presented && accessToken) {
      await request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: presented }),
      });
    }
  } catch {
    // Offline, or the session was already dead. Either way the local clear below is what matters.
  } finally {
    accessToken = null;
    refreshToken = null;
    inFlightRefresh = null;
  }
}

export function listCompanies() {
  return request<CompanyProfile[]>('/companies');
}

// ─── S4-CV-01 company verification ──────────────────────────────────────────
export interface OwnCompanyVerification {
  verificationStatus: CompanyVerificationStatus;
  verificationNote: string | null;
  verificationDecidedAt: string | null;
}

/** Platform Admin: every company's verification, or one state's. */
export function listCompanyVerification(status?: CompanyVerificationStatus) {
  return request<AdminVerificationCompany[]>(`/admin/companies/verification${status ? `?status=${encodeURIComponent(status)}` : ''}`);
}

export function getCompanyVerification(companyId: number) {
  return request<AdminVerificationCompany>(`/admin/companies/${companyId}/verification`);
}

export function getCompanyVerificationHistory(companyId: number) {
  return request<VerificationHistoryEntry[]>(`/admin/companies/${companyId}/verification/history`);
}

/** Platform Admin decision. A reason is required to reject or suspend (the company is shown it). */
export function decideCompanyVerification(companyId: number, status: CompanyVerificationStatus, reason?: string) {
  const trimmed = reason?.trim();
  return request<AdminVerificationCompany>(`/admin/companies/${companyId}/verification`, {
    method: 'PUT',
    body: JSON.stringify(trimmed ? { status, reason: trimmed } : { status }),
  });
}

/** Platform Admin: save the structured verification checklist. Approval is a separate decision. */
export function saveCompanyVerificationEvidence(companyId: number, evidence: CompanyVerificationRecord) {
  return request<AdminVerificationCompany>(`/admin/companies/${companyId}/verification/evidence`, {
    method: 'PUT',
    body: JSON.stringify(evidence),
  });
}

/** The signed-in company user's own company verification. */
export function getMyCompanyVerification() {
  return request<OwnCompanyVerification>('/companies/me/verification');
}

/** A rejected company asks S4 to look again (owner / admin). */
export function requestCompanyReconsideration(message?: string) {
  const trimmed = message?.trim();
  return request<OwnCompanyVerification>('/companies/me/verification/reconsideration', {
    method: 'POST',
    body: JSON.stringify(trimmed ? { message: trimmed } : {}),
  });
}

export function getMyCompany() {
  return request<CompanyProfile>('/companies/me');
}

export function updateMyCompany(payload: UpdateCompanyPayload) {
  return request<CompanyProfile>('/companies/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export type AdminGuardListFilter = 'all' | 'unverified_email' | 'incomplete_profile' | 'pending' | 'active' | 'suspended';

export type AdminOverviewGuardCounts = {
  total: number;
  emailVerified: number;
  emailUnverified: number;
  active: number;
  suspended: number;
  rejected: number;
  pendingApproval: number;
  incompleteProfiles: number;
};

export type AdminOverviewCompanyCounts = {
  total: number;
  pendingVerification: number;
  approved: number;
  rejected: number;
  suspended: number;
  onboarding: number;
};

export type AdminOverviewQueueCounts = {
  companyVerificationOutstanding: number;
  screeningNeedsReview: number;
  screeningAwaitingReview: number;
  screeningUnderReview: number;
  screeningRequiresAttention: number;
  siaExpiringWithin30Days: number;
  siaExpired: number;
  rtwExpiringWithin30Days: number;
  rtwExpired: number;
  accountDeletionRequests: number;
  unverifiedAccountsOlderThan24h: number;
};

export type AdminOverviewBucket = {
  guards: AdminOverviewGuardCounts;
  companies: AdminOverviewCompanyCounts;
  queues: AdminOverviewQueueCounts;
};

export type AdminOverviewResponse = {
  generatedAt: string;
  operational: AdminOverviewBucket;
  demonstration: AdminOverviewBucket;
};

export function getAdminOverview() {
  return request<AdminOverviewResponse>('/admin/overview');
}

export function listGuards(filter?: AdminGuardListFilter) {
  const query = filter && filter !== 'all' ? `?filter=${encodeURIComponent(filter)}` : '';
  return request<GuardProfile[]>(`/guards${query}`);
}

export function listCompanyGuards() {
  return request<CompanyGuard[]>('/company-guards');
}

export function listClients() {
  return request<Client[]>('/clients');
}

export function createClient(payload: CreateClientPayload) {
  return request<Client>('/clients', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateClient(id: number, payload: UpdateClientPayload) {
  return request<Client>(`/clients/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function listSites() {
  return request<Site[]>('/sites');
}

export function createSite(payload: CreateSitePayload) {
  return request<Site>('/sites', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateSite(id: number, payload: UpdateSitePayload) {
  return request<Site>(`/sites/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function getMyGuard() {
  return request<GuardProfile>('/guards/me');
}

export function updateMyGuard(payload: UpdateGuardPayload) {
  return request<GuardProfile>('/guards/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function approveGuard(id: number) {
  return request<GuardProfile>(`/guards/${id}/approve`, {
    method: 'PATCH',
  });
}

export function linkGuard(guardId: number) {
  return request<CompanyGuard>('/company-guards', {
    method: 'POST',
    body: JSON.stringify({ guardId }),
  });
}

export function updateCompanyGuard(companyGuardId: number, status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED') {
  return request<CompanyGuard>(`/company-guards/${companyGuardId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

// ─── Company workforce invitations ────────────────────────────────────────────

/**
 * Issues a one-time invitation code. The plaintext code is in this response and nowhere else — the
 * server keeps only a digest, so it cannot be fetched again once the caller discards it.
 */
export function createGuardInvitation(payload: CreateCompanyGuardInvitationPayload) {
  return request<CompanyGuardInvitationCreated>('/company-guards/invitations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listGuardInvitations() {
  return request<CompanyGuardInvitation[]>('/company-guards/invitations');
}

export function revokeGuardInvitation(invitationId: number) {
  return request<CompanyGuardInvitation>(`/company-guards/invitations/${invitationId}/revoke`, {
    method: 'POST',
  });
}

// ─── Company Team (staff management) ──────────────────────────────────────────

/** The company's team and open invitations (staff.manage). Never carries an invitation token. */
export function getCompanyTeam() {
  return request<CompanyTeam>('/company-staff');
}

/** Emails the invitation; the link (and its token) goes only to the invited address. */
export function inviteCompanyStaff(email: string, role: TeamRole) {
  return request<{ invitation: TeamInvitation; emailSent: boolean }>('/company-staff/invitations', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), role }),
  });
}

export function cancelCompanyStaffInvitation(invitationId: number) {
  return request<TeamInvitation>(`/company-staff/invitations/${invitationId}/cancel`, { method: 'POST' });
}

export function changeCompanyStaffRole(userId: number, role: TeamRole) {
  return request<{ userId: number; role: TeamRole; status: string }>(`/company-staff/members/${userId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export function revokeCompanyStaffAccess(userId: number) {
  return request<{ userId: number; role: TeamRole; status: string }>(`/company-staff/members/${userId}/revoke`, { method: 'POST' });
}

/** Public: the emailed /join-company link. The token travels in the body, never the URL. */
export function acceptCompanyStaffInvitation(token: string, firstName: string, lastName: string, password: string) {
  return request<AccountMessage & { accepted: boolean; email: string; companyName: string; role: TeamRole }>(
    '/company-staff-invitations/accept',
    { method: 'POST', body: JSON.stringify({ token, firstName: firstName.trim(), lastName: lastName.trim(), password }) },
  );
}

// ─── Guard side: my companies and joining one ─────────────────────────────────

/** The signed-in guard's own workforce memberships. Identity comes from the token, never a parameter. */
export function listMyCompanies() {
  return request<GuardCompanyMembership[]>('/company-guards/me');
}

export function previewGuardInvitation(code: string) {
  return request<GuardInvitationPreview>('/guards/me/invitations/preview', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export function acceptGuardInvitation(code: string) {
  return request<GuardInvitationAccepted>('/guards/me/invitations/accept', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export function declineGuardInvitation(code: string) {
  return request<{ declined: boolean; declinedAt: string | null }>('/guards/me/invitations/decline', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export function listJobs() {
  return request<Job[]>('/jobs');
}

export function listJobApplications() {
  return request<JobApplication[]>('/job-applications');
}

export function listMyJobApplications() {
  return request<JobApplication[]>('/job-applications/self');
}

export function listAssignments() {
  return request<Assignment[]>('/assignments');
}

export function listShifts() {
  return request<Shift[]>('/shifts');
}

export function listMyShifts() {
  return request<Shift[]>('/shifts/my');
}

export function createShift(payload: CreateShiftPayload) {
  return request<{
    shift: Shift;
    timesheet: Timesheet;
  }>('/shifts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateShift(id: number, payload: UpdateShiftPayload) {
  return request<Shift>(`/shifts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/**
 * Replace Guard: moves an offered, or accepted and not yet started, shift to another Guard as a new offer (they must
 * accept it). Company shift managers only; the API checks the company, the shift's state and the replacement's
 * eligibility, and answers a refusal with a code and a readable message.
 */
export function replaceShiftGuard(
  id: number,
  payload: {
    replacementGuardId: number;
    reasonCategory: 'operational_change' | 'cover_rearranged' | 'schedule_change';
    reason: string;
    noShow?: boolean;
    fatigueAcknowledged?: boolean;
  },
) {
  return request<Shift>(`/shifts/${id}/replace-guard`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Close without Book Off (S4 Live Operations Phase 4). Company shift managers only; the API checks the
 * permission, the company, and that the shift is overdue with a Book On and no Book Off. It records no
 * Book Off and creates no timesheet.
 */
export function reconcileShiftWithoutBookOff(id: number, payload: { reason: string; note?: string | null }) {
  return request<{ shiftId: number; status: 'completed'; reconciledAt: string; reason: string; closedAlertIds: number[] }>(
    `/shifts/${id}/reconcile-without-book-off`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

/**
 * Which of these shifts were closed without a Book Off by a person, from the reconciliation audit entry
 * (company-scoped, bounded). Used only to label history; never inferred from the shift's state.
 */
export function listShiftReconciliations(shiftIds: number[]) {
  return request<Array<{ shiftId: number; reconciledAt: string | null; reason: string | null }>>(
    `/shifts/reconciliations?shiftIds=${shiftIds.join(',')}`,
  );
}

// ─── Manual attendance (Part B, company web). The API checks the company, attendance.manage (or a Control Room
// member's individual grant), the attendance window, the 24-hour Owner/Admin rule, overlap and the shift state under
// lock; these only send the request. Nothing here is ever called by an effect, a timer or a refresh. ─────────────

/**
 * Feature detection: GET /attendance/manual/capabilities. A backend without manual attendance answers 404 with no
 * `code` (Nest's route-missing reply), and the company web then hides every manual action.
 */
export function getManualAttendanceCapabilities() {
  return request<ManualAttendanceCapabilities>('/attendance/manual/capabilities');
}

/** Manual Book On on the Guard's behalf (Ready, or Missed for a late arrival). One request per confirmed submit. */
export function manualBookOn(shiftId: number, payload: ManualAttendancePayload) {
  return request<ManualAttendanceResult>('/attendance/manual/book-on', {
    method: 'POST',
    body: JSON.stringify({ shiftId, ...payload }),
  });
}

/** Manual Book Off on the Guard's behalf (in progress, or completed by Close without Book Off). */
export function manualBookOff(shiftId: number, payload: ManualAttendancePayload) {
  return request<ManualAttendanceResult>('/attendance/manual/book-off', {
    method: 'POST',
    body: JSON.stringify({ shiftId, ...payload }),
  });
}

/** Append-only correction of the latest entry (the chain tip) of a Book On or Book Off. The original is never changed. */
export function correctAttendanceEvent(eventId: number, payload: ManualAttendancePayload) {
  return request<AttendanceCorrectionResult>(`/attendance/events/${eventId}/corrections`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Every attendance row of a shift, oldest first, with the effective Book On / Book Off. */
export function getAttendanceHistory(shiftId: number) {
  return request<AttendanceHistory>(`/attendance/shifts/${shiftId}/history`);
}

/** Owner/Admin: switch a Control Room member's individual manual-attendance authorisation on or off. */
export function setControlRoomAttendanceAuthorisation(userId: number, canManageAttendance: boolean) {
  return request<{ userId: number; canManageAttendance: boolean }>(`/attendance/control-room/${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ canManageAttendance }),
  });
}

// ─── Live Shift Amendments (company web). The API checks the company, the permission, whether the company has
// extensions enabled, and the shift and proposal state under lock; these only send the request. ────────────

/** The company's extension policy (thresholds and whether S4 has enabled extensions). Readable by all company staff. */
export function getShiftAmendmentPolicy() {
  return request<ShiftPolicy>('/shift-amendments/policy');
}

/** Every extension of a shift, oldest first, with its original and current end. */
export function listShiftAmendments(shiftId: number) {
  return request<ShiftAmendmentList>(`/shifts/${shiftId}/amendments`);
}

export function proposeShiftAmendment(shiftId: number, payload: { proposedEnd: string; reason: string }) {
  return request<{ amendment: ShiftAmendment; warnings: string[] }>(`/shifts/${shiftId}/amendments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** A dry run of a proposal: nothing is written; the proposal itself re-checks everything under lock. */
export function assessShiftAmendment(shiftId: number, payload: { proposedEnd: string }) {
  return request<ShiftAmendmentAssessment>(`/shifts/${shiftId}/amendments/assessment`, { method: 'POST', body: JSON.stringify(payload) });
}

/** The company's staff who can act on amendments: id, display name, role (authorisation for Owner/Admin only). */
export function getShiftAmendmentStaff() {
  return request<ShiftAmendmentStaffDirectory>('/shift-amendments/staff');
}

/** Owner/Admin: switch a Control Room member's individual amendment authorisation on or off. */
export function setControlRoomAmendmentAuthorisation(userId: number, canAmendShifts: boolean) {
  return request<{ userId: number; canAmendShifts: boolean }>(`/shift-amendments/control-room/${userId}`, { method: 'PUT', body: JSON.stringify({ canAmendShifts }) });
}

export function approveShiftAmendment(id: number, payload: { statement: string; confirmSelfApproval?: boolean }) {
  return request<ShiftAmendment>(`/shift-amendments/${id}/approve`, { method: 'POST', body: JSON.stringify(payload) });
}

export function withdrawShiftAmendment(id: number, payload: { reason?: string }) {
  return request<ShiftAmendment>(`/shift-amendments/${id}/withdraw`, { method: 'POST', body: JSON.stringify(payload) });
}

/** Staff-reported: the Guard agreed verbally. Recorded as exactly that, never as the Guard's electronic acceptance. */
export function recordShiftAmendmentVerbalAgreement(id: number, payload: {
  agreedEnd: string; contactMethod: VerbalContactMethod; contactAt: string; confirmation: string; reason: string;
}) {
  return request<ShiftAmendment>(`/shift-amendments/${id}/record-verbal-agreement`, { method: 'POST', body: JSON.stringify(payload) });
}

export function resolveShiftAmendmentDispute(id: number, payload: { resolution: 'upheld' | 'corrected'; note: string }) {
  return request<ShiftAmendment>(`/shift-amendments/${id}/resolve-dispute`, { method: 'POST', body: JSON.stringify(payload) });
}

// ─── Live Shift Amendments (Guard app, Phase 3). The API checks that the request is the Guard's own, still open and
// not expired, under lock; an answer repeated after a lost response returns the stored result. ─────────────

/** The Guard's open requests and those changed in the last 7 days, newest first. */
export function listMyShiftAmendments() {
  return request<ShiftAmendment[]>('/shift-amendments/mine');
}

export function respondToShiftAmendment(id: number, payload: { response: 'accepted' | 'declined' }) {
  return request<ShiftAmendment>(`/shift-amendments/${id}/respond`, { method: 'PATCH', body: JSON.stringify(payload) });
}

/** Only a staff-recorded verbal agreement can be disputed; the extension stays until the company reviews it. */
export function disputeShiftAmendment(id: number, payload: { reason: string }) {
  return request<ShiftAmendment>(`/shift-amendments/${id}/dispute`, { method: 'POST', body: JSON.stringify(payload) });
}

export function respondToShift(id: number, payload: { response: 'accepted' | 'rejected'; reason?: string }) {
  return request<Shift>(`/shifts/${id}/respond`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteShift(id: number) {
  return request<{ success: true }>(`/shifts/${id}`, {
    method: 'DELETE',
  });
}

export function listTimesheets() {
  return request<Timesheet[]>('/timesheets');
}

export function listCompanyTimesheets() {
  return request<Timesheet[]>('/timesheets/company');
}

export function listMyTimesheets() {
  return request<Timesheet[]>('/timesheets/mine');
}

export function updateTimesheet(id: number, payload: UpdateTimesheetPayload) {
  return request<Timesheet>(`/timesheets/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/**
 * The timesheet's review history (submissions, returns with their reasons, approvals), for the owning Guard or the
 * owning company. An older server has no such route; callers treat a failure as "no history".
 */
export function getTimesheetHistory(id: number) {
  return request<{ items: TimesheetHistoryItem[] }>(`/timesheets/${id}/history`);
}

export function submitTimesheet(id: number, payload: UpdateTimesheetPayload = {}) {
  return request<Timesheet>(`/timesheets/${id}/submit`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function updateCompanyTimesheetPayroll(payload: UpdateTimesheetPayrollPayload) {
  return request<Timesheet[]>('/timesheets/company/payroll', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function createCompanyPayrollBatch(payload: CreatePayrollBatchPayload) {
  return request<PayrollBatch>('/payroll-batches', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listCompanyPayrollBatches() {
  return request<PayrollBatch[]>('/payroll-batches/company');
}

export function listComplianceRecords() {
  return request<ComplianceRecord[]>('/compliance');
}

export function listMyComplianceRecords() {
  return request<ComplianceRecord[]>('/compliance/mine');
}

export function saveComplianceRecord(payload: ComplianceRecordPayload) {
  return request<ComplianceRecord>('/compliance', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/** A company's own SIA / Right to Work check history for one Guard, newest first. */
export function listComplianceChecks(guardId: number) {
  return request<ComplianceCheck[]>(`/compliance/checks?guardId=${encodeURIComponent(String(guardId))}`);
}

/** Records a company check, or a new version of the current one (append-only on the server). */
export function recordComplianceCheck(payload: RecordComplianceCheckPayload) {
  return request<ComplianceCheck>('/compliance/checks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listCompanyGuardComplianceStatuses(status?: string) {
  return request<GuardComplianceSummary[]>(`/compliance/statuses${status ? `?status=${encodeURIComponent(status)}` : ''}`);
}

export function getMyGuardComplianceStatus() {
  return request<GuardComplianceSummary>('/compliance/mine/status');
}

export function listGuardDocuments(guardId?: number) {
  return request<GuardDocument[]>(`/compliance/documents${guardId ? `?guardId=${guardId}` : ''}`);
}

export function listMyGuardDocuments() {
  return request<GuardDocument[]>('/compliance/documents/mine');
}

export function uploadGuardDocument(payload: GuardDocumentPayload) {
  return request<GuardDocumentUpload>('/compliance/documents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function uploadMyGuardDocument(payload: GuardDocumentPayload) {
  return request<GuardDocumentUpload>('/compliance/documents/mine', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Company screening STATUS for every Guard the Company can see — one batch request (screening.view). */
export function listCompanyScreeningOutcomes() {
  return request<CompanyScreeningOutcome[]>('/screening/company/outcomes');
}

/** Companies the signed-in Guard may submit compliance evidence to (each Company verifies independently). */
export function listMyDocumentUploadCompanies() {
  return request<GuardDocumentUploadCompany[]>('/compliance/documents/mine/companies');
}

export function accessGuardDocument(id: number) {
  return request<GuardDocumentAccess>(`/compliance/documents/${id}/access`);
}

export function completeGuardDocumentUpload(id: number) {
  return request<GuardDocument>(`/compliance/documents/${id}/complete-upload`, { method: 'POST' });
}

export function verifyGuardDocument(id: number, verified: boolean) {
  return request<GuardDocument>(`/compliance/documents/${id}/verify`, {
    method: 'PATCH',
    body: JSON.stringify({ verified }),
  });
}

export function listAvailabilityRules(guardId?: number) {
  return request<GuardAvailabilityRule[]>(`/availability/rules${guardId ? `?guardId=${guardId}` : ''}`);
}

export function listAvailabilityOverrides(guardId?: number) {
  return request<GuardAvailabilityOverride[]>(`/availability/overrides${guardId ? `?guardId=${guardId}` : ''}`);
}

export function listMyAvailabilityRules() {
  return request<GuardAvailabilityRule[]>('/availability/mine/rules');
}

export function listMyAvailabilityOverrides() {
  return request<GuardAvailabilityOverride[]>('/availability/mine/overrides');
}

export function saveAvailabilityRule(payload: AvailabilityRulePayload, mine = false) {
  return request<GuardAvailabilityRule>(mine ? '/availability/mine/rules' : '/availability/rules', {
    method: mine && !payload.id ? 'POST' : 'PUT',
    body: JSON.stringify(payload),
  });
}

export function saveAvailabilityOverride(payload: AvailabilityOverridePayload, mine = false) {
  return request<GuardAvailabilityOverride>(mine ? '/availability/mine/overrides' : '/availability/overrides', {
    method: mine && !payload.id ? 'POST' : 'PUT',
    body: JSON.stringify(payload),
  });
}

export function listGuardLeave() {
  return request<GuardLeave[]>('/leave');
}

export function listMyGuardLeave() {
  return request<GuardLeave[]>('/leave/mine');
}

export function saveGuardLeave(payload: GuardLeavePayload) {
  return request<GuardLeave>('/leave', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/** The companies the signed-in guard can send a leave request to: ACTIVE employers only ({ companyId, name }). */
export function listMyLeaveCompanies() {
  return request<GuardDocumentUploadCompany[]>('/leave/mine/companies');
}

export function saveMyGuardLeave(payload: GuardLeavePayload) {
  return request<GuardLeave>('/leave/mine', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listCoverageShifts(params: { from?: string; to?: string; siteId?: string; clientId?: string; shiftId?: string; uncoveredOnly?: boolean } = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<CoverageShiftRow[]>(`/coverage/shifts${suffix}`);
}

/**
 * Welfare and Log Book monitoring for the named shifts, whatever their status or start day (Welfare Phase 2).
 * The backend scopes them to the signed-in company; an id that is not this company's is simply absent.
 */
export function listShiftOperations(shiftIds: number[]) {
  return request<ShiftOperationsRow[]>(`/coverage/operations?shiftIds=${shiftIds.join(',')}`);
}

/**
 * A Shift Attendance or Welfare Monitoring report (Welfare Phase 3) for YYYY-MM-DD `from`..`to` (at most
 * 31 days), optionally one site. The company is the signed-in user's own; the backend checks
 * reports.operational.
 */
export function getOperationsReport(
  kind: 'shift-attendance' | 'welfare-monitoring',
  params: { from: string; to: string; siteId?: number | null },
) {
  const query = new URLSearchParams({ from: params.from, to: params.to });
  if (params.siteId) query.set('siteId', String(params.siteId));
  return request<OperationsReportSheet>(`/reports/${kind}?${query.toString()}`);
}

export function listCoverageSites(params: { from?: string; to?: string; siteId?: string; shiftId?: string; uncoveredOnly?: boolean } = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<CoverageSiteRow[]>(`/coverage/sites${suffix}`);
}

export function listEligibleGuardsForShift(shiftId: number) {
  return request<EligibleGuardRow[]>(`/coverage/shifts/${shiftId}/eligible-guards`);
}

export function listPayrollSuggestions() {
  return request<PayrollSuggestion[]>('/payroll/suggestions');
}

export function getPayRuleConfig() {
  return request<PayRuleConfig | null>('/pay-rules');
}

export function savePayRuleConfig(payload: PayRuleConfigPayload) {
  return request<PayRuleConfig>('/pay-rules', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function getCompanyPayrollBatch(id: number) {
  return request<PayrollBatch>(`/payroll-batches/${id}`);
}

export function finaliseCompanyPayrollBatch(id: number) {
  return request<PayrollBatch>(`/payroll-batches/${id}/finalise`, {
    method: 'PATCH',
  });
}

export function payCompanyPayrollBatch(id: number) {
  return request<PayrollBatch>(`/payroll-batches/${id}/pay`, {
    method: 'PATCH',
  });
}

export function createCompanyInvoiceBatch(payload: CreateInvoiceBatchPayload) {
  return request<InvoiceBatch>('/invoice-batches', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listCompanyInvoiceBatches() {
  return request<InvoiceBatch[]>('/invoice-batches/company');
}

export function listInvoiceSuggestions() {
  return request<InvoiceSuggestion[]>('/invoices/suggestions');
}

export function getCompanyInvoiceBatch(id: number) {
  return request<InvoiceBatch>(`/invoice-batches/${id}`);
}

export function getCompanyInvoiceBatchDocument(id: number) {
  return request<InvoiceDocument>(`/invoice-batches/${id}/document`);
}

export function finaliseCompanyInvoiceBatch(id: number) {
  return request<InvoiceBatch>(`/invoice-batches/${id}/finalise`, {
    method: 'PATCH',
  });
}

export function issueCompanyInvoiceBatch(id: number) {
  return request<InvoiceBatch>(`/invoice-batches/${id}/issue`, {
    method: 'PATCH',
  });
}

export function payCompanyInvoiceBatch(id: number) {
  return request<InvoiceBatch>(`/invoice-batches/${id}/pay`, {
    method: 'PATCH',
  });
}

export function recordCompanyInvoicePayment(id: number, payload: RecordInvoicePaymentPayload) {
  return request<InvoiceBatch>(`/invoice-batches/${id}/payments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listContractPricingRules(filters: { clientId?: number; siteId?: number; status?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  if (filters.status) query.set('status', filters.status);
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<ContractPricingRule[]>(`/contract-pricing${suffix}`);
}

export function createContractPricingRule(payload: ContractPricingRulePayload) {
  return request<ContractPricingRule>('/contract-pricing', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateContractPricingRule(id: number, payload: Partial<ContractPricingRulePayload>) {
  return request<ContractPricingRule>(`/contract-pricing/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deactivateContractPricingRule(id: number) {
  return request<ContractPricingRule>(`/contract-pricing/${id}/deactivate`, {
    method: 'PATCH',
  });
}

export function getCompanyMarginReport(filters: { startDate?: string; endDate?: string; clientId?: number; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<MarginReport>(`/reports/margin${suffix}`);
}

export function getIncidentAnalyticsReport(filters: { startDate?: string; endDate?: string; clientId?: number; siteId?: number; guardId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  if (filters.guardId) query.set('guardId', String(filters.guardId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<IncidentAnalyticsReport>(`/reports/incidents${suffix}`);
}

export function getWelfareAnalyticsReport(filters: { startDate?: string; endDate?: string; clientId?: number; siteId?: number; guardId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  if (filters.guardId) query.set('guardId', String(filters.guardId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<WelfareAnalyticsReport>(`/reports/welfare${suffix}`);
}

export function getSiteRiskReport(filters: { startDate?: string; endDate?: string; clientId?: number; siteId?: number; guardId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  if (filters.guardId) query.set('guardId', String(filters.guardId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<SiteRiskReport>(`/reports/sites-risk${suffix}`);
}

export function getFinanceSummary(filters: { startDate?: string; endDate?: string; clientId?: number; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<FinanceSummaryResponse>(`/finance/summary${suffix}`);
}

export function getFinanceReceivables(filters: { startDate?: string; endDate?: string; clientId?: number; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<FinanceReceivablesResponse>(`/finance/receivables${suffix}`);
}

export function getFinanceReconciliation(filters: { startDate?: string; endDate?: string; clientId?: number; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.clientId) query.set('clientId', String(filters.clientId));
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<FinanceReconciliationResponse>(`/finance/reconciliation${suffix}`);
}

export function getClientPortalDashboard() {
  return request<ClientPortalDashboard>('/client-portal/dashboard');
}

export function listClientPortalSites() {
  return request<ClientPortalSite[]>('/client-portal/sites');
}

export function listClientPortalServiceRecords(filters: { startDate?: string; endDate?: string; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<ClientPortalServiceRecord[]>(`/client-portal/service-records${suffix}`);
}

export function listClientPortalIncidents(filters: { startDate?: string; endDate?: string; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<ClientPortalIncident[]>(`/client-portal/incidents${suffix}`);
}

export function listClientPortalInvoices() {
  return request<ClientPortalInvoiceSummary[]>('/client-portal/invoices');
}

export function getClientPortalInvoiceDocument(id: number) {
  return request<InvoiceDocument>(`/client-portal/invoices/${id}/document`);
}

export function getClientPortalServiceHoursReport(filters: { startDate?: string; endDate?: string; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<Array<{ site: string; period: string; approvedHours: number }>>(`/client-portal/reports/service-hours${suffix}`);
}

export function getClientPortalIncidentReport(filters: { startDate?: string; endDate?: string; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<ClientPortalIncident[]>(`/client-portal/reports/incidents${suffix}`);
}

export function getClientPortalWelfareReport(filters: { startDate?: string; endDate?: string; siteId?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  if (filters.siteId) query.set('siteId', String(filters.siteId));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<ClientPortalWelfareRow[]>(`/client-portal/reports/welfare${suffix}`);
}

export function listMyAttendance() {
  return request<AttendanceEvent[]>('/attendance/mine');
}

export function listCompanyAttendance() {
  return request<AttendanceEvent[]>('/attendance/company');
}

export function checkInShift(payload: RecordAttendancePayload) {
  return request<AttendanceEvent>('/attendance/check-in', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function checkOutShift(payload: RecordAttendancePayload) {
  return request<AttendanceEvent>('/attendance/check-out', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createIncident(payload: CreateIncidentPayload) {
  return request<Incident>('/incidents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listMyIncidents() {
  return request<Incident[]>('/incidents/mine');
}

export function listCompanyIncidents() {
  return request<Incident[]>('/incidents/company');
}

/**
 * Resolution evidence rides with the status change.
 *
 * `resolutionNote` deliberately, not the legacy `notes` field: that one was accepted by the API and
 * silently discarded until UAT FIX 02, and survives server-side only as a compatibility alias.
 */
export function updateIncidentStatus(
  id: number,
  status: string,
  resolution?: { resolutionReason?: string; resolutionNote?: string },
) {
  return request<Incident>(`/incidents/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, ...(resolution ?? {}) }),
  });
}

/**
 * S4-EM-01: an Emergency passes its request key, sent as the Idempotency-Key header (the same key on every retry of one
 * Emergency), so S4 answers a retry with the Emergency it already has. A header, never a body field: the API refuses
 * unknown body fields, and a backend that predates the key ignores the header.
 */
export function createSafetyAlert(payload: CreateSafetyAlertPayload, requestKey?: string) {
  return request<SafetyAlert>('/alerts', {
    method: 'POST',
    body: JSON.stringify(payload),
    ...(requestKey ? { headers: { 'Idempotency-Key': requestKey } } : {}),
  });
}

export function listMySafetyAlerts() {
  return request<SafetyAlert[]>('/alerts/mine');
}

export function listCompanySafetyAlerts() {
  return request<SafetyAlert[]>('/alerts/company');
}

export function acknowledgeSafetyAlert(id: number) {
  return request<SafetyAlert>(`/alerts/${id}/ack`, {
    method: 'PATCH',
  });
}

/**
 * Close an alert, with the reason and note that explain why.
 *
 * The body is optional so the automatic and legacy paths still close an alert making no claim about
 * why. When a reason IS sent, the API validates it against the stored alert's own type.
 */
export function closeSafetyAlert(
  id: number,
  resolution?: { resolutionReason?: string; resolutionNote?: string },
) {
  return request<SafetyAlert>(`/alerts/${id}/close`, {
    method: 'PATCH',
    body: JSON.stringify(resolution ?? {}),
  });
}

export function createDailyLog(payload: CreateDailyLogPayload) {
  return request<DailyLog>('/daily-logs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Register this phone for Welfare Check notifications (Guard only). The token addresses the phone; it is not a credential. */
export function registerPushDevice(payload: { token: string; platform: 'ios' | 'android'; appVersion?: string }) {
  return request<{ registered: boolean }>('/push-devices', { method: 'POST', body: JSON.stringify(payload) });
}

/** Stop notifications to this phone for the signed-in Guard (sign-out). */
export function unregisterPushDevice(token: string) {
  return request<{ unregistered: boolean }>('/push-devices/unregister', { method: 'POST', body: JSON.stringify({ token }) });
}

/** I'm Safe. The server decides whether a Welfare Check is due; the ids are only hints it re-validates. */
export function confirmWelfareCheck(payload: { shiftId: number; reminderId?: number }) {
  return request<WelfareConfirmResult>('/welfare-checks/confirm', { method: 'POST', body: JSON.stringify(payload) });
}

/** Need Help. Raises the existing panic alert to the Control Room; never a Welfare Check. */
export function requestWelfareHelp(payload: { shiftId: number; reminderId?: number }) {
  return request<WelfareHelpResult>('/welfare-checks/need-help', { method: 'POST', body: JSON.stringify(payload) });
}

export function listMyDailyLogs() {
  return request<DailyLog[]>('/daily-logs/mine');
}

export function listCompanyDailyLogs() {
  return request<DailyLog[]>('/daily-logs/company');
}

export function listMyNotifications() {
  return request<Notification[]>('/notifications/mine');
}

export function listCompanyNotifications() {
  return request<Notification[]>('/notifications/company');
}

export function markNotificationRead(id: number) {
  return request<Notification>(`/notifications/${id}/read`, {
    method: 'PATCH',
  });
}

export function listMyAttachments() {
  return request<Attachment[]>('/attachments/mine');
}

export function listCompanyAttachments() {
  return request<Attachment[]>('/attachments/company');
}

export function listCompanyAuditLogs() {
  return request<AuditLog[]>('/audit-logs/company');
}

export function listAuditLogs() {
  return request<AuditLog[]>('/audit-logs');
}

export function getHealthLive() {
  return request<Record<string, unknown>>('/health/live');
}

export function getHealthReady() {
  return request<Record<string, unknown>>('/health/ready');
}

export function createJob(payload: CreateJobPayload) {
  return request<Job>('/jobs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createJobApplication(payload: CreateJobApplicationPayload) {
  return request<JobApplication>('/job-applications/self', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function hireJobApplication(id: number, payload: HireApplicationPayload) {
  return request<{
    application: JobApplication;
    assignment: Assignment;
    shiftBundle?: {
      shift: Shift;
      timesheet: Timesheet;
    } | null;
  }>(`/job-applications/${id}/hire`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reviewJobApplication(id: number, payload: ReviewJobApplicationPayload) {
  return request<JobApplication | {
    application: JobApplication;
    assignment?: Assignment;
    shiftBundle?: {
      shift: Shift;
      timesheet: Timesheet;
    } | null;
  }>(`/job-applications/${id}/review`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function getMyScreening(){ return request<GuardScreening>('/screening/mine'); }
export function startMyScreening(screeningPeriodYears=5){ return request<GuardScreening>('/screening/mine/start',{method:'POST',body:JSON.stringify({screeningPeriodYears})}); }
export function updateMyScreeningProfile(payload:{legalFullName:string;previousNames?:string;dateOfBirth:string;nationality:string;currentAddress?:string;siaLicenceType?:string}){return request<GuardScreening>('/screening/mine/profile',{method:'PUT',body:JSON.stringify(payload)});}
export function updateMyScreeningCompliance(payload:{siaLicenseNumber?:string;siaExpiryDate?:string|null;rightToWorkStatus?:string|null;rightToWorkExpiryDate?:string|null}){return request<GuardScreening>('/screening/mine/compliance',{method:'PUT',body:JSON.stringify(payload)});}
export function addMyScreeningHistory(payload:{type:string;startDate:string;endDate?:string;isCurrent:boolean;organisation?:string;description:string}){return request('/screening/mine/history',{method:'POST',body:JSON.stringify(payload)});}
export function updateMyScreeningHistory(id:number,payload:{type:string;startDate:string;endDate?:string;isCurrent:boolean;organisation?:string;description:string}){return request<GuardScreening>(`/screening/mine/history/${id}`,{method:'PUT',body:JSON.stringify(payload)});}
export function deleteMyScreeningHistory(id:number){return request<GuardScreening>(`/screening/mine/history/${id}`,{method:'DELETE'});}
export function addMyScreeningAddress(payload:{address?:string;addressLine1?:string;addressLine2?:string;townCity?:string;postcode?:string;startDate:string;endDate?:string;isCurrent:boolean}){return request('/screening/mine/addresses',{method:'POST',body:JSON.stringify(payload)});}
export function updateMyScreeningAddress(id:number,payload:{address?:string;addressLine1?:string;addressLine2?:string;townCity?:string;postcode?:string;startDate:string;endDate?:string;isCurrent:boolean}){return request<GuardScreening>(`/screening/mine/addresses/${id}`,{method:'PUT',body:JSON.stringify(payload)});}
export function deleteMyScreeningAddress(id:number){return request<GuardScreening>(`/screening/mine/addresses/${id}`,{method:'DELETE'});}
export function addMyScreeningReference(payload:{historyId:number;organisation:string;contactPerson:string;relationship:string;businessEmail:string;phone?:string}){return request('/screening/mine/references',{method:'POST',body:JSON.stringify(payload)});}
export function createMyScreeningEvidence(payload:{category:string;originalFileName:string;mimeType:string;sizeBytes:number}){return request<{id:number;upload:{url:string;method:string;headers?:Record<string,string>}}>('/screening/mine/evidence',{method:'POST',body:JSON.stringify(payload)});}
export function completeMyScreeningEvidence(id:number){return request(`/screening/evidence/${id}/complete-upload`,{method:'POST'});}
export function acceptMyScreeningConsent(consentVersion='S4-PILOT-1'){return request('/screening/mine/consent',{method:'POST',body:JSON.stringify({consentVersion})});}
export function withdrawMyScreeningConsent(){return request('/screening/mine/consent/withdraw',{method:'POST'});}
export function submitMyScreening(){return request<GuardScreening>('/screening/mine/submit',{method:'POST'});}
export function listScreenings(){return request<GuardScreening[]>('/screening');}
export function listScreeningQueue(params:{filter?:ScreeningQueueFilter;q?:string;limit?:number;offset?:number}={}){
  const search=new URLSearchParams();
  for(const [key,value] of Object.entries(params))if(value!==undefined&&value!=='')search.set(key,String(value));
  const suffix=search.toString();
  return request<ScreeningQueueResponse>(`/screening/queue${suffix?`?${suffix}`:''}`);
}
export function getScreening(id:number){return request<GuardScreening>(`/screening/${id}`);}
export function accessScreeningEvidence(screeningId:number,evidenceId:number){return request<{url:string;expiresAt:string;method:'GET'}>(`/screening/${screeningId}/evidence/${evidenceId}/access`);}
export function startScreeningReview(id:number){return request<GuardScreening>(`/screening/${id}/start-review`,{method:'POST'});}
export function verifyScreeningCheck(id:number,check:'identity'|'address'|'sia'|'rtw',evidenceId:number,state:'VERIFIED'|'REJECTED'='VERIFIED',method?:string){return request<GuardScreening>(`/screening/${id}/checks/${check}`,{method:'PATCH',body:JSON.stringify({state,method:method||(state==='REJECTED'?'Authorised reviewer rejected the evidence':'Authorised reviewer evidence inspection'),evidenceId})});}
export function requestScreeningReference(screeningId:number,referenceId:number){return request(`/screening/${screeningId}/references/${referenceId}/request`,{method:'POST'});}
export function reviewScreeningReference(screeningId:number,referenceId:number,payload:{status:'VERIFIED'|'DISCREPANCY'|'UNABLE_TO_VERIFY'|'REJECTED'|'SOURCE_VERIFICATION_REQUIRED';verificationMethod:string;notes:string;confirmed:true;confirmedStartDate?:string;confirmedEndDate?:string;confirmedIsCurrent?:boolean}){return request<GuardScreening>(`/screening/${screeningId}/references/${referenceId}/review`,{method:'PATCH',body:JSON.stringify(payload)});}
export function requestScreeningInformation(id:number,reason:string){return request<GuardScreening>(`/screening/${id}/request-information`,{method:'POST',body:JSON.stringify({reason})});}
export function completeScreeningReview(id:number,reason:string){return request<GuardScreening>(`/screening/${id}/complete`,{method:'POST',body:JSON.stringify({reason})});}
export function rejectScreening(id:number,reason:string){return request<GuardScreening>(`/screening/${id}/reject`,{method:'POST',body:JSON.stringify({reason})});}

// Guard Personnel P1A — Tax Identifiers
export function getMyPersonnelIdentity() {
  return request<GuardPersonnelIdentity>('/guard-personnel/me/identity');
}

export function updateMyPersonnelIdentity(payload: { ninoPlaintext?: string; utrPlaintext?: string }) {
  return request<GuardPersonnelIdentity>('/guard-personnel/me/identity', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function revealMyPersonnelField(field: 'nino' | 'utr') {
  return request<PersonnelRevealResponse>('/guard-personnel/me/reveal', {
    method: 'POST',
    body: JSON.stringify({ field }),
  });
}

// Guard Personnel P1D — Driving & Transport
export function getMyDrivingTransport() {
  return request<GuardDrivingTransport>('/guard-personnel/me/driving-transport');
}

export function updateMyDrivingTransport(payload: UpdateDrivingTransportPayload) {
  return request<GuardDrivingTransport>('/guard-personnel/me/driving-transport', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function revealMyDrivingLicenceNumber() {
  return request<DrivingLicenceRevealResponse>('/guard-personnel/me/driving-licence/reveal', {
    method: 'POST',
    body: JSON.stringify({ field: 'licenceNumber' }),
  });
}

// Guard Personnel P1E — Emergency Contact
export function getMyEmergencyContact() {
  return request<GuardEmergencyContact | null>('/guard-personnel/me/emergency-contact');
}

export function upsertMyEmergencyContact(payload: UpdateEmergencyContactPayload) {
  return request<GuardEmergencyContact>('/guard-personnel/me/emergency-contact', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function removeMyEmergencyContact() {
  return request<void>('/guard-personnel/me/emergency-contact', { method: 'DELETE' });
}

// P1F — Employment & Engagement Record
export function getMyEmployments() {
  return request<GuardEmploymentRecord[]>('/guard-personnel/me/employments');
}

// P1G-A — Bank Details: Guard self-service
export function getMyBankDetails() {
  return request<GuardBankDetailsSummary>('/guard-personnel/me/bank-details');
}

export function upsertMyBankDetails(payload: UpdateBankDetailsPayload) {
  return request<GuardBankDetailsSummary>('/guard-personnel/me/bank-details', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function revealMyBankDetails() {
  return request<GuardBankDetailsReveal>('/guard-personnel/me/bank-details/reveal', {
    method: 'POST',
  });
}

export function deleteMyBankDetails() {
  return request<void>('/guard-personnel/me/bank-details', { method: 'DELETE' });
}

// P1G-A — Bank Details: Company masked access
export function getCompanyGuardBankDetails(guardId: number) {
  return request<CompanyGuardBankSummary>(`/guard-personnel/company/guard/${guardId}/bank-details`);
}

// P1G-B — Payroll / Payment Administration: Guard read-only (own records)
export function getMyPayrollAdmin() {
  return request<GuardPayrollAdminSummary[]>('/guard-personnel/me/payroll-admin');
}

// P1G-B — Payroll / Payment Administration: Company
export function getCompanyGuardPayrollAdmin(guardId: number) {
  return request<CompanyGuardPayrollRecord | null>(`/guard-personnel/company/guard/${guardId}/payroll-admin`);
}

export function createCompanyGuardPayrollAdmin(guardId: number, payload: UpsertPayrollAdminPayload) {
  return request<CompanyGuardPayrollRecord>(`/guard-personnel/company/guard/${guardId}/payroll-admin`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateCompanyGuardPayrollAdmin(guardId: number, payload: UpsertPayrollAdminPayload) {
  return request<CompanyGuardPayrollRecord>(`/guard-personnel/company/guard/${guardId}/payroll-admin`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// P1F — Employment & Engagement: Company (used for engagement-aware label selection in P1G-B UX)
export function getCompanyGuardEmployment(guardId: number) {
  return request<CompanyGuardEmploymentSummary | null>(`/guard-personnel/company/guard/${guardId}/employment`);
}

export function expireScreening(id:number,reason:string){return request<GuardScreening>(`/screening/${id}/expire`,{method:'POST',body:JSON.stringify({reason})});}

// P1H — Company weekly approvals
export function getCompanyWeeklyApprovals(params?: Record<string, string | number>) {
  const qs = params ? '?' + new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString() : '';
  return request<ClientWeeklyApprovalSummary[]>(`/timesheets/weekly-approvals${qs}`);
}

export function getCompanyWeeklyApprovalDetail(id: number) {
  return request<ClientWeeklyApprovalDetail>(`/timesheets/weekly-approvals/${id}`);
}

export function submitWeeklyApproval(payload: CreateWeeklyApprovalPayload) {
  return request<ClientWeeklyApprovalDetail>('/timesheets/weekly-approvals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getCompanyApprovalDetail(id: number) {
  return request<CompanyApprovalDetail>(`/timesheets/weekly-approvals/${id}`);
}

export function getEligibleTimesheets(siteId: number, weekCommencing: string) {
  const qs = new URLSearchParams({ siteId: String(siteId), weekCommencing }).toString();
  return request<EligibleTimesheetRow[]>(`/timesheets/weekly-approvals/eligible?${qs}`);
}

export function resolveDispute(requestId: number, disputeId: number, resolutionMessage: string) {
  return request<{ id: number; status: string }>(`/timesheets/weekly-approvals/${requestId}/disputes/${disputeId}/resolve`, {
    method: 'PATCH',
    body: JSON.stringify({ resolutionMessage }),
  });
}

export function resubmitWeeklyApproval(requestId: number, payload: Partial<CreateWeeklyApprovalPayload>) {
  return request<ClientWeeklyApprovalDetail>(`/timesheets/weekly-approvals/${requestId}/resubmit`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reviseApprovedTime(
  requestId: number,
  payload: { timesheetId: number; newBillingStartAt: string; newBillingEndAt: string; clientCorrectionReason: string },
) {
  return request<{ message: string }>(`/timesheets/weekly-approvals/${requestId}/revise-approved-time`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// P1H — Client weekly approvals
export function getClientWeeklyApprovals(params?: Record<string, string | number>) {
  const qs = params ? '?' + new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString() : '';
  return request<ClientWeeklyApprovalSummary[]>(`/client-portal/weekly-approvals${qs}`);
}

export function getClientWeeklyApprovalDetail(id: number) {
  return request<ClientWeeklyApprovalDetail>(`/client-portal/weekly-approvals/${id}`);
}

export function approveWeek(id: number) {
  return request<{ id: number; status: string }>(`/client-portal/weekly-approvals/${id}/approve`, {
    method: 'POST',
  });
}

export function disputeWeek(id: number, disputes: ClientDisputeItem[]) {
  return request<{ id: number; status: string; disputesCreated: number }>(`/client-portal/weekly-approvals/${id}/dispute`, {
    method: 'POST',
    body: JSON.stringify({ disputes }),
  });
}

// ── RotaSlot read API (R4B3) ──────────────────────────────────────────────────

export function getRotaWeek(params: {
  weekCommencing: string;
  clientId?: number;
  siteIds?: string;
  status?: string;
}) {
  const qs = new URLSearchParams();
  qs.set('weekCommencing', params.weekCommencing);
  if (params.clientId) qs.set('clientId', String(params.clientId));
  if (params.siteIds) qs.set('siteIds', params.siteIds);
  if (params.status) qs.set('status', params.status);
  return request<RotaWeekResponse>(`/rota/week?${qs}`);
}

export function getRotaSlot(id: number) {
  return request<RotaSlotDetail>(`/rota-slots/${id}`);
}

export function listRotaSlots(params: {
  from?: string;
  to?: string;
  siteId?: number;
  clientId?: number;
  status?: string;
} = {}) {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.siteId) qs.set('siteId', String(params.siteId));
  if (params.clientId) qs.set('clientId', String(params.clientId));
  if (params.status) qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs}` : '';
  return request<RotaSlotSummary[]>(`/rota-slots${suffix}`);
}

// ── RotaSlot write API (R4C2) ─────────────────────────────────────────────────

export function createRotaSlot(data: RotaCreatePayload) {
  return request<RotaSlotDetail>('/rota-slots', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function updateRotaSlotMetadata(id: number, data: RotaUpdateMetadataPayload) {
  return request<RotaSlotDetail>(`/rota-slots/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export function changeRotaSlotRequirement(id: number, requiredGuardCount: number) {
  return request<{ slot: RotaSlotSummary; addedShiftIds: number[]; cancelledShiftIds: number[] }>(
    `/rota-slots/${id}/requirement`,
    { method: 'PATCH', body: JSON.stringify({ requiredGuardCount }) },
  );
}

export function changeRotaSlotTime(id: number, startAt: string, endAt: string) {
  return request<RotaSlotDetail>(`/rota-slots/${id}/time`, {
    method: 'PATCH',
    body: JSON.stringify({ startAt, endAt }),
  });
}

export function changeRotaSlotCheckCall(id: number, checkCallIntervalMinutes: number) {
  return request<RotaSlotDetail>(`/rota-slots/${id}/check-call`, {
    method: 'PATCH',
    body: JSON.stringify({ checkCallIntervalMinutes }),
  });
}

export function assignRotaSlotPosition(id: number, shiftId: number, guardId: number) {
  return request<RotaSlotDetail>(`/rota-slots/${id}/assign`, {
    method: 'POST',
    body: JSON.stringify({ shiftId, guardId }),
  });
}

export function assignMultipleRotaSlotPositions(
  id: number,
  assignments: Array<{ shiftId: number; guardId: number }>,
) {
  return request<RotaAssignMultipleResult>(`/rota-slots/${id}/assign-multiple`, {
    method: 'POST',
    body: JSON.stringify({ assignments }),
  });
}

export function cancelRotaSlotPosition(id: number, shiftId: number) {
  return request<RotaSlotDetail>(`/rota-slots/${id}/positions/${shiftId}`, {
    method: 'DELETE',
  });
}

export function cancelRotaSlot(id: number) {
  return request<RotaSlotDetail>(`/rota-slots/${id}/cancel`, {
    method: 'POST',
  });
}

// ─── Patrol Management (company dashboard, Patrols P1-D) ───────────────────────────────────────────────────────────
//
// Thin calls onto the P1-A/B/C API. The server is the authority on everything: the company comes from the session, the
// company's patrolsEnabled switch answers 404 PATROLS_NOT_ENABLED when off, and each route checks its own patrols.*
// permission (403 PATROL_FORBIDDEN). Labels are signed ONLY by the server. Responses carrying a presigned URL are
// returned to the caller and never logged, stored or cached here.

function patrolQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function getPatrolOverview(params: { siteId?: number | null; date?: string | null; dateBasis?: 'utc' | 'site_local' | null } = {}) {
  return request<PatrolOverview>(`/patrols/overview${patrolQuery(params)}`);
}

/** #78: the scheduled windows due / completed / outstanding in the site-local day (computed by the server's window engine). */
export function getPatrolWindowsDay(params: { siteId?: number | null; date?: string | null } = {}) {
  return request<PatrolWindowsDay>(`/patrols/windows/day${patrolQuery(params)}`);
}

/**
 * S4 Patrol Monitor: one compact row per site with patrols (status, counts, next window) and the Live Operations counts.
 * `date` is the site-local day (YYYY-MM-DD), read at each site's own zone; omitted, each site's today. Read-only.
 */
export function getPatrolMonitorSummary(params: { date?: string | null; clientId?: number | null; siteId?: number | null } = {}) {
  return request<PatrolMonitorSummary>(`/patrols/monitor/summary${patrolQuery(params)}`);
}

/**
 * S3 Control Room: the unresolved actionable patrol cases (newest 200, `more` when capped), their counts and today's missed
 * windows (site-local days, resolved included). Bounded and read-only: Live Operations reads this, never the alert history.
 */
export function getPatrolOperationsAttention() {
  return request<PatrolOperationsAttention>('/patrols/operations/attention');
}

/** S3 Control Room: one patrol case for the investigation panel (photo metadata only with patrols.evidence). Read-only. */
export function getPatrolExceptionInvestigation(exceptionId: number) {
  return request<PatrolInvestigation>(`/patrols/exceptions/${exceptionId}/investigation`);
}

/** S4 Patrol Monitor: one site's lanes × hours for its site-local day (today by default), read only when its card is expanded. */
export function getPatrolMonitorSite(siteId: number, params: { date?: string | null } = {}) {
  return request<PatrolMonitorSite>(`/patrols/monitor/sites/${siteId}${patrolQuery(params)}`);
}

export function listPatrolRuns(params: PatrolRunsQuery = {}) {
  return request<PatrolRunsPage>(`/patrols/runs${patrolQuery({ ...params })}`);
}

export function getPatrolRun(id: number) {
  return request<PatrolRunDetail>(`/patrols/runs/${id}`);
}

export function listPatrolExceptions(params: { siteId?: number | null; status?: string | null; type?: string | null } = {}) {
  return request<PatrolException[]>(`/patrols/exceptions${patrolQuery(params)}`);
}

/** S4 1.2.1: the EXISTING patrol exception actions (alerts.manage or patrols.manage; a linked alert moves with it). */
export function acknowledgePatrolException(id: number) {
  return request<PatrolException>(`/patrols/exceptions/${id}/acknowledge`, { method: 'POST' });
}

export function resolvePatrolException(id: number, input: { resolutionReason: string; resolutionNote?: string }) {
  return request<PatrolException>(`/patrols/exceptions/${id}/resolve`, { method: 'POST', body: JSON.stringify(input) });
}

export function getPatrolPolicies() {
  return request<PatrolPolicies>('/patrols/policies');
}

export function savePatrolSitePolicy(siteId: number | null, update: PatrolPolicyUpdate) {
  return request<{ siteId: number | null; policy: PatrolEffectivePolicy; configurationWarnings?: PatrolConfigurationWarning[] }>(
    siteId == null ? '/patrols/policies/default' : `/patrols/policies/sites/${siteId}`,
    { method: 'PUT', body: JSON.stringify(update) },
  );
}

export function listPatrolSchedules(params: { siteId?: number | null; includeInactive?: boolean } = {}) {
  return request<PatrolSchedule[]>(`/patrols/schedules${patrolQuery({ siteId: params.siteId, includeInactive: params.includeInactive ? 'true' : undefined })}`);
}

export function createPatrolSchedule(input: PatrolScheduleInput) {
  return request<PatrolSchedule>('/patrols/schedules', { method: 'POST', body: JSON.stringify(input) });
}

export function updatePatrolSchedule(id: number, input: PatrolScheduleInput) {
  return request<PatrolSchedule>(`/patrols/schedules/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

/** Archives (the server never deletes a schedule). */
export function archivePatrolSchedule(id: number) {
  return request<PatrolSchedule>(`/patrols/schedules/${id}`, { method: 'DELETE' });
}

export function listPatrolCheckpoints(params: { siteId?: number | null; includeInactive?: boolean } = {}) {
  return request<PatrolCheckpoint[]>(`/patrols/checkpoints${patrolQuery({ siteId: params.siteId, includeInactive: params.includeInactive ? 'true' : undefined })}`);
}

export function createPatrolCheckpoint(input: PatrolCheckpointInput) {
  return request<PatrolCheckpoint>('/patrols/checkpoints', { method: 'POST', body: JSON.stringify(input) });
}

export function updatePatrolCheckpoint(id: number, input: PatrolCheckpointInput) {
  return request<PatrolCheckpoint>(`/patrols/checkpoints/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function rotatePatrolCheckpoint(id: number) {
  return request<PatrolCheckpoint>(`/patrols/checkpoints/${id}/rotate`, { method: 'POST' });
}

export function revokePatrolCheckpoint(id: number) {
  return request<PatrolCheckpoint>(`/patrols/checkpoints/${id}/revoke`, { method: 'POST' });
}

/** The server-signed label payload (s4cp:1:…). The client renders it as a QR code and never signs anything itself. */
export function getPatrolCheckpointLabel(id: number) {
  return request<PatrolCheckpointLabel>(`/patrols/checkpoints/${id}/label`);
}

export function listPatrolRoutes(params: { siteId?: number | null; includeInactive?: boolean } = {}) {
  return request<PatrolRoute[]>(`/patrols/routes${patrolQuery({ siteId: params.siteId, includeInactive: params.includeInactive ? 'true' : undefined })}`);
}

export function createPatrolRoute(input: PatrolRouteInput) {
  return request<PatrolRoute>('/patrols/routes', { method: 'POST', body: JSON.stringify(input) });
}

export function updatePatrolRoute(id: number, input: PatrolRouteInput) {
  return request<PatrolRoute>(`/patrols/routes/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

/** Archives (the server never deletes a route). */
export function archivePatrolRoute(id: number) {
  return request<PatrolRoute>(`/patrols/routes/${id}`, { method: 'DELETE' });
}

/** patrols.evidence. Metadata only. */
export function listPatrolRunEvidence(runId: number) {
  return request<PatrolEvidence[]>(`/patrols/runs/${runId}/evidence`);
}

/** patrols.evidence. A short-lived, audited link to ONE verified photo. The caller holds it in memory until it expires. */
export function getPatrolEvidenceLink(evidenceId: number, purpose: PatrolEvidenceAccessPurpose) {
  return request<PatrolSignedLink & { evidenceId: number }>(`/patrols/evidence/${evidenceId}/download${patrolQuery({ purpose })}`);
}

/**
 * patrols.evidence (issue #79). One page (≤ 24) of a run's photos as short-lived links for small, lazy-loaded previews;
 * the server audits the page once (purpose browse). The caller holds the links in memory until they expire.
 */
export function getPatrolEvidenceThumbnails(runId: number, params: { page: number; pageSize: number }) {
  return request<PatrolEvidenceThumbnailPage>(`/patrols/runs/${runId}/evidence/thumbnails${patrolQuery(params)}`);
}

// ─── S4 1.3.0: guided site patrol setup and evidence browsing (B1 API) ─────────────────────────────────────────────

/** patrols.view. The site's setup: mode, evidence, frequency, anchor, checkpoints (confirmed or not), checklist, warnings. */
export function getPatrolSiteSetup(siteId: number) {
  return request<PatrolSiteSetup>(`/patrols/sites/${siteId}/setup`);
}

/** patrols.manage. Saves the whole setup in one transaction; never activates it. */
export function savePatrolSiteSetup(siteId: number, input: PatrolSiteSetupInput) {
  return request<PatrolSiteSetup>(`/patrols/sites/${siteId}/setup`, { method: 'PUT', body: JSON.stringify(input) });
}

/** patrols.manage. Activation: 422 PATROL_SETUP_INCOMPLETE (details.checklist) unless the checklist is complete. */
export function activatePatrolSiteSetup(siteId: number) {
  return request<PatrolSiteSetup>(`/patrols/sites/${siteId}/setup/confirm`, { method: 'POST' });
}

/** patrols.manage. The authorised test scan of a printed label: the scanned text, checked by the server. */
export function confirmPatrolCheckpoint(checkpointId: number, input: { scanPayload: string; siteId?: number }) {
  return request<PatrolCheckpoint>(`/patrols/checkpoints/${checkpointId}/confirm`, { method: 'POST', body: JSON.stringify(input) });
}

/** patrols.view. Clients → sites → site-local days with patrols (counts only). Default range: the last 7 days. */
export function getPatrolEvidenceTree(params: { clientId?: number | null; siteId?: number | null; from?: string | null; to?: string | null } = {}) {
  return request<PatrolEvidenceTree>(`/patrols/evidence/tree${patrolQuery(params)}`);
}

/** patrols.view (photos only with patrols.evidence). One site's patrols on one site-local day, QR-only patrols included. */
export function getPatrolEvidencePatrols(params: { siteId: number; date: string; photos?: 'all' | 'only' }) {
  return request<PatrolEvidencePatrols>(`/patrols/evidence/patrols${patrolQuery(params)}`);
}

/**
 * patrols.evidence. The verified photo with the S4 stamp, derived by the server per request (audited, never stored).
 * Fetched with the session like any API call and handed back as an in-memory data URI for display: no link is issued,
 * logged or kept, and the original photo is untouched.
 */
export async function getPatrolEvidenceStampedImage(evidenceId: number): Promise<{ evidenceId: number; dataUri: string }> {
  const path = `/patrols/evidence/${evidenceId}/stamped`;
  const send = () => fetch(apiUrl(path), { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
  let response = await send();
  if (response.status === 401 && (accessToken || refreshToken)) {
    if ((await refreshAccessToken()) === 'renewed') response = await send();
  }
  if (!response.ok) throw new ApiError(response.status, response.statusText, await parseResponseBody(response));
  const blob = await response.blob();
  const dataUri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The stamped photo could not be read.'));
    reader.readAsDataURL(blob);
  });
  return { evidenceId, dataUri };
}

/** patrols.holds. Active holds by default; 'all' includes released ones. */
export function listPatrolHolds(status: 'active' | 'all' = 'active') {
  return request<PatrolHold[]>(`/patrols/holds${patrolQuery({ status })}`);
}

export function placePatrolHold(input: PatrolHoldInput) {
  return request<PatrolHold>('/patrols/holds', { method: 'POST', body: JSON.stringify(input) });
}

export function releasePatrolHold(id: number, reason: string) {
  return request<PatrolHold>(`/patrols/holds/${id}/release`, { method: 'POST', body: JSON.stringify({ reason }) });
}

/** patrols.holds (Owner / Admin). Exceptional offline recovery grants (#68): active ones by default, 'all' includes ended ones. */
export function listPatrolRecoveryGrants(status: 'active' | 'all' = 'active') {
  return request<PatrolRecoveryGrant[]>(`/patrols/recovery-grants${patrolQuery({ status })}`);
}

export function issuePatrolRecoveryGrant(input: PatrolRecoveryGrantInput) {
  return request<PatrolRecoveryGrant>('/patrols/recovery-grants', { method: 'POST', body: JSON.stringify(input) });
}

export function revokePatrolRecoveryGrant(id: number, reason: string) {
  return request<PatrolRecoveryGrant>(`/patrols/recovery-grants/${id}/revoke`, { method: 'POST', body: JSON.stringify({ reason }) });
}

/** patrols.holds. Live storage metering per site, exports and totals. */
export function getPatrolStorageUsage() {
  return request<PatrolStorageUsage>('/patrols/storage-usage');
}

/** patrols.holds. A bulk ZIP export request (202: queued). */
export function requestPatrolExport(input: PatrolExportInput) {
  return request<PatrolExport>('/patrols/exports', { method: 'POST', body: JSON.stringify(input) });
}

export function listPatrolExports() {
  return request<PatrolExport[]>('/patrols/exports');
}

/** patrols.holds. A short-lived, audited link to a ready export ZIP. Opened at once; never kept. */
export function getPatrolExportLink(id: number) {
  return request<PatrolSignedLink & { exportId: number }>(`/patrols/exports/${id}/download`);
}

// ─── Patrols on the Guard's phone (Patrols P1-E) ───────────────────────────────────────────────────────────────────
// Guard-only routes (security-backend-nest/src/patrol/patrol-guard.controller.ts and the evidence Guard controller).
// These are called by the outbox engine (src/components/guard/patrol/patrolOutbox.ts) with bodies it stored before
// sending; none of them ever carries a location. The presigned PUT itself is NOT sent through request(): it goes straight
// to storage with exactly the headers the server signed (src/services/patrolNative.ts).

export function getMyPatrolPlan(shiftId: number) {
  return request<GuardPatrolPlan>(`/patrols/mine/plan${patrolQuery({ shiftId })}`);
}

export function getMyPatrolRuns(shiftId: number) {
  return request<GuardPatrolRun[]>(`/patrols/mine/runs${patrolQuery({ shiftId })}`);
}

export function startGuardPatrolRun(body: Record<string, unknown>) {
  return request<PatrolRun>('/patrols/runs', { method: 'POST', body: JSON.stringify(body) });
}

export function recordGuardPatrolVisit(runId: number, body: Record<string, unknown>) {
  return request<PatrolVisit>(`/patrols/runs/${runId}/visits`, { method: 'POST', body: JSON.stringify(body) });
}

export function completeGuardPatrolRun(runId: number, body: Record<string, unknown>) {
  return request<PatrolRun>(`/patrols/runs/${runId}/complete`, { method: 'POST', body: JSON.stringify(body) });
}

/** The upload intent: the evidence record and a short-lived presigned PUT (null once settled). The URL is never stored. */
export function requestGuardPatrolEvidenceUpload(runId: number, body: Record<string, unknown>) {
  return request<GuardEvidenceUploadIntent>(`/patrols/runs/${runId}/evidence`, { method: 'POST', body: JSON.stringify(body) });
}

export function completeGuardPatrolEvidence(evidenceId: number) {
  return request<PatrolEvidence>(`/patrols/evidence/${evidenceId}/complete`, { method: 'POST' });
}
