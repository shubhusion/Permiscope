import { Action, HookEffect, Policy } from '../../../src/core/types';
import { defaultPolicy } from '../../../src/defaults/defaultPolicy';
import {
  finalizeHookDecision,
  HookAdapterOptions,
  HookDecision as HookDecisionEvent,
} from '../../../src/hooks/decisions';
import { evaluateHookAction, HookVerdict, unmappedDenyVerdict } from '../../../src/hooks/evaluate';
import { ApprovalMode, resolveApprovalMode } from './approval';

export interface PermissionEvent {
  action: string;
  resources: readonly string[];
  effect: 'allow' | 'ask' | 'deny';
  message?: string;
  sessionID?: string;
}

function decisionRecord(
  event: PermissionEvent,
  action: Action | undefined,
  verdict: HookVerdict,
  effect: HookEffect,
): HookDecisionEvent {
  return {
    host: 'opencode',
    tool: event.action,
    sessionId: event.sessionID,
    action,
    verdict: verdict.decision,
    effect,
    reason: verdict.reason,
    reasonCode: verdict.reasonCode,
  };
}

export interface PermissionVerdict {
  effect: 'allow' | 'ask' | 'deny';
  message: string;
}

export interface PermissionOptions extends HookAdapterOptions {
  /** How an approval-required decision is applied. Defaults to `deny`. */
  approvalMode?: ApprovalMode;
}

/** Map an OpenCode permission action to a governed Permiscope action. */
export function mapPermission(
  action: string,
  resources: readonly string[],
  now: Date = new Date(),
): Action | null {
  const resource = resources[0];
  const base = { agentId: 'opencode-hook', timestamp: now };
  if (!resource) return null;

  switch (action.toLowerCase()) {
    case 'bash':
    case 'shell':
    case 'execute':
      return { ...base, actionName: 'run_command', parameters: { command: resource } };
    case 'read':
    case 'grep':
    case 'glob':
      return { ...base, actionName: 'read_file', parameters: { path: resource } };
    case 'write':
    case 'edit':
    case 'patch':
    case 'apply_patch':
      return { ...base, actionName: 'write_file', parameters: { path: resource } };
    case 'webfetch':
    case 'fetch':
      return { ...base, actionName: 'call_api', parameters: { url: resource } };
    case 'external_directory':
      // No default policy scope matches this action, so it fails closed. Users
      // can explicitly allow a bounded external path with their own scope.
      return {
        ...base,
        actionName: 'external_directory',
        parameters: { path: resource.replace(/\/\*$/, '') },
      };
    case 'subagent':
    case 'skill':
    case 'glob':
    case 'grep':
    case 'websearch':
    case 'question':
      // Host-internal capabilities do not have side effects on files, shells or
      // the network. Their own tool calls still pass through permission hooks.
      return { ...base, actionName: 'host_capability', parameters: { action } };
    default:
      return null;
  }
}

/**
 * Apply Permiscope policy to an OpenCode permission decision.
 * Returns null when the host decision should be left unchanged.
 * Never upgrades an `ask` to `allow`.
 */
export async function evaluatePermission(
  event: PermissionEvent,
  policy: Policy = defaultPolicy,
  now: Date = new Date(),
  options: PermissionOptions = {},
): Promise<PermissionVerdict | null> {
  if (event.effect === 'deny') return null;

  // Direct callers do not inherit the host environment; invalid values fail closed.
  const mode = resolveApprovalMode(options.approvalMode, {}).mode;
  const recorder = options.recorder ?? null;
  const finalize = (
    record: HookDecisionEvent,
    result: PermissionVerdict | null,
  ): Promise<PermissionVerdict | null> =>
    finalizeHookDecision({
      decision: record,
      output: result,
      recorder,
      isDeny: (value) => value !== null && value.effect === 'deny',
      deny: (reason) => ({ effect: 'deny', message: reason }),
    });

  const action = mapPermission(event.action, event.resources ?? [], now);
  if (!action) {
    if (event.effect === 'allow') {
      const verdict = unmappedDenyVerdict();
      return finalize(
        decisionRecord(event, undefined, verdict, 'deny'),
        { effect: 'deny', message: verdict.reason },
      );
    }
    return null;
  }

  const verdict = await evaluateHookAction(action, policy);
  if (verdict.decision === 'deny') {
    return finalize(
      decisionRecord(event, action, verdict, 'deny'),
      { effect: 'deny', message: verdict.reason },
    );
  }
  if (verdict.decision === 'ask') {
    if (mode === 'ask') {
      // Let the host publish its approval prompt. Under `opencode run --auto`
      // this may be auto-approved; the plugin setup warns about that tradeoff.
      return finalize(decisionRecord(event, action, verdict, 'ask'), {
        effect: 'ask',
        message: verdict.reason,
      });
    }
    if (mode === 'passthrough') {
      // The host's native rules decide; Permiscope still enforces BLOCK above.
      return finalize(decisionRecord(event, action, verdict, event.effect), null);
    }
    // `deny` is the default: an `ask` is auto-approved by `opencode run --auto`,
    // which would silently bypass approval. Fail closed and explain how to get
    // a real human decision.
    return finalize(decisionRecord(event, action, verdict, 'deny'), {
      effect: 'deny',
      message: `${verdict.reason}. Rerun without --auto or use an approval-capable host`,
    });
  }
  return finalize(decisionRecord(event, action, verdict, event.effect), null);
}
