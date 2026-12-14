import * as fs from 'fs';
import * as path from 'path';
import { loadPolicyFile } from '../policy/loadPolicy';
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
        matcher: 'Bash|PowerShell|Write|Edit|Read|WebFetch',
        hooks: [
          {
            type: 'command',
            command: 'npx',
            args: ['-y', 'permiscope@latest', 'hook'],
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
        command: 'npx -y permiscope@latest hook cursor',
        timeout: 30,
        failClosed: true,
      },
    ],
    beforeReadFile: [{ command: 'npx -y permiscope@latest hook cursor', failClosed: true }],
    preToolUse: [
      {
        command: 'npx -y permiscope@latest hook cursor',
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
            command: 'npx -y permiscope@latest hook codex',
            timeout: 30,
            statusMessage: 'Checking Permiscope policy',
          },
        ],
      },
    ],
    PermissionRequest: [
      {
        matcher: 'Bash|apply_patch|Write|Edit',
        hooks: [{ type: 'command', command: 'npx -y permiscope@latest hook codex' }],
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

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Merge by appending unique array items; never remove existing configuration. */
export function mergeConfig(existing: unknown, incoming: unknown): unknown {
  if (Array.isArray(existing) && Array.isArray(incoming)) {
    const merged = [...existing];
    for (const item of incoming) {
      if (!merged.some((entry) => JSON.stringify(entry) === JSON.stringify(item)))
        merged.push(item);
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
  return incoming === undefined ? existing : incoming;
}

export interface InitPlan {
  host: Host;
  file: string;
  before: string;
  after: string;
  warning?: string;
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
  const warning =
    host === 'opencode' &&
    !fs.existsSync(path.join(root, '.opencode', 'plugins', 'permiscope')) &&
    !fs.existsSync(path.join(root, 'node_modules', 'permiscope-opencode-plugin'))
      ? 'Install permiscope-opencode-plugin locally before starting OpenCode.'
      : undefined;
  return {
    host,
    file: filePath,
    before: existing,
    after: `${JSON.stringify(merged, null, 2)}\n`,
    warning,
  };
}

export function applyInit(plan: InitPlan): void {
  fs.mkdirSync(path.dirname(plan.file), { recursive: true });
  fs.writeFileSync(plan.file, plan.after, 'utf-8');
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
}

export function readHookActivity(root: string, env?: NodeJS.ProcessEnv): HookActivity {
  const empty: HookActivity = { total: 0, allowed: 0, blocked: 0, approvals: 0 };
  try {
    const logDir = resolveHookLogDir({ directory: root, env: env ?? process.env });
    if (!fs.existsSync(path.join(logDir, 'manifest.json'))) return empty;
    const logger = new AuditLogger(logDir, false, {
      segmented: true,
      logDir,
      readOnly: true,
      env: env ?? process.env,
    });
    const entries = logger
      .readEntries()
      .filter((entry) => entry.phase === undefined || entry.phase === 'DECISION')
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const activity: HookActivity = { total: entries.length, allowed: 0, blocked: 0, approvals: 0 };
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
    return { ...empty, unreadable: true };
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
  return `${activity.total} actions governed since ${since} · ${activity.blocked} blocked · ${activity.approvals} approvals`;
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
  const version = fs.existsSync(packagePath)
    ? (JSON.parse(fs.readFileSync(packagePath, 'utf-8')) as { version?: string }).version
    : undefined;
  checks.push({
    name: 'package',
    status: version ? 'ok' : 'warn',
    detail: version ? `Permiscope ${version}` : 'No package.json in this directory',
  });

  const policyFile = path.join(root, '.permiscope', 'policy.json');
  if (fs.existsSync(policyFile)) {
    try {
      loadPolicyFile(policyFile, { baseDir: root });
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
        checks.push({
          name: 'host config',
          status: text.includes('permiscope') ? 'ok' : 'warn',
          detail: `${config.file} parsed; ${text.includes('permiscope') ? 'Permiscope entry found' : 'no Permiscope entry'}`,
        });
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
    status: hookActivity.total > 0 ? 'ok' : 'warn',
    detail: formatHookActivity(hookActivity),
  });

  return checks;
}

function readReasonCodes(root: string): string[] {
  const override = process.env.PERMISCOPE_HOOK_LOG_DIR;
  const dir = override
    ? path.isAbsolute(override)
      ? override
      : path.resolve(root, override)
    : path.join(root, '.permiscope', 'logs', 'hooks');
  if (!fs.existsSync(dir)) return [];

  const codes: string[] = [];
  for (const name of fs.readdirSync(dir).filter((entry) => entry.endsWith('.jsonl'))) {
    const content = fs.readFileSync(path.join(dir, name), 'utf-8');
    for (const line of content.split('\n')) {
      if (!line.trim()) continue;
      try {
        const value = JSON.parse(line) as { reasonCode?: unknown };
        if (typeof value.reasonCode === 'string' && /^[A-Z0-9_]+$/.test(value.reasonCode)) {
          codes.push(value.reasonCode);
        }
      } catch {
        // Malformed lines are ignored; the report must not echo raw content.
      }
    }
  }
  return [...new Set(codes)].slice(-5);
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
      policyScopes = String(loadPolicyFile(policyFile, { baseDir: root }).policy.scopes.length);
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
