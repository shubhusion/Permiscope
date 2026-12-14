import * as fs from 'fs';
import * as path from 'path';
import stringify from 'fast-json-stable-stringify';
import { loadPolicyFile } from '../policy/loadPolicy';
import { createHookPolicy } from '../defaults/hookPolicy';
import { AuditLogger } from '../logging/AuditLogger';
import { resolveHookLogDir } from '../hooks/decisions';

export type Host = 'claude' | 'cursor' | 'codex' | 'opencode';

interface HostConfig {
  file: string;
  markers: string[];
  config: Record<string, unknown>;
}

const CLAUDE_CONFIG = {
  hooks: {
    PreToolUse: [
      {
        matcher: 'Bash|PowerShell|Write|Edit|Read|NotebookEdit|NotebookRead|Glob|Grep|WebFetch',
        hooks: [
          {
            type: 'command',
            command: 'npx',
            args: ['--no-install', 'permiscope', 'hook'],
            timeout: 30,
          },
        ],
      },
    ],
  },
};

const CURSOR_CONFIG = {
  version: 1,
  hooks: {
    beforeShellExecution: [
      {
        // No matcher: Cursor tests a matcher against the full command string, and
        // without one the hook fires for every shell command. A substring list
        // missed bash/sh/pwsh/bun/deno/go/cargo/perl/ruby entirely (#329).
        command: 'npx --no-install permiscope hook cursor',
        timeout: 30,
        failClosed: true,
      },
    ],
    beforeReadFile: [{ command: 'npx --no-install permiscope hook cursor', failClosed: true }],
    // Dedicated MCP permission hook: `ask` is enforced here, unlike preToolUse (#343).
    beforeMCPExecution: [{ command: 'npx --no-install permiscope hook cursor', failClosed: true }],
    preToolUse: [
      {
        command: 'npx --no-install permiscope hook cursor',
        matcher: 'Shell|Read|Write|Edit|Delete|Grep|MCP:',
        failClosed: true,
      },
    ],
  },
};

const CODEX_CONFIG = {
  hooks: {
    PreToolUse: [
      {
        matcher: 'Bash|apply_patch|Write|Edit|mcp__.*',
        hooks: [
          {
            type: 'command',
            command: 'npx --no-install permiscope hook codex',
            timeout: 30,
            statusMessage: 'Checking Permiscope policy',
          },
        ],
      },
    ],
    PermissionRequest: [
      {
        matcher: 'Bash|apply_patch|Write|Edit',
        hooks: [{ type: 'command', command: 'npx --no-install permiscope hook codex' }],
      },
    ],
  },
};

const OPENCODE_CONFIG = {
  plugins: [{ package: 'permiscope-opencode-plugin', options: { approvalMode: 'deny' } }],
};

export const HOST_CONFIGS: Record<Host, HostConfig> = {
  claude: { file: '.claude/settings.json', markers: ['.claude'], config: CLAUDE_CONFIG },
  cursor: { file: '.cursor/hooks.json', markers: ['.cursor'], config: CURSOR_CONFIG },
  codex: { file: '.codex/hooks.json', markers: ['.codex'], config: CODEX_CONFIG },
  opencode: {
    file: 'opencode.json',
    markers: ['.opencode', 'opencode.json'],
    config: OPENCODE_CONFIG,
  },
};

export function detectHosts(root: string): Host[] {
  return (Object.keys(HOST_CONFIGS) as Host[]).filter((host) =>
    HOST_CONFIGS[host].markers.some((marker) => fs.existsSync(path.join(root, marker))),
  );
}

function isHost(value: string): value is Host {
  return Object.prototype.hasOwnProperty.call(HOST_CONFIGS, value);
}

/** Detect one host. Multiple or zero markers require a choice or an explicit flag. */
export function detectHost(root: string, explicit?: string): Host | null {
  if (explicit !== undefined) return isHost(explicit) ? explicit : null;
  const found = detectHosts(root);
  return found.length === 1 ? found[0] : null;
}

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

/** True when the project has the local permiscope package hooks will execute. */
export function hasLocalPermiscope(root: string): boolean {
  return fs.existsSync(path.join(root, 'node_modules', 'permiscope', 'package.json'));
}

/** Package manager detection by lockfile, defaulting to npm (ADR-0041). */
export function detectPackageManager(root: string): PackageManager {
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(root, 'bun.lockb')) || fs.existsSync(path.join(root, 'bun.lock'))) {
    return 'bun';
  }
  return 'npm';
}

/** Exact pinned dev-dependency install command for this workspace (ADR-0041). */
export function localInstallCommand(root: string, host?: Host): string {
  const packages = host === 'opencode' ? 'permiscope permiscope-opencode-plugin' : 'permiscope';
  switch (detectPackageManager(root)) {
    case 'pnpm':
      return `pnpm add --save-dev --save-exact ${packages}`;
    case 'yarn':
      return `yarn add --dev --exact ${packages}`;
    case 'bun':
      return `bun add --dev --exact ${packages}`;
    default:
      return `npm install --save-dev --save-exact ${packages}`;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Merge by appending unique array items; never remove or overwrite existing
 * configuration (#341): scalars and type-mismatched subtrees from the user's
 * file always win over template values, and de-duplication uses stable
 * stringification so key-reordered duplicates are not installed twice.
 */
export function mergeConfig(existing: unknown, incoming: unknown): unknown {
  if (Array.isArray(existing) && Array.isArray(incoming)) {
    const merged = [...existing];
    const seen = new Set(merged.map((entry) => stringify(entry)));
    for (const item of incoming) {
      const key = stringify(item);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    return merged;
  }
  if (isObject(existing) && isObject(incoming)) {
    const merged: Record<string, unknown> = { ...existing };
    for (const [key, value] of Object.entries(incoming)) {
      merged[key] = key in merged ? mergeConfig(merged[key], value) : value;
    }
    return merged;
  }
  return existing;
}

export interface InitPlan {
  host: Host;
  root: string;
  file: string;
  before: string;
  after: string;
  /** True when the config file did not exist at plan time (undo may delete it). */
  createdFile: boolean;
  warning?: string;
}

/** Provenance record written by applyInit so undo knows whether init created the file (#341). */
interface InitStateRecord {
  created: boolean;
  host: string;
}

function initStatePath(root: string): string {
  return path.join(root, '.permiscope', 'init-state.json');
}

function readInitState(root: string): Record<string, InitStateRecord> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(initStatePath(root), 'utf-8'));
    if (!isObject(parsed)) return {};
    const records = (parsed as { records?: unknown }).records;
    return isObject(records) ? (records as Record<string, InitStateRecord>) : {};
  } catch {
    return {};
  }
}

function writeInitState(root: string, records: Record<string, InitStateRecord>): void {
  const target = initStatePath(root);
  if (Object.keys(records).length === 0) {
    fs.rmSync(target, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  writeFileAtomic(target, `${JSON.stringify({ version: 1, records }, null, 2)}\n`);
}

/** Atomic replace via a sibling temp file + rename (shared-config safety, #341). */
function writeFileAtomic(file: string, content: string): void {
  const temporary = `${file}.permiscope-tmp-${process.pid}`;
  try {
    fs.writeFileSync(temporary, content, 'utf-8');
    fs.renameSync(temporary, file);
  } catch (error) {
    try {
      fs.rmSync(temporary, { force: true });
    } catch {
      // Best-effort cleanup; the original error is the useful one.
    }
    throw error;
  }
}

/** Refuse to apply a stale plan over edits made after the preview (#341). */
function assertPlanCurrent(file: string, before: string): void {
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
  if (current.trim() !== before.trim()) {
    throw new Error(
      `Config changed since the preview (${file}); rerun init/undo so the new content is reviewed.`,
    );
  }
}

export function planInit(root: string, host: Host): InitPlan {
  const config = HOST_CONFIGS[host];
  const filePath = path.join(root, config.file);
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8').trim() : '';
  let parsed: Record<string, unknown> = {};
  if (existing) {
    try {
      const value: unknown = JSON.parse(existing);
      if (!isObject(value)) throw new Error('config is not an object');
      parsed = value;
    } catch {
      throw new Error(`Cannot parse ${config.file}; refusing to overwrite it`);
    }
  }
  const merged = mergeConfig(parsed, config.config) as Record<string, unknown>;
  let warning: string | undefined;
  if (host === 'opencode') {
    if (
      !fs.existsSync(path.join(root, '.opencode', 'plugins', 'permiscope')) &&
      !fs.existsSync(path.join(root, 'node_modules', 'permiscope-opencode-plugin'))
    ) {
      warning = 'Install permiscope-opencode-plugin locally before starting OpenCode.';
    }
  } else if (!hasLocalPermiscope(root)) {
    // ADR-0041: generated hooks run the local copy only (--no-install), so a
    // missing local install would fail closed at hook time. Say so up front.
    warning = `Permiscope is not installed locally; install it pinned first: ${localInstallCommand(root, host)}`;
  }
  return {
    host,
    root,
    file: filePath,
    before: existing,
    after: `${JSON.stringify(merged, null, 2)}\n`,
    createdFile: !fs.existsSync(filePath),
    warning,
  };
}

export function applyInit(plan: InitPlan): void {
  assertPlanCurrent(plan.file, plan.before);
  fs.mkdirSync(path.dirname(plan.file), { recursive: true });
  writeFileAtomic(plan.file, plan.after);
  try {
    const records = readInitState(plan.root);
    records[plan.file] = { created: plan.createdFile, host: plan.host };
    writeInitState(plan.root, records);
  } catch {
    // Provenance is best-effort: without it, undo conservatively keeps a
    // skeleton file instead of deleting it.
  }
}

export interface UndoPlan {
  host: Host;
  root: string;
  file: string;
  before: string;
  /** File content after undo; `null` removes the file (init created it). */
  after: string | null;
  /** Descriptions of Permiscope entries removed. */
  removed: string[];
  /** Descriptions of entries left behind, e.g. a teammate's own hooks. */
  kept: string[];
  /** True only when init-state provenance says init created the file (#341). */
  createdByInit?: boolean;
}

const PERMISCOPE_MARKERS = ['permiscope@latest', 'permiscope hook', 'permiscope-opencode-plugin'];

/**
 * A string belongs to a Permiscope hook entry when it names the package as a
 * standalone token — pinned (`permiscope@2.2.3 hook …`), unversioned
 * (`--no-install permiscope hook …`, Claude `args: ['permiscope']`), or the
 * OpenCode plugin. A teammate's unrelated `my-permiscope-thing` does not match.
 */
function hasPermiscopeMarker(entry: string): boolean {
  return (
    PERMISCOPE_MARKERS.some((marker) => entry.includes(marker)) ||
    /(^|[\s/"'])permiscope(@[\w.+-]+)?($|[\s/"'])/.test(entry)
  );
}

function deepStringValues(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(deepStringValues);
  if (isObject(value)) return Object.values(value).flatMap(deepStringValues);
  return [];
}

function containsPermiscopeMarker(value: unknown): boolean {
  return deepStringValues(value).some(hasPermiscopeMarker);
}

/**
 * Every array element the templates would write, serialised for exact matching.
 * Version tokens are normalized away (`permiscope@2.2.3` ≡ `permiscope`): the
 * examples pin an exact version while templates stay unversioned, and both are
 * the same reviewed local install for undo purposes (#340).
 */
function normalizeEntryJson(json: string): string {
  return json.replace(/permiscope@[A-Za-z0-9.+-]+/g, 'permiscope');
}

/**
 * Every object array element the templates would write, serialised for exact
 * matching. Version tokens are normalized away (`permiscope@2.2.3` ≡
 * `permiscope`, #340), and scalar elements are deliberately excluded (#341):
 * the template's bare strings (`"-y"`, `"hook"`) must never act as match keys
 * against a teammate's unrelated hook arguments.
 */
function templateEntries(config: Record<string, unknown>): Set<string> {
  const entries = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isObject(item)) entries.add(normalizeEntryJson(JSON.stringify(item)));
        visit(item);
      }
    } else if (isObject(value)) {
      for (const item of Object.values(value)) visit(item);
    }
  };
  visit(config);
  return entries;
}

function markerLineNumber(raw: string, item: unknown): number {
  const lines = raw.split('\n');
  const marker = deepStringValues(item).find(hasPermiscopeMarker) ?? 'permiscope';
  const index = lines.findIndex((line) => line.includes(marker));
  return index >= 0 ? index + 1 : 1;
}

/**
 * Plan an exact undo of `init` (ADR-0046): remove array entries that are byte-identical
 * (as parsed JSON) to what the templates write, keep everything else, and refuse when an
 * entry looks like Permiscope's but was edited by hand.
 */
export function planUndo(root: string, host: Host): UndoPlan {
  const config = HOST_CONFIGS[host];
  const filePath = path.join(root, config.file);
  if (!fs.existsSync(filePath)) {
    return { host, root, file: filePath, before: '', after: null, removed: [], kept: [] };
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim() || '{}');
  } catch {
    throw new Error(`Cannot parse ${config.file}; refusing to undo`);
  }
  if (!isObject(parsed)) throw new Error(`Cannot parse ${config.file}; refusing to undo`);

  const templates = templateEntries(config.config);
  const removed: string[] = [];
  const kept: string[] = [];
  const handEdited: unknown[] = [];

  const prune = (value: unknown, trail: string): { value: unknown; changed: boolean } => {
    if (Array.isArray(value)) {
      let changed = false;
      const next: unknown[] = [];
      for (const item of value) {
        if (templates.has(normalizeEntryJson(JSON.stringify(item)))) {
          changed = true;
          removed.push(`${trail}: removed Permiscope entry`);
          continue;
        }
        if (containsPermiscopeMarker(item)) handEdited.push(item);
        const child = prune(item, trail);
        if (child.changed) changed = true;
        if (
          child.changed &&
          ((Array.isArray(child.value) && child.value.length === 0) ||
            (isObject(child.value) && Object.keys(child.value).length === 0))
        ) {
          continue;
        }
        next.push(child.value);
      }
      if (changed && next.length > 0)
        kept.push(`${trail}: ${next.length} entr${next.length === 1 ? 'y' : 'ies'} kept`);
      return { value: next, changed };
    }
    if (isObject(value)) {
      let changed = false;
      const next: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(value)) {
        const child = prune(item, trail ? `${trail}.${key}` : key);
        if (child.changed) changed = true;
        const emptyContainer =
          child.changed &&
          ((Array.isArray(child.value) && child.value.length === 0) ||
            (isObject(child.value) && Object.keys(child.value).length === 0));
        if (emptyContainer) continue;
        next[key] = child.value;
      }
      return { value: next, changed };
    }
    return { value, changed: false };
  };

  const { value, changed } = prune(parsed, '');
  if (handEdited.length > 0) {
    const line = markerLineNumber(raw, handEdited[0]);
    throw new Error(
      `Refusing to undo ${config.file}: the Permiscope entry at line ${line} does not match what init wrote (it may have been edited by hand). Remove or restore that entry manually, then rerun undo.`,
    );
  }
  const result = value as Record<string, unknown>;
  // A file init created may retain template scaffolding scalars (Cursor's
  // `"version": 1`). When only that skeleton remains, undo deletes the file.
  const skeleton = (node: unknown): unknown => {
    if (Array.isArray(node)) return [];
    if (isObject(node)) {
      const entries = Object.entries(node)
        .map(([key, item]) => [key, skeleton(item)] as const)
        .filter(
          ([, item]) =>
            !(Array.isArray(item) && item.length === 0) &&
            !(isObject(item) && Object.keys(item).length === 0),
        );
      return Object.fromEntries(entries);
    }
    return node;
  };
  const onlySkeleton = JSON.stringify(result) === JSON.stringify(skeleton(config.config));
  // Deleting a skeleton-only file is allowed only with init-time provenance
  // (#341): a pre-existing {"version":1} file must survive undo.
  const createdByInit = readInitState(root)[filePath]?.created === true;
  const after = !changed
    ? raw
    : onlySkeleton && createdByInit
      ? null
      : `${JSON.stringify(result, null, 2)}\n`;
  return { host, root, file: filePath, before: raw, after, removed, kept, createdByInit };
}

export function applyUndo(plan: UndoPlan): void {
  if (plan.before !== '') assertPlanCurrent(plan.file, plan.before);
  if (plan.after === null) {
    if (plan.before !== '') fs.rmSync(plan.file, { force: true });
  } else if (plan.before !== '') {
    writeFileAtomic(plan.file, plan.after);
  }
  try {
    const records = readInitState(plan.root);
    if (plan.file in records) {
      delete records[plan.file];
      writeInitState(plan.root, records);
    }
  } catch {
    // Provenance cleanup is best-effort; a stale record only makes a future
    // skeleton deletion conservative (records are re-read at plan time).
  }
}

export async function runInitUndo(
  root: string,
  options: InitOptions & { undo?: boolean },
): Promise<void> {
  const { hostFlag, yes, writeLine, ask } = options;
  const hosts = Object.keys(HOST_CONFIGS).join('|');
  let host = detectHost(root, hostFlag);
  if (!host) {
    if (hostFlag !== undefined || yes || !ask) {
      throw new Error(`Choose a supported host with --host=${hosts}.`);
    }
    const detected = detectHosts(root);
    writeLine(
      detected.length ? `Detected multiple hosts: ${detected.join(', ')}.` : 'No host detected.',
    );
    const answer = (await ask(`Choose a host (${hosts}) or press Enter to cancel: `))?.trim();
    if (!answer) {
      writeLine('No files changed.');
      return;
    }
    host = detectHost(root, answer);
    if (!host) throw new Error(`Choose a supported host with --host=${hosts}.`);
  }

  const plan = planUndo(root, host);
  if (plan.before === '') {
    writeLine(`No ${plan.file} found; nothing to undo.`);
    return;
  }
  writeLine(`Host: ${host}. Config: ${plan.file}`);
  if (plan.removed.length === 0) {
    writeLine('No Permiscope entry found; nothing to undo.');
    return;
  }
  for (const entry of plan.removed) writeLine(`- ${entry}`);
  for (const entry of plan.kept) writeLine(`- kept: ${entry}`);
  writeLine(plan.after === null ? '--- proposed: delete file ---' : '--- proposed ---');
  writeLine(plan.after === null ? '(file removed)' : plan.after.trimEnd());
  if (!yes) {
    if (!ask) {
      writeLine('No files changed. Rerun with --yes to apply this undo.');
      return;
    }
    const answer = await ask('Remove the Permiscope entries? [y/N] ');
    if (!/^(y|yes)$/i.test(answer?.trim() ?? '')) {
      writeLine('No files changed.');
      return;
    }
  }
  applyUndo(plan);
  writeLine(
    plan.after === null
      ? `Removed ${plan.file}.`
      : `Updated ${plan.file}. Review the diff before committing.`,
  );
}

interface InitOptions {
  hostFlag?: string;
  yes: boolean;
  writeLine: (line: string) => void;
  ask?: (prompt: string) => Promise<string | undefined>;
}

export async function runInit(root: string, options: InitOptions): Promise<void> {
  const { hostFlag, yes, writeLine, ask } = options;
  const hosts = Object.keys(HOST_CONFIGS).join('|');
  let host = detectHost(root, hostFlag);
  if (!host) {
    if (hostFlag !== undefined || yes || !ask) {
      throw new Error(`Choose a supported host with --host=${hosts}.`);
    }
    const detected = detectHosts(root);
    writeLine(
      detected.length ? `Detected multiple hosts: ${detected.join(', ')}.` : 'No host detected.',
    );
    const answer = (await ask(`Choose a host (${hosts}) or press Enter to cancel: `))?.trim();
    if (!answer) {
      writeLine('No files changed.');
      return;
    }
    host = detectHost(root, answer);
    if (!host) throw new Error(`Choose a supported host with --host=${hosts}.`);
  }

  const plan = planInit(root, host);
  writeLine(`Host: ${host}. Config: ${plan.file}`);
  writeLine('--- current ---');
  writeLine(plan.before || '(no file)');
  writeLine('--- proposed ---');
  writeLine(plan.after.trimEnd());
  if (plan.warning) writeLine(`⚠ ${plan.warning}`);
  if (!yes) {
    if (!ask) {
      writeLine('No files changed. Rerun with --yes to apply this config.');
      return;
    }
    const answer = await ask('Write this config? [y/N] ');
    if (!/^(y|yes)$/i.test(answer?.trim() ?? '')) {
      writeLine('No files changed.');
      return;
    }
  }
  // ADR-0041: generated hooks run `npx --no-install permiscope …` — they never
  // download. Without a local package the hook would fail at agent-action time,
  // so init fails closed here (after preview/confirmation) with the exact
  // pinned install command. OpenCode keeps its warning-only plugin check above.
  if (host !== 'opencode' && !hasLocalPermiscope(root)) {
    throw new Error(
      `Permiscope is not installed locally in ${root}; generated hooks run the local copy only and never download. Install it pinned first:\n  ${localInstallCommand(root, host)}\nThen rerun: permiscope init --host=${host} --yes`,
    );
  }
  applyInit(plan);
  writeLine(`Wrote ${plan.file}. Review the diff before committing.`);
  writeLine(`Verify with: permiscope doctor --host=${host}`);
}

/** Aggregate hook activity derived from the decision log (ADR-0044). Counts and dates only. */
export interface HookActivity {
  total: number;
  allowed: number;
  blocked: number;
  approvals: number;
  firstSeenAt?: string;
  lastHookAt?: string;
  /** The log exists but could not be read (e.g. a corrupt manifest). */
  unreadable?: boolean;
  /** False when the chain does not verify (counts are present but untrusted). */
  chainValid?: boolean;
}

export function readHookActivity(root: string, env?: NodeJS.ProcessEnv): HookActivity {
  const empty: HookActivity = { total: 0, allowed: 0, blocked: 0, approvals: 0 };
  try {
    const logDir = resolveHookLogDir({ directory: root, env: env ?? process.env });
    const manifestPath = path.join(logDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      // Orphan segments without their anchor = deleted/rolled-back evidence,
      // not "nothing governed yet" (#338).
      let orphan = false;
      try {
        orphan = fs.readdirSync(logDir).some((name) => /^segment-\d+\.(log|head)$/.test(name));
      } catch {
        orphan = false;
      }
      return orphan ? { ...empty, unreadable: true, chainValid: false } : empty;
    }
    const logger = new AuditLogger(logDir, false, {
      segmented: true,
      logDir,
      readOnly: true,
      env: env ?? process.env,
    });
    const verification = logger.verifyReport();
    const entries = logger
      .readEntries()
      .filter((entry) => entry.phase === undefined || entry.phase === 'DECISION')
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const manifestProblem = verification.errors.some((error) =>
      /Segment manifest (is|missing|version|activeSegment|lastSequence|lastHash)/.test(error),
    );
    const activity: HookActivity = {
      total: entries.length,
      allowed: 0,
      blocked: 0,
      approvals: 0,
      chainValid: verification.valid,
      unreadable: manifestProblem || undefined,
    };
    for (const entry of entries) {
      if (entry.decision === 'ALLOW') activity.allowed += 1;
      else if (entry.decision === 'BLOCK') activity.blocked += 1;
      else if (entry.decision === 'REQUIRE_APPROVAL') activity.approvals += 1;
    }
    if (entries.length > 0) {
      activity.firstSeenAt = entries[0].timestamp;
      activity.lastHookAt = entries[entries.length - 1].timestamp;
    }
    return activity;
  } catch {
    // Doctor is diagnostic: an unreadable log is reported, never thrown into the CLI.
    return { ...empty, unreadable: true, chainValid: false };
  }
}

export function formatHookActivity(activity: HookActivity): string {
  if (activity.unreadable) {
    return 'hook log unreadable — run `permiscope verify .permiscope/logs/hooks`';
  }
  if (activity.total === 0) {
    return 'none yet — add a host config with permiscope init';
  }
  const since = activity.firstSeenAt ? activity.firstSeenAt.slice(0, 10) : 'unknown date';
  const base = `${activity.total} actions governed since ${since} · ${activity.blocked} blocked · ${activity.approvals} approval request${activity.approvals === 1 ? '' : 's'}`;
  return activity.chainValid === false ? `${base} · chain INVALID — run permiscope verify` : base;
}

export interface DoctorCheck {
  name: string;
  status: 'ok' | 'warn' | 'fail';
  detail: string;
}

export function runDoctor(root: string, host: Host | null): DoctorCheck[] {
  const checks: DoctorCheck[] = [];
  const major = Number(process.versions.node.split('.')[0]);
  checks.push({
    name: 'node',
    status: major >= 24 ? 'ok' : 'fail',
    detail: `Node ${process.versions.node} (requires 24+)`,
  });

  const packagePath = path.join(root, 'package.json');
  let version: string | undefined;
  let packageUnreadable = false;
  if (fs.existsSync(packagePath)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(packagePath, 'utf-8'));
      const rawVersion =
        parsed && typeof parsed === 'object'
          ? (parsed as { version?: unknown }).version
          : undefined;
      version = typeof rawVersion === 'string' ? rawVersion : undefined;
    } catch {
      packageUnreadable = true;
    }
  }
  checks.push({
    name: 'package',
    status: packageUnreadable ? 'fail' : version ? 'ok' : 'warn',
    detail: packageUnreadable
      ? 'package.json is not valid JSON'
      : version
        ? `Permiscope ${version}`
        : 'No package.json in this directory',
  });

  const policyFile = path.join(root, '.permiscope', 'policy.json');
  if (fs.existsSync(policyFile)) {
    try {
      // Doctor validates against the policy hooks actually run (#338).
      loadPolicyFile(policyFile, { baseDir: root, basePolicy: createHookPolicy(root) });
      checks.push({ name: 'policy', status: 'ok', detail: policyFile });
    } catch (error) {
      checks.push({ name: 'policy', status: 'fail', detail: (error as Error).message });
    }
  } else {
    checks.push({ name: 'policy', status: 'ok', detail: 'Using the built-in default policy' });
  }

  checks.push({
    name: 'audit secret',
    status: process.env.PERMISCOPE_AUDIT_SECRET ? 'ok' : 'fail',
    detail: process.env.PERMISCOPE_AUDIT_SECRET
      ? 'PERMISCOPE_AUDIT_SECRET is set'
      : 'Set PERMISCOPE_AUDIT_SECRET before deploying hosts',
  });

  if (!host) {
    checks.push({
      name: 'host config',
      status: 'warn',
      detail: 'No single host detected; use --host=<claude|cursor|codex|opencode>',
    });
  } else {
    const config = HOST_CONFIGS[host];
    const filePath = path.join(root, config.file);
    if (!fs.existsSync(filePath)) {
      checks.push({ name: 'host config', status: 'warn', detail: `${config.file} not found` });
    } else {
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;
        const text = JSON.stringify(parsed);
        const hasEntry = text.includes('permiscope');
        // ADR-0041: a generated entry must run the local pinned copy. `@latest`
        // in the permission path and a missing local package both fail (#340).
        if (hasEntry && host !== 'opencode' && text.includes('permiscope@latest')) {
          checks.push({
            name: 'host config',
            status: 'fail',
            detail: `${config.file} still uses permiscope@latest; hooks must run the local pinned copy — remove the old entry and rerun permiscope init --host=${host} --yes`,
          });
        } else if (hasEntry && host !== 'opencode' && !hasLocalPermiscope(root)) {
          checks.push({
            name: 'host config',
            status: 'fail',
            detail: `${config.file} parsed; Permiscope entry found but node_modules/permiscope is missing — install pinned: ${localInstallCommand(root, host)}`,
          });
        } else {
          checks.push({
            name: 'host config',
            status: hasEntry ? 'ok' : 'warn',
            detail: `${config.file} parsed; ${hasEntry ? 'Permiscope entry found' : 'no Permiscope entry'}`,
          });
        }
      } catch {
        checks.push({
          name: 'host config',
          status: 'fail',
          detail: `${config.file} is not valid JSON`,
        });
      }
    }
  }

  const hookActivity = readHookActivity(root);
  checks.push({
    name: 'hooks',
    status: hookActivity.total > 0 && hookActivity.chainValid !== false ? 'ok' : 'warn',
    detail: formatHookActivity(hookActivity),
  });

  return checks;
}

function readReasonCodes(root: string): string[] {
  // Real hook logs are segmented AuditLogger logs with the code nested under
  // `hook.reasonCode` (#338); read them through the logger, never raw files.
  try {
    const logDir = resolveHookLogDir({ directory: root, env: process.env });
    if (!fs.existsSync(path.join(logDir, 'manifest.json'))) {
      // Legacy flat *.jsonl hook logs (pre-segmentation) — codes only.
      const codes: string[] = [];
      try {
        for (const name of fs.readdirSync(logDir).filter((entry) => entry.endsWith('.jsonl'))) {
          const content = fs.readFileSync(path.join(logDir, name), 'utf-8');
          for (const line of content.split('\n')) {
            if (!line.trim()) continue;
            try {
              const value = JSON.parse(line) as {
                reasonCode?: unknown;
                hook?: { reasonCode?: unknown };
              };
              const code = value.hook?.reasonCode ?? value.reasonCode;
              if (typeof code === 'string' && /^[A-Z0-9_]+$/.test(code)) codes.push(code);
            } catch {
              // Malformed lines are ignored; the report must not echo raw content.
            }
          }
        }
      } catch {
        return [];
      }
      return [...new Set(codes)].slice(-5);
    }
    const logger = new AuditLogger(logDir, false, {
      segmented: true,
      logDir,
      readOnly: true,
      env: process.env,
    });
    const codes: string[] = [];
    for (const entry of logger.readEntries()) {
      const code = entry.hook?.reasonCode;
      if (typeof code === 'string' && /^[A-Z0-9_]+$/.test(code)) codes.push(code);
    }
    return [...new Set(codes)].slice(-5);
  } catch {
    return [];
  }
}

/** Redacted diagnostics the user can paste into a GitHub issue. */
export function buildReport(root: string, host: Host | null): string {
  const packagePath = path.resolve(__dirname, '../../package.json');
  let version = 'unknown';
  try {
    version =
      (JSON.parse(fs.readFileSync(packagePath, 'utf-8')) as { version?: string }).version ??
      'unknown';
  } catch {
    // The report must still work when package metadata is unavailable.
  }

  const checks = runDoctor(root, host);
  const policyFile = path.join(root, '.permiscope', 'policy.json');
  let policyScopes = 'default';
  if (fs.existsSync(policyFile)) {
    try {
      policyScopes = String(
        loadPolicyFile(policyFile, { baseDir: root, basePolicy: createHookPolicy(root) }).policy
          .scopes.length,
      );
    } catch {
      policyScopes = 'invalid';
    }
  }

  const lines = [
    '## Permiscope diagnostics',
    '',
    `- version: ${version}`,
    `- node: ${process.versions.node}`,
    `- os: ${process.platform} ${process.arch}`,
    `- host: ${host ?? 'not detected'}`,
    `- policy scopes: ${policyScopes}`,
    `- telemetry opt-in: ${process.env.PERMISCOPE_TELEMETRY === '1' && !!process.env.PERMISCOPE_TELEMETRY_URL}`,
    `- hooks governed: ${formatHookActivity(readHookActivity(root))}`,
    '',
    '### Checks',
    '',
    ...checks.map((check) => `- ${check.name}: ${check.status}`),
    '',
    '### Recent reason codes',
    '',
    ...readReasonCodes(root).map((code) => `- ${code}`),
    '',
    'Review this report before sharing. It omits commands, paths, policy contents and tokens.',
  ];
  return `${lines.join('\n')}\n`;
}
