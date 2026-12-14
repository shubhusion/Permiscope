import { createHookPolicy, evaluateHookAction, unmappedDenyVerdict } from 'permiscope';
import type {
  Action,
  HookEffect,
  HookVerdict,
  HookVerdictDecision,
  Policy,
  HookAdapterOptions,
  HookDecision as HookDecisionEvent,
} from 'permiscope';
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
    tool: typeof event.action === 'string' ? event.action : undefined,
    sessionId: typeof event.sessionID === 'string' ? event.sessionID : undefined,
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

/** Map an OpenCode permission action and a single resource to a governed action. */
export function mapPermission(
  action: string,
  resource: string,
  now: Date = new Date(),
): Action | null {
  const base = { agentId: 'opencode-hook', timestamp: now };
  if (typeof action !== 'string' || typeof resource !== 'string' || !resource) return null;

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
 *
 * Every resource in the event is evaluated, not just the first. OpenCode can
 * send several resources for one permission event (compound shell commands,
 * multi-file patches). Verdicts combine with deny > ask > allow, so any denied
 * resource blocks the whole event. Decision records name each evaluated
 * resource so the log cannot imply full coverage when only part was checked.
 *
 * Returns null when the host decision should be left unchanged.
 * Never upgrades an `ask` to `allow`.
 */
export async function evaluatePermission(
  event: PermissionEvent,
  policy: Policy = createHookPolicy(),
  now: Date = new Date(),
  options: PermissionOptions = {},
): Promise<PermissionVerdict | null> {
  if (event.effect === 'deny') return null;

  const mode = resolveApprovalMode(options.approvalMode, {}).mode;
  const recorder = options.recorder ?? null;

  const resources = Array.isArray(event.resources) ? event.resources : [];
  if (resources.length === 0) {
    // Nothing was evaluated. Leaving a host `allow` untouched would wave the
    // action through ungoverned; an `ask` still gets its human prompt (#337).
    if (event.effect !== 'allow') return null;
    const verdict = unmappedDenyVerdict();
    if (recorder) {
      try {
        await recorder.record(decisionRecord(event, undefined, verdict, 'deny'));
      } catch {
        // Recording is best-effort here; the deny below is the enforcement.
      }
    }
    return { effect: 'deny', message: verdict.reason };
  }

  // Evaluate every resource, not just the first. An unmapped tool is denied
  // only when the host would allow it; an `ask` or `deny` host decision is
  // left unchanged.
  const evaluated: Array<{
    resource: string;
    action: Action | null;
    verdict: HookVerdict;
  }> = [];
  for (const resource of resources) {
    const action = mapPermission(event.action, resource, now);
    if (!action) {
      if (event.effect !== 'allow') continue;
      evaluated.push({ resource, action: null, verdict: unmappedDenyVerdict() });
      continue;
    }
    const verdict = await evaluateHookAction(action, policy);
    evaluated.push({ resource, action, verdict });
  }

  if (evaluated.length === 0) return null;

  // Combine verdicts: deny > ask > allow.
  let combined: HookVerdictDecision = 'allow';
  let combinedReason = '';
  for (const { verdict } of evaluated) {
    if (verdict.decision === 'deny') {
      combined = 'deny';
      combinedReason = verdict.reason;
      break;
    }
    if (verdict.decision === 'ask' && combined === 'allow') {
      combined = 'ask';
      combinedReason = verdict.reason;
    }
  }

  // Determine the final host effect and result, applying the approval mode to
  // the combined verdict. Every resource record carries this same final effect
  // so the log reflects what the host will actually do, while the per-resource
  // action/reason/reasonCode still identifies each subcommand/resource.
  let recordEffect: HookEffect;
  let finalResult: PermissionVerdict | null;
  if (combined === 'deny') {
    recordEffect = 'deny';
    finalResult = { effect: 'deny', message: combinedReason };
  } else if (combined === 'ask') {
    if (mode === 'ask') {
      recordEffect = 'ask';
      finalResult = { effect: 'ask', message: combinedReason };
    } else if (mode === 'passthrough') {
      // The host's native rules decide; Permiscope still enforces BLOCK above.
      recordEffect = event.effect as HookEffect;
      finalResult = null;
    } else {
      // `deny` is the default: an `ask` is auto-approved by `opencode run --auto`,
      // which would silently bypass approval. Fail closed and explain how to get
      // a real human decision.
      recordEffect = 'deny';
      finalResult = {
        effect: 'deny',
        message: `${combinedReason}. Rerun without --auto or use an approval-capable host`,
      };
    }
  } else {
    // allow
    recordEffect = 'allow';
    finalResult = null;
  }

  // Record a decision for every evaluated resource so the log names each
  // subcommand/resource instead of implying only the first was checked.
  let recordingFailed = false;
  for (const { action, verdict } of evaluated) {
    const record = decisionRecord(event, action ?? undefined, verdict, recordEffect);
    if (recorder) {
      try {
        const result = await recorder.record(record);
        if (!result.ok && recordEffect !== 'deny') recordingFailed = true;
      } catch {
        if (recordEffect !== 'deny') recordingFailed = true;
      }
    }
  }

  // Fail closed: if an allow or ask decision could not be recorded, deny.
  if (recordingFailed && recordEffect !== 'deny') {
    return {
      effect: 'deny',
      message: 'Permiscope could not record all decisions; failing closed',
    };
  }

  return finalResult;
}
