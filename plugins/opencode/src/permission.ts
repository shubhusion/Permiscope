import { Action, Policy } from '../../../src/core/types';
import { defaultPolicy } from '../../../src/defaults/defaultPolicy';
import { evaluateHookAction } from '../../../src/hooks/evaluate';

export interface PermissionEvent {
  action: string;
  resources: readonly string[];
  effect: 'allow' | 'ask' | 'deny';
  message?: string;
}

export interface PermissionVerdict {
  effect: 'allow' | 'ask' | 'deny';
  message: string;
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
): Promise<PermissionVerdict | null> {
  if (event.effect === 'deny') return null;

  const action = mapPermission(event.action, event.resources ?? [], now);
  if (!action) {
    if (event.effect === 'allow') {
      return { effect: 'deny', message: 'Permiscope does not map this tool; failing closed' };
    }
    return null;
  }

  const verdict = await evaluateHookAction(action, policy);
  if (verdict.decision === 'deny') return { effect: 'deny', message: verdict.reason };
  if (verdict.decision === 'ask') {
    // An `ask` is auto-approved by `opencode run --auto`, which would silently
    // bypass approval. Fail closed in this adapter and tell the user how to
    // obtain a real human decision.
    return {
      effect: 'deny',
      message: `${verdict.reason}. Rerun without --auto or use an approval-capable host`,
    };
  }
  return null;
}
