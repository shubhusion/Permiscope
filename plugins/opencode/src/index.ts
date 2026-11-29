import { createHookDecisionRecorder } from '../../../src/hooks/decisions';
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
}

const plugin = {
  id: 'permiscope',
  async setup(ctx: PluginContext): Promise<void> {
    const recorder = createHookDecisionRecorder({ directory: ctx.location?.directory });
    await ctx.permission.hook('evaluate', async (event) => {
      const verdict = await evaluatePermission(event, undefined, new Date(), { recorder });
      if (!verdict) return;
      event.effect = verdict.effect;
      event.message = verdict.message;
    });
  },
};

export default plugin;
