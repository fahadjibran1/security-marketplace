/**
 * Platform Admin → Guard email correction: the words and checks the screen uses. The backend enforces
 * every rule; this only explains them and catches empty or mismatched fields before a request is sent.
 */

export const EMAIL_CORRECTION_VERIFICATION_METHODS: ReadonlyArray<{ value: EmailCorrectionVerificationMethod; label: string }> = [
  { value: 'sia_licence_and_identity', label: 'SIA licence and identity documents checked' },
  { value: 'phone_and_identity', label: 'Phone number and identity checked' },
  { value: 'in_person', label: 'Verified in person' },
  { value: 'other_verified', label: 'Verified another way' },
];

export type EmailCorrectionVerificationMethod =
  | 'sia_licence_and_identity'
  | 'phone_and_identity'
  | 'in_person'
  | 'other_verified';

export const EMAIL_CORRECTION_REASON_MAX = 300;

export function lookupQueryError(query: string): string | null {
  const value = query.trim();
  if (!value) return 'Enter the Guard\'s email address or 16-digit SIA licence number.';
  if (value.includes('@')) return null;
  if (/^\d{16}$/.test(value)) return null;
  return 'Enter a full email address or a 16-digit SIA licence number.';
}

export function replacementEmailError(currentEmail: string, replacementEmail: string): string | null {
  const next = replacementEmail.trim();
  if (!next) return 'Enter the replacement email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) return 'Enter a valid replacement email address.';
  if (next.toLowerCase() === currentEmail.trim().toLowerCase()) {
    return 'The replacement email is the same as the address already on the account.';
  }
  return null;
}

export function correctionReasonError(reason: string): string | null {
  const value = reason.trim();
  if (!value) return 'Record why this email correction is needed.';
  if (value.length > EMAIL_CORRECTION_REASON_MAX) return `Keep the reason to ${EMAIL_CORRECTION_REASON_MAX} characters.`;
  return null;
}

export function registrationEmailsMatch(email: string, confirmEmail: string): boolean {
  return email.trim().toLowerCase() === confirmEmail.trim().toLowerCase();
}

export function registrationConfirmEmailError(email: string, confirmEmail: string): string | null {
  if (!confirmEmail.trim()) return 'Confirm the email address.';
  if (!registrationEmailsMatch(email, confirmEmail)) return 'The two email addresses do not match.';
  return null;
}

const CODE_MESSAGES: Record<string, string> = {
  GUARD_EMAIL_CORRECTION_NOT_FOUND: 'No Guard account matches that identifier.',
  GUARD_EMAIL_CORRECTION_NOT_GUARD: 'Email correction is only available for Guard accounts.',
  GUARD_EMAIL_CORRECTION_DELETED: 'This account has been deleted and its email cannot be corrected.',
  GUARD_EMAIL_CORRECTION_SAME_EMAIL: 'The replacement email is the same as the address already on the account.',
  GUARD_EMAIL_CORRECTION_EMAIL_TAKEN: 'That email address is already registered to another S4 account.',
  GUARD_EMAIL_CORRECTION_IDENTITY_NOT_CONFIRMED: 'Confirm that the Guard\'s identity was verified before starting an email correction.',
  MFA_REQUIRED: 'Sign in with two-step verification before correcting a Guard email address.',
};

export function emailCorrectionError(code: string | null, fallback: string): string {
  return (code && CODE_MESSAGES[code]) || fallback;
}
