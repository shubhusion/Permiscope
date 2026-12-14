/**
 * Names that make a file sensitive enough to ask a person before it is read or
 * written. Shared by the library default and the host hook default so the two
 * cannot drift (ADR-0042).
 */
const SENSITIVE_MARKERS = ['.env', 'id_rsa', 'shadow', 'passwd', '.pem', '.key'] as const;

export function isSensitivePath(input: string | undefined): boolean {
  const value = (input ?? '').toLowerCase();
  return SENSITIVE_MARKERS.some((marker) => value.includes(marker));
}
