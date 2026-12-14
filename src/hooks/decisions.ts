import * as path from 'path';
import {
  Action,
  HookDecisionMetadata,
  HookEffect,
  HookHost,
  PermissionDecision,
} from '../core/types';
import { AuditLogger } from '../logging/AuditLogger';
import { HookVerdictDecision } from './evaluate';

/** A verdict rendered by a host adapter, before the record is written. */
export interface HookDecision {
  host: HookHost;
  tool?: string;
  sessionId?: string;
  action?: Action;
  verdict: HookVerdictDecision;
  effect: HookEffect;
  reason: string;
  reasonCode?: string;
}

export type HookDecisionResult = { ok: true } | { ok: false; error: string };

export interface HookDecisionRecorder {
  record(decision: HookDecision): Promise<HookDecisionResult>;
}

/** Options accepted by every native-hook adapter. */
export interface HookAdapterOptions {
  /** Inject a recorder in tests. `null` disables recording for this call. */
  recorder?: HookDecisionRecorder | null;
}

export interface HookRecorderOptions {
  /** Project root used to resolve the default log directory. */
  directory?: string;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}

const DEFAULT_LOG_DIR = path.join('.permiscope', 'logs', 'hooks');

function resolveLogDir(options: HookRecorderOptions): string {
  const root = options.directory ?? process.cwd();
  const env = options.env ?? process.env;
  const override = env.PERMISCOPE_HOOK_LOG_DIR;
  if (!override) return path.resolve(root, DEFAULT_LOG_DIR);
  return path.isAbsolute(override) ? override : path.resolve(root, override);
}

/** Hook log directory for a workspace, honouring PERMISCOPE_HOOK_LOG_DIR. */
export function resolveHookLogDir(options: HookRecorderOptions = {}): string {
  return resolveLogDir(options);
}

function verdictToDecision(verdict: HookVerdictDecision): PermissionDecision {
  switch (verdict) {
    case 'allow':
      return 'ALLOW';
    case 'ask':
      return 'REQUIRE_APPROVAL';
    case 'deny':
      return 'BLOCK';
  }
}

/**
 * Keep only the fields needed to explain a decision. Tool payloads can contain
 * file contents, headers and credentials; none of those belong in a log.
 */
function summarizeAction(action: Action, timestamp: Date, agentId: string): Action {
  const parameters = action.parameters ?? {};
  let summary: Record<string, unknown>;
  switch (action.actionName) {
    case 'run_command':
      summary = { command: parameters.command };
      break;
    case 'read_file':
    case 'write_file':
    case 'external_directory':
      summary = { path: parameters.path };
      break;
    case 'call_api':
      summary = {
        url: parameters.url,
        toolName: parameters.toolName,
        serverName: parameters.serverName,
      };
      break;
    case 'host_capability':
      summary = { action: parameters.action };
      break;
    default:
      summary = {};
  }
  return { actionName: action.actionName, parameters: summary, agentId, timestamp };
}

function syntheticAction(decision: HookDecision, timestamp: Date, agentId: string): Action {
  return {
    actionName: 'hook_decision',
    parameters: { tool: decision.tool ?? 'unknown' },
    agentId,
    timestamp,
  };
}

/**
 * Build the decision recorder used by native hook adapters. Always returns a
 * recorder: initialization failures are reported by `record()` so an allow can
 * be converted into a deny instead of crashing the hook.
 *
 * Returns null only when `PERMISCOPE_HOOK_LOG=off` explicitly disables logging.
 */
export interface FinalizeHookDecisionOptions<T> {
  decision: HookDecision;
  output: T;
  recorder: HookDecisionRecorder | null;
  isDeny: (output: T) => boolean;
  deny: (reason: string) => T;
}

/**
 * Write the decision record, then apply the fail-closed rule: an allow or ask
 * whose record could not be written must not proceed. An existing deny stays a
 * deny because recording cannot make it less restrictive.
 */
export async function finalizeHookDecision<T>(options: FinalizeHookDecisionOptions<T>): Promise<T> {
  if (!options.recorder) return options.output;
  let result: HookDecisionResult;
  try {
    result = await options.recorder.record(options.decision);
  } catch (error) {
    // A recorder that throws instead of returning { ok:false } must not escape
    // into the hook path: treat it exactly like a failed write (#337).
    result = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  if (result.ok || options.isDeny(options.output)) return options.output;
  return options.deny(
    `Permiscope could not record the decision; failing closed: ${result.error}. ` +
      'Set PERMISCOPE_HOOK_LOG_DIR to a writable directory or PERMISCOPE_HOOK_LOG=off to disable decision records.',
  );
}

export function createHookDecisionRecorder(
  options: HookRecorderOptions = {},
): HookDecisionRecorder | null {
  const env = options.env ?? process.env;
  if (env.PERMISCOPE_HOOK_LOG === 'off' || env.PERMISCOPE_HOOK_LOG === '0') return null;

  const logDir = resolveLogDir(options);
  let logger: AuditLogger | undefined;
  let initializationError: string | undefined;
  try {
    logger = new AuditLogger(logDir, true, {
      env,
      segmented: true,
      logDir,
      requireSignature: env.PERMISCOPE_HOOK_REQUIRE_SIGNATURE === 'true',
      warnOnUnsigned: false,
    });
  } catch (error) {
    initializationError = error instanceof Error ? error.message : String(error);
  }

  return {
    async record(decision: HookDecision): Promise<HookDecisionResult> {
      if (!logger) {
        return {
          ok: false,
          error: initializationError ?? 'Hook decision logger is unavailable',
        };
      }
      const now = options.now ?? (() => new Date());
      const timestamp = now();
      const agentId = decision.sessionId ?? `${decision.host}-hook`;
      const metadata: HookDecisionMetadata = {
        host: decision.host,
        tool: decision.tool,
        sessionId: decision.sessionId,
        verdict: decision.verdict,
        hostEffect: decision.effect,
        reasonCode: decision.reasonCode,
        reason: decision.reason,
      };
      const action = decision.action
        ? summarizeAction(decision.action, timestamp, agentId)
        : syntheticAction(decision, timestamp, agentId);

      try {
        await logger.log({
          timestamp: timestamp.toISOString(),
          agentId,
          action,
          decision: verdictToDecision(decision.verdict),
          phase: 'DECISION',
          hook: metadata,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
}
