import * as fs from 'fs';
import * as path from 'path';
import { loadPolicyFile } from '../policy/loadPolicy';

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
        command: 'npx -y permiscope@latest hook cursor',
        matcher: 'curl|wget|rm|npm|git|node|python',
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

/** Detect one host. Multiple or zero markers require an explicit --host flag. */
export function detectHost(root: string, explicit?: string): Host | null {
  if (explicit !== undefined) {
    return explicit in HOST_CONFIGS ? (explicit as Host) : null;
  }
  const found = (Object.keys(HOST_CONFIGS) as Host[]).filter((host) =>
    HOST_CONFIGS[host].markers.some((marker) => fs.existsSync(path.join(root, marker))),
  );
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
    host === 'opencode' && !fs.existsSync(path.join(root, '.opencode', 'plugins', 'permiscope'))
      ? 'permiscope-opencode-plugin is not published yet; install it or copy a built local plugin before using this config.'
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

  return checks;
}
