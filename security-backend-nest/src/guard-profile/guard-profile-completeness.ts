/**
 * Platform Admin operational completeness for a Guard profile. Mirrors the fields a Guard must
 * supply before the profile is usable (name, phone, SIA licence and expiry, right-to-work status
 * and, unless the status has no expiry, a right-to-work expiry). Counts and list filters use this
 * one rule so the overview and the Guard directory cannot disagree.
 */
export const NO_EXPIRY_RTW_STATUSES = ['permanent', 'indefinite', 'settled', 'british', 'citizen', 'no_expiry'] as const;

export type GuardProfileCompletenessInput = {
  fullName?: string | null;
  phone?: string | null;
  siaLicenseNumber?: string | null;
  siaExpiryDate?: string | null;
  rightToWorkStatus?: string | null;
  rightToWorkExpiryDate?: string | null;
};

export function hasSiaLicence(guard?: GuardProfileCompletenessInput | null): boolean {
  return Boolean(guard?.siaLicenseNumber?.trim());
}

export function isAdminGuardProfileComplete(guard?: GuardProfileCompletenessInput | null): boolean {
  if (!guard?.fullName?.trim() || !guard.phone?.trim() || !hasSiaLicence(guard)) return false;
  if (!guard.siaExpiryDate) return false;
  const rightToWork = guard.rightToWorkStatus?.trim().toLocaleLowerCase();
  if (!rightToWork) return false;
  return (NO_EXPIRY_RTW_STATUSES as readonly string[]).includes(rightToWork) || Boolean(guard.rightToWorkExpiryDate);
}

/** SQL predicate matching isAdminGuardProfileComplete, for privacy-safe overview counts. */
export const GUARD_PROFILE_COMPLETE_SQL = `(
  TRIM(COALESCE(g."fullName", '')) <> ''
  AND TRIM(COALESCE(g.phone, '')) <> ''
  AND TRIM(COALESCE(g."siaLicenseNumber", '')) <> ''
  AND g."siaExpiryDate" IS NOT NULL
  AND TRIM(COALESCE(g."rightToWorkStatus", '')) <> ''
  AND (
    LOWER(TRIM(g."rightToWorkStatus")) IN ('permanent', 'indefinite', 'settled', 'british', 'citizen', 'no_expiry')
    OR g."rightToWorkExpiryDate" IS NOT NULL
  )
)`;
