import { canonicalizePath } from '../engine/pathGuard';

/**
 * Names that make a file sensitive enough to ask a person before it is read or
 * written. Shared by the library default and the host hook default so the two
 * cannot drift (ADR-0042).
 *
 * Matching runs on the canonicalized path (#339): a symlink whose name looks
 * innocent but resolves to `.env` is still sensitive. Canonicalization is
 * component-wise and dangling-link aware.
 */
const SENSITIVE_MARKERS = [
  '.env',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
  'shadow',
  'passwd',
  '.pem',
  '.key',
  '.npmrc',
  '.netrc',
  'credentials',
  'private-key',
  'private_key',
] as const;

export function isSensitivePath(input: string | undefined): boolean {
  if (typeof input !== 'string' || input.length === 0) return false;
  const resolved = canonicalizePath(input) ?? input;
  const value = resolved.toLowerCase();
  return SENSITIVE_MARKERS.some((marker) => value.includes(marker));
}
