import * as path from 'path';
import { canonicalizePath } from '../engine/pathGuard';

/**
 * Paths Permiscope owns, or that configure the agent Permiscope governs.
 * A governed action must never write them: an agent that can rewrite its own
 * policy, audit log or hook configuration has escaped the gate (ADR-0001).
 */
export const PROTECTED_RELATIVE_PATHS = [
  '.permiscope',
  '.claude',
  '.cursor',
  '.codex',
  '.opencode',
  'opencode.json',
  'opencode.jsonc',
  // Git config/hooks execute helper programs for allowlisted git commands.
  '.git/config',
  '.git/hooks',
  // The gateway's default audit log location (./logs/audit.log + head).
  'logs/audit.log',
  'logs/audit.log.head',
] as const;

function foldCase(value: string): string {
  // Windows paths are case-insensitive; POSIX paths are not. Lowercasing on
  // POSIX would widen the protected set by treating /A as /a.
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

/** Absolute protected roots for one workspace. Entries need not exist yet. */
export function protectedRoots(
  workspaceRoot: string,
  entries: readonly string[] = PROTECTED_RELATIVE_PATHS,
): string[] {
  const root = path.resolve(workspaceRoot);
  return entries.map((entry) => path.resolve(root, entry));
}

/**
 * True when the candidate resolves inside one of the protected roots.
 *
 * Canonicalization is component-wise and dangling-link aware
 * (`canonicalizePath`): a broken symlink pointing into a protected directory
 * still resolves to its target and is reported protected (#339).
 *
 * Fails open only when a path cannot be resolved at all (e.g. a symlink loop):
 * every caller also enforces an allowed-roots containment check, which fails
 * closed on the same unresolved path.
 */
export function isProtectedPath(
  candidate: string | undefined,
  protectedPathRoots: readonly string[] | undefined,
): boolean {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  if (!protectedPathRoots || protectedPathRoots.length === 0) return false;

  const target = canonicalizePath(candidate);
  if (!target) return false;

  return protectedPathRoots.some((root) => {
    const resolved = canonicalizePath(root);
    if (!resolved) return false;
    const relative = path.relative(foldCase(resolved), foldCase(target));
    return (
      relative === '' ||
      (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
    );
  });
}
