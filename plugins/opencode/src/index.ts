import { Policy } from '../../../src/core/types';
import { createHookDecisionRecorder } from '../../../src/hooks/decisions';
import { resolvePolicy } from '../../../src/policy/loadPolicy';
import { resolveApprovalMode } from './approval';
import { evaluatePermission, PermissionEvent } from './permission';

interface PermissionHookContext {
  hook(
    name: 'evaluate',
    callback: (event: PermissionEvent) => Promise<void> | void,
  ): Promise<unknown>;
}

interface PluginContext {
  permission: PermissionHookContext;
  location?: { directory?: string };
  options?: Record<string, unknown>;
}

const plugin = {
  id: 'permiscope',
  async setup(ctx: PluginContext): Promise<void> {
    const directory = ctx.location?.directory ?? process.cwd();
    const recorder = createHookDecisionRecorder({ directory });
    const { mode, warning } = resolveApprovalMode(ctx.options?.approvalMode);
    if (warning) console.error(`[permiscope] ${warning}`);
    if (
      (mode === 'ask' || mode === 'passthrough') &&
      process.argv.includes('--auto')
    ) {
      console.error(
        `[permiscope] approval mode "${mode}" with --auto: approval requests may be auto-approved by OpenCode`,
      );
    }

    let policy: Policy | null = null;
    let policyError: string | undefined;
    const optionFile = ctx.options?.policyFile;
    try {
      policy = resolvePolicy({
        policyFile: typeof optionFile === 'string' ? optionFile : undefined,
        cwd: directory,
        baseDir: directory,
      }).policy;
    } catch (error) {
      policyError = error instanceof Error ? error.message : String(error);
      console.error(`[permiscope] ${policyError}; denying allow/ask decisions`);
    }

    await ctx.permission.hook('evaluate', async (event) => {
      if (!policy) {
        if (event.effect !== 'deny') {
          const reason = `Permiscope blocked: POLICY_FILE_INVALID: ${policyError ?? 'policy unavailable'}`;
          event.effect = 'deny';
          event.message = reason;
          if (recorder) {
            await recorder.record({
              host: 'opencode',
              tool: event.action,
              sessionId: event.sessionID,
              verdict: 'deny',
              effect: 'deny',
              reason,
              reasonCode: 'POLICY_FILE_INVALID',
            });
          }
        }
        return;
      }

      const verdict = await evaluatePermission(event, policy, new Date(), {
        recorder,
        approvalMode: mode,
      });
      if (!verdict) return;
      event.effect = verdict.effect;
      event.message = verdict.message;
    });
  },
};

export default plugin;
