import { evaluatePermission, PermissionEvent } from './permission';

interface PermissionHookContext {
  hook(
    name: 'evaluate',
    callback: (event: PermissionEvent) => Promise<void> | void,
  ): Promise<unknown>;
}

interface PluginContext {
  permission: PermissionHookContext;
}

const plugin = {
  id: 'permiscope',
  async setup(ctx: PluginContext): Promise<void> {
    await ctx.permission.hook('evaluate', async (event) => {
      const verdict = await evaluatePermission(event);
      if (!verdict) return;
      event.effect = verdict.effect;
      event.message = verdict.message;
    });
  },
};

export default plugin;
