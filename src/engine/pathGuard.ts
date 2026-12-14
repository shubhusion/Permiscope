import * as fs from 'fs';
import * as path from 'path';

function resolveRoot(input: string): string | null {
  try {
    return fs.realpathSync(path.resolve(input));
  } catch {
    return null;
  }
}

function normalizeForComparison(value: string): string {
  // Windows paths are case-insensitive; POSIX paths are not. Lowercasing on
  // POSIX would *widen* access by treating /TMP as /tmp.
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

/**
 * Canonicalize a path the way the kernel would: resolve symlinks component by
 * component (including dangling links, via lstat/readlink), apply `..` only
 * after the symlink that precedes it has been resolved, and append any
 * not-yet-existing tail lexically. Returns null on symlink loops or errors.
 * Fail-closed callers treat null as "not contained / not allowed".
 *
 * Implementation note: paths handed to lstat/realpath never contain `..` or
 * unresolved symlink components — the walker maintains a clean resolved
 * prefix — so OS-level lexical normalization cannot change the result.
 */
export function canonicalizePath(input: string): string | null {
  if (typeof input !== 'string' || input.length === 0) return null;
  // Make absolute WITHOUT collapsing `..` (path.resolve would do it lexically,
  // before symlink resolution — the wrong order).
  const rawAbsolute = path.isAbsolute(input) ? input : `${process.cwd()}${path.sep}${input}`;
  const separator = process.platform === 'win32' ? /[\\/]+/ : /\/+/;
  const { root } = path.parse(rawAbsolute);
  const initial = rawAbsolute
    .slice(root.length)
    .split(separator)
    .filter((segment) => segment.length > 0 && segment !== '.');

  const resolved: string[] = [];
  let queue = [...initial];
  for (let links = 0; queue.length > 0;) {
    const segment = queue.shift() as string;
    if (segment === '..') {
      resolved.pop();
      continue;
    }
    const current = path.join(root, ...resolved, segment);
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(current);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') return null;
      // Not (yet) existing: keep the component; later `..` segments still
      // operate on the resolved prefix, matching kernel behaviour.
      resolved.push(segment);
      continue;
    }
    if (stat.isSymbolicLink()) {
      links += 1;
      if (links > 40) return null;
      let target: string;
      try {
        target = fs.readlinkSync(current);
      } catch {
        return null;
      }
      const targetAbsolute = path.isAbsolute(target)
        ? target
        : path.join(root, ...resolved, target);
      const targetRoot = path.parse(targetAbsolute).root;
      const targetSegments = targetAbsolute
        .slice(targetRoot.length)
        .split(separator)
        .filter((part) => part.length > 0 && part !== '.');
      if (path.isAbsolute(target)) resolved.length = 0;
      queue = [...targetSegments, ...queue];
      continue;
    }
    resolved.push(segment);
  }
  return path.join(root, ...resolved);
}

/** Resolve traversal and symlinks; a missing target resolves via its nearest existing parent. */
function resolveForCheck(input: string): string | null {
  if (typeof input !== 'string') return null;
  return canonicalizePath(input);
}

export type GuardedPathResult = { ok: true; path: string } | { ok: false; reason: string };

/**
 * Canonicalize a file path immediately before use and verify containment again.
 * The canonical path is what callers should open, so swapping a symlink after
 * policy evaluation cannot redirect the write outside the approved roots.
 */
export function resolveGuardedPath(
  inputPath: string | undefined,
  allowedPaths: string[] | undefined,
): GuardedPathResult {
  if (!inputPath) return { ok: false, reason: 'Missing path parameter' };
  if (!allowedPaths || allowedPaths.length === 0) {
    return { ok: false, reason: 'No allowed roots configured' };
  }

  const absolute = path.resolve(inputPath);
  let target: string;
  try {
    target = fs.realpathSync(absolute);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      return { ok: false, reason: 'Path cannot be resolved' };
    }
    // Nearest-existing-ancestor walk (dangling-link aware): a missing
    // intermediate directory must not throw out of the gateway (#339).
    const canonical = canonicalizePath(inputPath);
    if (!canonical) return { ok: false, reason: 'Path cannot be resolved' };
    // A symlink as the final component would redirect the write after open.
    try {
      const rawAbsolute = path.isAbsolute(inputPath)
        ? inputPath
        : `${process.cwd()}${path.sep}${inputPath}`;
      const parentCanonical =
        canonicalizePath(path.dirname(rawAbsolute)) ?? path.dirname(canonical);
      const finalCandidate = path.join(parentCanonical, path.basename(rawAbsolute));
      if (fs.lstatSync(finalCandidate).isSymbolicLink()) {
        return { ok: false, reason: 'Refusing to write through a symbolic link' };
      }
    } catch (inspectError) {
      if ((inspectError as NodeJS.ErrnoException).code !== 'ENOENT') {
        return { ok: false, reason: 'Path cannot be inspected' };
      }
    }
    target = canonical;
  }

  const inside = allowedPaths.some((allowed) => {
    const root = resolveRoot(allowed);
    if (!root) return false;
    const relative = path.relative(normalizeForComparison(root), normalizeForComparison(target));
    return (
      relative === '' ||
      (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
    );
  });
  if (!inside) return { ok: false, reason: 'Resolved path is outside the allowed roots' };
  return { ok: true, path: target };
}

/** True when the path resolves inside at least one configured root. Fails closed. */
export function isPathWithin(
  inputPath: string | undefined,
  allowedPaths: string[] | undefined,
): boolean {
  if (!allowedPaths || allowedPaths.length === 0) return false;
  if (!inputPath) return false;

  const target = resolveForCheck(inputPath);
  if (!target) return false;

  return allowedPaths.some((allowed) => {
    // A configured root must exist. Widening a missing root to its nearest
    // existing ancestor would silently expand e.g. C:\tmp to C:\.
    const root = resolveRoot(allowed);
    if (!root) return false;

    const relative = path.relative(normalizeForComparison(root), normalizeForComparison(target));
    return (
      relative === '' ||
      (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
    );
  });
}
