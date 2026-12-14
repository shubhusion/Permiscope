import * as path from 'path';
import { finalizeHookDecision, HookDecisionRecorder } from '../../hooks/decisions';
import { mapHookAction, runHook } from '../../hooks/claude';
import { runCursorHook } from '../../hooks/cursor';
import { runCodexHook } from '../../hooks/codex';
import { evaluatePermission } from '../../../plugins/opencode/src/permission';
import { createHookPolicy } from '../../defaults/hookPolicy';

const FIXED = new Date('2026-12-14T00:00:00Z');
const ROOT = process.cwd();

describe('hook fail-open edges (#337)', () => {
  test('Claude tool_input path cannot override the governed file_path', async () => {
    const protectedPath = path.join(ROOT, '.permiscope', 'policy.json');
    const mapped = mapHookAction(
      {
        tool_name: 'Write',
        tool_input: { file_path: protectedPath, path: path.join(ROOT, 'src', 'safe.txt') },
      },
      FIXED,
    );
    expect(mapped?.parameters.path).toBe(protectedPath);

    const output = await runHook(
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Write',
        tool_input: { file_path: protectedPath, path: path.join(ROOT, 'src', 'safe.txt') },
        session_id: 's1',
      }),
      undefined,
      FIXED,
      { recorder: null },
    );
    expect(output?.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(output?.hookSpecificOutput.permissionDecisionReason).toMatch(/GUARDRAIL_PROTECTED_PATH/);
  });

  test('non-string tool_name does not throw on any adapter', async () => {
    const cursor = await runCursorHook(
      JSON.stringify({ hook_event_name: 'preToolUse', tool_name: 42, tool_input: {} }),
      undefined,
      FIXED,
      { recorder: null },
    );
    expect(cursor?.permission).toBe('deny');

    const codex = await runCodexHook(
      JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: ['Bash'], tool_input: {} }),
      undefined,
      FIXED,
      { recorder: null },
    );
    expect(codex?.hookSpecificOutput.permissionDecision).toBe('deny');

    const claude = await runHook(
      JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 42, tool_input: {} }),
      undefined,
      FIXED,
      { recorder: null },
    );
    // Unmapped Claude tools ask for confirmation rather than throwing.
    expect(claude?.hookSpecificOutput.permissionDecision).toBe('ask');
  });

  test('a throwing recorder converts allow to deny and keeps deny as deny', async () => {
    const recorder: HookDecisionRecorder = {
      record: async () => {
        throw new Error('disk exploded');
      },
    };
    const decision = {
      host: 'claude-code' as const,
      verdict: 'allow' as const,
      effect: 'allow' as const,
      reason: 'ok',
    };
    const allowed = await finalizeHookDecision({
      decision,
      output: 'allow-output',
      recorder,
      isDeny: (value) => value === 'deny-output',
      deny: (reason) => `denied: ${reason}`,
    });
    expect(allowed).toMatch(/^denied: Permiscope could not record/);

    const denied = await finalizeHookDecision({
      decision: { ...decision, verdict: 'deny' as const },
      output: 'deny-output',
      recorder,
      isDeny: (value) => value === 'deny-output',
      deny: (reason) => `denied: ${reason}`,
    });
    expect(denied).toBe('deny-output');
  });

  test('OpenCode empty resources deny under host allow, pass through under ask', async () => {
    const policy = createHookPolicy(ROOT);
    await expect(
      evaluatePermission({ action: 'bash', resources: [], effect: 'allow' }, policy, FIXED, {
        recorder: null,
      }),
    ).resolves.toMatchObject({ effect: 'deny' });
    await expect(
      evaluatePermission({ action: 'bash', resources: [], effect: 'ask' }, policy, FIXED, {
        recorder: null,
      }),
    ).resolves.toBeNull();
  });

  test('OpenCode throwing recorder fails an allowed action closed', async () => {
    const recorder: HookDecisionRecorder = {
      record: async () => {
        throw new Error('recorder boom');
      },
    };
    const verdict = await evaluatePermission(
      { action: 'bash', resources: ['npm test'], effect: 'allow' },
      createHookPolicy(ROOT),
      FIXED,
      { recorder },
    );
    expect(verdict).toMatchObject({ effect: 'deny' });
  });

  test('OpenCode non-string action does not throw', async () => {
    const verdict = await evaluatePermission(
      { action: 7 as unknown as string, resources: ['npm test'], effect: 'allow' },
      createHookPolicy(ROOT),
      FIXED,
      { recorder: null },
    );
    expect(verdict).toMatchObject({ effect: 'deny' });
  });
});
