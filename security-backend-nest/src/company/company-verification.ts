/**
 * SEC-PUBLIC-03: the S4 company verification lifecycle.
 *
 * Self-registered companies start PENDING_VERIFICATION. Only an S4 platform administrator moves a company between
 * states (PUT /admin/companies/:companyId/verification, audited). Only an APPROVED company may perform operational
 * actions (CompanyApprovalInterceptor) or be discovered by Guards (job discovery, invitations, applications).
 *
 *   pending_verification ──approve──▶ approved ──suspend──▶ suspended ──approve──▶ approved
 *            │                                                  │
 *            └──reject──▶ rejected ──reopen──▶ pending_verification
 *
 * S4-003: approve (including reinstate) is refused unless the structured verification record has the mandatory
 * evidence-backed checks. A rejected company cannot be approved directly: it must return to pending and the
 * evidence must be reviewed again. An approved company that changes its name, company number or address is
 * returned to pending_verification for re-review.
 *
 * Kept apart from the legacy `companies.status` column (onboarding / active / inactive / suspended), which nothing
 * reads and whose production values are not known; Migration 76 does not touch it.
 */
export enum CompanyVerificationStatus {
  PENDING_VERIFICATION = 'pending_verification',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  SUSPENDED = 'suspended',
}

export const COMPANY_VERIFICATION_STATUSES = Object.values(CompanyVerificationStatus);

/** The transitions an administrator may make. Anything else is refused (409), so a decision is never silently undone. */
export const COMPANY_VERIFICATION_TRANSITIONS: Readonly<Record<CompanyVerificationStatus, readonly CompanyVerificationStatus[]>> = {
  [CompanyVerificationStatus.PENDING_VERIFICATION]: [CompanyVerificationStatus.APPROVED, CompanyVerificationStatus.REJECTED],
  [CompanyVerificationStatus.APPROVED]: [CompanyVerificationStatus.SUSPENDED],
  [CompanyVerificationStatus.SUSPENDED]: [CompanyVerificationStatus.APPROVED, CompanyVerificationStatus.REJECTED],
  // Rejected → approved is not a permitted administrator transition. The company asks for reconsideration
  // (rejected → pending_verification) and the evidence is reviewed again before any later approval.
  [CompanyVerificationStatus.REJECTED]: [CompanyVerificationStatus.PENDING_VERIFICATION],
};

/** A rejection or suspension must tell the company why (shown to it as `verificationNote`). */
export const COMPANY_VERIFICATION_REASON_REQUIRED: readonly CompanyVerificationStatus[] = [
  CompanyVerificationStatus.REJECTED,
  CompanyVerificationStatus.SUSPENDED,
];

export function isCompanyApproved(company: { verificationStatus?: CompanyVerificationStatus | string | null } | null | undefined): boolean {
  return company?.verificationStatus === CompanyVerificationStatus.APPROVED;
}

/** The error code every refusal carries, so the apps can show the verification state instead of a generic error. */
export const COMPANY_NOT_APPROVED_CODE = 'COMPANY_NOT_APPROVED';

/** Approve / reinstate refused because mandatory evidence-backed checks are missing. */
export const COMPANY_VERIFICATION_EVIDENCE_REQUIRED = 'COMPANY_VERIFICATION_EVIDENCE_REQUIRED';

export const COMPANIES_HOUSE_STATUSES = ['unchecked', 'verified', 'mismatch', 'not_applicable'] as const;
export type CompaniesHouseStatus = (typeof COMPANIES_HOUSE_STATUSES)[number];

export const REPRESENTATIVE_VERIFICATION_STATUSES = ['unchecked', 'verified', 'failed'] as const;
export type RepresentativeVerificationStatus = (typeof REPRESENTATIVE_VERIFICATION_STATUSES)[number];

export const COMPANY_IDENTITY_FIELDS = ['name', 'companyNumber', 'address'] as const;

export type CompanyVerificationEvidenceLike = {
  companiesHouseStatus?: string | null;
  companiesHouseNumberChecked?: string | null;
  companiesHouseCheckedAt?: Date | string | null;
  representativeName?: string | null;
  representativeRole?: string | null;
  representativeVerificationStatus?: string | null;
  evidenceVerified?: boolean | null;
} | null | undefined;

const filled = (value: unknown): boolean => typeof value === 'string' && value.trim().length > 0;

/** Mandatory checks that must be recorded before a company may be approved. Empty means the checklist is complete. */
export function mandatoryEvidenceGaps(record: CompanyVerificationEvidenceLike): string[] {
  if (!record) return ['verification record', 'Companies House check', 'authorised representative check', 'reviewer confirmation'];
  const gaps: string[] = [];
  if (record.companiesHouseStatus !== 'verified') gaps.push('Companies House check');
  if (!filled(record.companiesHouseNumberChecked)) gaps.push('company number checked');
  if (!record.companiesHouseCheckedAt) gaps.push('Companies House check date');
  if (!filled(record.representativeName)) gaps.push('authorised representative name');
  if (!filled(record.representativeRole)) gaps.push('authorised representative role');
  if (record.representativeVerificationStatus !== 'verified') gaps.push('authorised representative check');
  if (record.evidenceVerified !== true) gaps.push('reviewer confirmation');
  return gaps;
}

export function isChecklistComplete(record: CompanyVerificationEvidenceLike): boolean {
  return mandatoryEvidenceGaps(record ? { ...record, evidenceVerified: true } : record).length === 0;
}

export function identityFieldsChanged(
  before: { name?: string | null; companyNumber?: string | null; address?: string | null },
  dto: { name?: string; companyNumber?: string; address?: string },
): boolean {
  return COMPANY_IDENTITY_FIELDS.some((field) => {
    if (dto[field] === undefined) return false;
    return String(dto[field] ?? '').trim() !== String(before[field] ?? '').trim();
  });
}
