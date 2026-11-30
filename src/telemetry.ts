import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { PermissionDecision } from './core/types';

interface TelemetryState {
  installId: string;
  lastSentDay: string;
  decisions: Record<string, number>;
  errors: number;
}

/** Both an opt-in flag and an operator-supplied endpoint are required. */
export function enabled(): boolean {
  return process.env.PERMISCOPE_TELEMETRY === '1' && !!process.env.PERMISCOPE_TELEMETRY_URL;
}

function statePath(): string {
  const configHome = process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config');
  return path.join(configHome, 'permiscope', 'telemetry.json');
}

function emptyState(): TelemetryState {
  return { installId: randomUUID(), lastSentDay: '', decisions: {}, errors: 0 };
}

function loadState(create: boolean): TelemetryState | null {
  const target = statePath();
  if (fs.existsSync(target)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(target, 'utf-8')) as Partial<TelemetryState>;
      if (typeof parsed.installId !== 'string') throw new Error('invalid telemetry state');
      return {
        installId: parsed.installId,
        lastSentDay: typeof parsed.lastSentDay === 'string' ? parsed.lastSentDay : '',
        decisions: parsed.decisions && typeof parsed.decisions === 'object' ? parsed.decisions : {},
        errors: typeof parsed.errors === 'number' ? parsed.errors : 0,
      };
    } catch {
      // Corrupt local state must not create a new identity or block the CLI.
      return null;
    }
  }
  if (!create) return null;
  const state = emptyState();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(state, null, 2), 'utf-8');
  return state;
}

function saveState(state: TelemetryState): void {
  const target = statePath();
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Telemetry state is never allowed to affect a governed action.
  }
}

function packageVersion(): string {
  try {
    const manifestPath = path.resolve(__dirname, '../package.json');
    return (
      (JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as { version?: string }).version ??
      'unknown'
    );
  } catch {
    return 'unknown';
  }
}

/** Fixed payload shape. No commands, paths, policy contents or credentials. */
export function buildPayload(
  state: TelemetryState,
  host: string,
  day: string,
): Record<string, unknown> {
  return {
    installId: state.installId,
    day,
    version: packageVersion(),
    host,
    decisions: state.decisions,
    errors: state.errors,
  };
}

export function record(decision: PermissionDecision | string): void {
  if (!enabled()) return;
  const state = loadState(true);
  if (!state) return;
  state.decisions[decision] = (state.decisions[decision] ?? 0) + 1;
  saveState(state);
}

export function recordError(): void {
  if (!enabled()) return;
  const state = loadState(true);
  if (!state) return;
  state.errors += 1;
  saveState(state);
}

/** Send at most once per UTC day. Fire-and-forget; never throw or block the CLI. */
export function flush(host = 'unknown'): void {
  if (!enabled()) return;
  const state = loadState(false);
  if (!state) return;
  const day = new Date().toISOString().slice(0, 10);
  if (state.lastSentDay === day) return;
  state.lastSentDay = day;
  saveState(state);

  const endpoint = process.env.PERMISCOPE_TELEMETRY_URL as string;
  try {
    void fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(state, host, day)),
      signal: AbortSignal.timeout(2000),
    }).catch(() => undefined);
  } catch {
    // An invalid URL or missing fetch must not affect the CLI.
  }
}
