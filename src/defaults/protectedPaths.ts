import * as fs from 'fs';
import * as path from 'path';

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
] as const;

function foldCase(value: string): string {
  // Windows paths are case-insensitive; POSIX paths are not. Lowercasing on
  // POSIX would widen the protected set by treating /A as /a.
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

/**
 * Canonicalize a path whose final components may not exist yet (a new file in
 * a protected directory). Resolves the nearest existing ancestor, then appends
 * the remainder, so `..` traversal and symlinked parents are already applied.
 */
function canonicalize(input: string): string | null {
  const absolute = path.resolve(input);
  let existing = absolute;
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) return null;
    existing = parent;
  }
  try {
    const real = fs.realpathSync(existing);
    return path.join(real, path.relative(existing, absolute));
  } catch {
    return null;
  }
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
 * Fails open: when a path cannot be resolved it is not reported as protected.
 * That is safe because every caller also enforces an allowed-roots containment
 * check, which fails closed on the same unresolved path.
 */
export function isProtectedPath(
  candidate: string | undefined,
  protectedPathRoots: readonly string[] | undefined,
): boolean {
  if (!candidate || !protectedPathRoots || protectedPathRoots.length === 0) return false;

  const target = canonicalize(candidate);
  if (!target) return false;

  return protectedPathRoots.some((root) => {
    const resolved = canonicalize(root);
    if (!resolved) return false;
    const relative = path.relative(foldCase(resolved), foldCase(target));
    return (
      relative === '' ||
      (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
    );
  });
}
