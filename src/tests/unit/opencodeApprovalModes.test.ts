import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import plugin from '../../../plugins/opencode/src/index';
import { resolveApprovalMode } from '../../../plugins/opencode/src/approval';
import { evaluatePermission, PermissionEvent } from '../../../plugins/opencode/src/permission';
import { Policy } from '../../core/types';
import { HookDecision, HookDecisionRecorder } from '../../hooks/decisions';

const FIXED = new Date('2026-11-29T00:00:00.000Z');
const approvalPolicy: Policy = {
  scopes: [
    { actionName: 'run_command', decision: 'REQUIRE_APPROVAL', allowedCommands: ['echo hi'] },
  ],
};
const blockedPolicy: Policy = { scopes: [{ actionName: 'run_command', decision: 'BLOCK' }] };
const allowedPolicy: Policy = {
  scopes: [{ actionName: 'run_command', decision: 'ALLOW', allowedCommands: ['echo hi'] }],
};

function event(
  effect: PermissionEvent['effect'] = 'allow',
  action = 'bash',
  resources: string[] = ['echo hi'],
): PermissionEvent {
  return { action, resources, effect, sessionID: 'session-1' };
}

function recorderSpy(): { recorder: HookDecisionRecorder; calls: HookDecision[] } {
  const calls: HookDecision[] = [];
  return {
    calls,
    recorder: {
      async record(decision) {
        calls.push(decision);
        return { ok: true };
      },
    },
  };
}

describe('OpenCode approval modes', () => {
  test('resolves option, environment and invalid values', () => {
    expect(resolveApprovalMode('ask', {}).mode).toBe('ask');
    expect(resolveApprovalMode(undefined, { PERMISCOPE_APPROVAL_MODE: 'passthrough' }).mode).toBe(
      'passthrough',
    );
    expect(resolveApprovalMode('deny', { PERMISCOPE_APPROVAL_MODE: 'ask' }).mode).toBe('deny');
    expect(resolveApprovalMode('unknown', {})).toMatchObject({
      mode: 'deny',
      warning: expect.stringContaining('failing closed'),
    });
  });

  test('deny mode keeps the existing fail-closed behavior', async () => {
    const result = await evaluatePermission(event(), approvalPolicy, FIXED, {
      approvalMode: 'deny',
    });
    expect(result?.effect).toBe('deny');
    expect(result?.message).toMatch(/Rerun without --auto/);
  });

  test('ask mode surfaces an approval request to the host', async () => {
    const result = await evaluatePermission(event(), approvalPolicy, FIXED, {
      approvalMode: 'ask',
    });
    expect(result).toMatchObject({ effect: 'ask' });
    expect(result?.message).toMatch(/APPROVAL_REQUIRED/);
  });

  test('passthrough mode leaves the host decision unchanged', async () => {
    const result = await evaluatePermission(event(), approvalPolicy, FIXED, {
      approvalMode: 'passthrough',
    });
    expect(result).toBeNull();
    const alreadyAsking = await evaluatePermission(event('ask'), approvalPolicy, FIXED, {
      approvalMode: 'passthrough',
    });
    expect(alreadyAsking).toBeNull();
  });

  test('an invalid mode fails closed to deny', async () => {
    const result = await evaluatePermission(event(), approvalPolicy, FIXED, {
      approvalMode: 'nonsense' as 'deny',
    });
    expect(result?.effect).toBe('deny');
  });

  test('BLOCK denies in every mode', async () => {
    for (const approvalMode of ['deny', 'ask', 'passthrough'] as const) {
      const result = await evaluatePermission(event(), blockedPolicy, FIXED, { approvalMode });
      expect(result?.effect).toBe('deny');
    }
  });

  test('a host ask is never downgraded to allow', async () => {
    for (const approvalMode of ['deny', 'ask', 'passthrough'] as const) {
      expect(
        await evaluatePermission(event('ask'), allowedPolicy, FIXED, { approvalMode }),
      ).toBeNull();
    }
  });

  test('a host deny is left unchanged in every mode', async () => {
    for (const approvalMode of ['deny', 'ask', 'passthrough'] as const) {
      expect(
        await evaluatePermission(event('deny'), approvalPolicy, FIXED, { approvalMode }),
      ).toBeNull();
    }
  });

  test('unmapped tools deny when the host would allow in every mode', async () => {
    for (const approvalMode of ['deny', 'ask', 'passthrough'] as const) {
      const result = await evaluatePermission(event('allow', 'unknown'), approvalPolicy, FIXED, {
        approvalMode,
      });
      expect(result?.effect).toBe('deny');
    }
  });

  test('decision records capture the effective host effect per mode', async () => {
    for (const [approvalMode, expected] of [
      ['deny', 'deny'],
      ['ask', 'ask'],
      ['passthrough', 'allow'],
    ] as const) {
      const { recorder, calls } = recorderSpy();
      await evaluatePermission(event(), approvalPolicy, FIXED, { approvalMode, recorder });
      expect(calls[0]).toMatchObject({
        host: 'opencode',
        verdict: 'ask',
        effect: expected,
      });
    }
  });

  test('plugin setup uses options and falls back to the environment', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-approval-'));
    const previous = process.env.PERMISCOPE_APPROVAL_MODE;
    let captured: ((value: PermissionEvent) => Promise<void> | void) | undefined;
    const ctx = {
      permission: {
        hook: async (_name: string, callback: (value: PermissionEvent) => Promise<void> | void) => {
          captured = callback;
          return undefined;
        },
      },
      location: { directory: dir },
      options: { approvalMode: 'ask' } as Record<string, unknown>,
    };

    try {
      await plugin.setup(ctx);
      expect(captured).toBeDefined();
      const asking = event('allow', 'read', [path.join(dir, '.env')]);
      await captured!(asking);
      expect(asking.effect).toBe('ask');

      delete process.env.PERMISCOPE_APPROVAL_MODE;
      process.env.PERMISCOPE_APPROVAL_MODE = 'passthrough';
      ctx.options = {};
      await plugin.setup(ctx);
      const passed = event('allow', 'read', [path.join(dir, '.env')]);
      await captured!(passed);
      expect(passed.effect).toBe('allow');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      if (previous === undefined) delete process.env.PERMISCOPE_APPROVAL_MODE;
      else process.env.PERMISCOPE_APPROVAL_MODE = previous;
    }
  });
});
