/**
 * Email handling for authentication. Submitted addresses are trimmed. New accounts and replacement
 * addresses are stored in lowercase so uniqueness is case-insensitive going forward. Existing rows that
 * were stored with mixed case are left unchanged: lookup tries the trimmed value first, then a unique
 * case-insensitive match.
 */

export function trimEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Trim and lowercase. Used when writing a new address (registration, email correction). */
export function canonicalEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function emailsMatchInsensitive(left: string, right: string): boolean {
  return canonicalEmail(left) === canonicalEmail(right);
}
