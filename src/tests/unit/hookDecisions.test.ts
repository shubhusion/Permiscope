import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { defaultPolicy } from '../../defaults/defaultPolicy';
import { runHook } from '../../hooks/claude';
import {
  createHookDecisionRecorder,
  HookDecision,
  HookDecisionRecorder,
} from '../../hooks/decisions';
import { AuditLogger } from '../../logging/AuditLogger';
import { evaluatePermission, PermissionEvent } from '../../../plugins/opencode/src/permission';

const FIXED = new Date('2026-11-29T00:00:00.000Z');
const SECRET = 'hook-decision-test-key';
const directories: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-hook-decisions-'));
  directories.push(dir);
  return dir;
}

function environment(dir: string, overrides: Record<string, string | undefined> = {}) {
  return {
    ...process.env,
    PERMISCOPE_HOOK_LOG: 'on',
    PERMISCOPE_HOOK_LOG_DIR: dir,
    PERMISCOPE_AUDIT_SECRET: SECRET,
    PERMISCOPE_HOOK_REQUIRE_SIGNATURE: undefined,
    ...overrides,
  } as NodeJS.ProcessEnv;
}

function verifier(dir: string, secret?: string): AuditLogger {
  return new AuditLogger(dir, false, {
    segmented: true,
    logDir: dir,
    secret,
    warnOnUnsigned: false,
  });
}

afterEach(() => {
  while (directories.length) {
    const dir = directories.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('hook decision records', () => {
  test('writes a signed, verifiable record with hook metadata', async () => {
    const dir = tempDir();
    const recorder = createHookDecisionRecorder({
      directory: dir,
      env: environment(dir),
      now: () => FIXED,
    });
    expect(recorder).not.toBeNull();

    const result = await recorder!.record({
      host: 'claude-code',
      tool: 'Bash',
      sessionId: 'session-1',
      action: {
        actionName: 'run_command',
        parameters: { command: 'npm test' },
        agentId: 'session-1',
        timestamp: FIXED,
      },
      verdict: 'allow',
      effect: 'allow',
      reason: 'Permiscope allowed: ALLOWED',
      reasonCode: 'ALLOWED',
    });
    expect(result.ok).toBe(true);

    const logger = verifier(dir, SECRET);
    expect(logger.verifyChain()).toMatchObject({ valid: true });
    const entries = logger.readEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].signature).toBeDefined();
    expect(entries[0].hook).toMatchObject({
      host: 'claude-code',
      tool: 'Bash',
      sessionId: 'session-1',
      verdict: 'allow',
      hostEffect: 'allow',
      reasonCode: 'ALLOWED',
    });
    expect(entries[0].action.parameters).toEqual({ command: 'npm test' });
  });

  test('produces a valid but unsigned chain without a secret', async () => {
    const dir = tempDir();
    const recorder = createHookDecisionRecorder({
      directory: dir,
      env: environment(dir, { PERMISCOPE_AUDIT_SECRET: undefined }),
      now: () => FIXED,
    });
    const result = await recorder!.record({
      host: 'codex',
      tool: 'Bash',
      verdict: 'deny',
      effect: 'deny',
      reason: 'Permiscope blocked: GUARDRAIL_COMMAND',
      reasonCode: 'GUARDRAIL_COMMAND',
    });
    expect(result.ok).toBe(true);

    const logger = verifier(dir);
    expect(logger.verifyChain()).toMatchObject({ valid: true });
    expect(logger.readEntries()[0].signature).toBeUndefined();
  });

  test('requires a signing key when strict signing is enabled', async () => {
    const dir = tempDir();
    const recorder = createHookDecisionRecorder({
      directory: dir,
      env: environment(dir, {
        PERMISCOPE_AUDIT_SECRET: undefined,
        PERMISCOPE_HOOK_REQUIRE_SIGNATURE: 'true',
      }),
    });
    const result = await recorder!.record({
      host: 'claude-code',
      verdict: 'allow',
      effect: 'allow',
      reason: 'Permiscope allowed: ALLOWED',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/signing secret required/i);
  });

  test('PERMISCOPE_HOOK_LOG=off creates no log', () => {
    const dir = path.join(tempDir(), 'disabled');
    expect(
      createHookDecisionRecorder({
        directory: dir,
        env: environment(dir, { PERMISCOPE_HOOK_LOG: 'off' }),
      }),
    ).toBeNull();
    expect(fs.existsSync(dir)).toBe(false);
  });

  test('an unwritable log directory makes recording fail', async () => {
    const dir = tempDir();
    const blocker = path.join(dir, 'not-a-directory');
    fs.writeFileSync(blocker, 'x');
    const recorder = createHookDecisionRecorder({
      directory: dir,
      env: environment(blocker),
    });
    const result = await recorder!.record({
      host: 'cursor',
      verdict: 'allow',
      effect: 'allow',
      reason: 'Permiscope allowed: ALLOWED',
    });
    expect(result.ok).toBe(false);
  });

  test('minimizes action parameters before writing', async () => {
    const dir = tempDir();
    const recorder = createHookDecisionRecorder({ directory: dir, env: environment(dir) });
    await recorder!.record({
      host: 'claude-code',
      tool: 'Write',
      action: {
        actionName: 'write_file',
        parameters: { path: 'safe.txt', content: 'secret content', token: 'abc' },
        agentId: 'session',
        timestamp: FIXED,
      },
      verdict: 'allow',
      effect: 'allow',
      reason: 'Permiscope allowed: ALLOWED',
    });
    const entry = verifier(dir, SECRET).readEntries()[0];
    expect(entry.action.parameters).toEqual({ path: 'safe.txt' });
    // Check the action payload only: a random hex signature can legitimately
    // contain "abc", which made the previous whole-entry regex flaky.
    expect(JSON.stringify(entry)).not.toContain('secret content');
    expect(JSON.stringify(entry.action)).not.toContain('abc');
  });

  test('a failing recorder denies allow and ask but leaves denies intact', async () => {
    const failing: HookDecisionRecorder = {
      async record() {
        return { ok: false, error: 'disk full' };
      },
    };
    const allowed = await runHook(
      JSON.stringify({
        hookEventName: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'npm test' },
        session_id: 's',
      }),
      defaultPolicy,
      FIXED,
      { recorder: failing },
    );
    expect(allowed?.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(allowed?.hookSpecificOutput.permissionDecisionReason).toMatch(/could not record/i);

    const ask = await runHook(
      JSON.stringify({
        hookEventName: 'PreToolUse',
        tool_name: 'TodoWrite',
        tool_input: {},
        session_id: 's',
      }),
      defaultPolicy,
      FIXED,
      { recorder: failing },
    );
    expect(ask?.hookSpecificOutput.permissionDecision).toBe('deny');

    const denied = await runHook(
      JSON.stringify({
        hookEventName: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'rm -r -f /' },
        session_id: 's',
      }),
      defaultPolicy,
      FIXED,
      { recorder: failing },
    );
    expect(denied?.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(denied?.hookSpecificOutput.permissionDecisionReason).toMatch(/GUARDRAIL/);
  });

  test('adapters pass host, tool and effect to the recorder', async () => {
    const calls: HookDecision[] = [];
    const spy: HookDecisionRecorder = {
      async record(decision) {
        calls.push(decision);
        return { ok: true };
      },
    };
    await runHook(
      JSON.stringify({
        hookEventName: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'npm test' },
        session_id: 's1',
      }),
      defaultPolicy,
      FIXED,
      { recorder: spy },
    );
    expect(calls[0]).toMatchObject({
      host: 'claude-code',
      tool: 'Bash',
      sessionId: 's1',
      verdict: 'allow',
      effect: 'allow',
    });

    const event: PermissionEvent = {
      action: 'bash',
      resources: ['echo hello'],
      effect: 'allow',
      sessionID: 'opencode-session',
    };
    expect(await evaluatePermission(event, defaultPolicy, FIXED, { recorder: spy })).toBeNull();
    expect(calls[1]).toMatchObject({
      host: 'opencode',
      tool: 'bash',
      sessionId: 'opencode-session',
      verdict: 'allow',
      effect: 'allow',
    });
  });

  test('malformed and unmapped verdicts carry reason codes', async () => {
    const calls: HookDecision[] = [];
    const spy: HookDecisionRecorder = {
      async record(decision) {
        calls.push(decision);
        return { ok: true };
      },
    };
    await runHook('not json', defaultPolicy, FIXED, { recorder: spy });
    expect(calls[0]).toMatchObject({
      verdict: 'deny',
      effect: 'deny',
      reasonCode: 'MALFORMED_INPUT',
    });

    await runHook(
      JSON.stringify({ hookEventName: 'PreToolUse', tool_name: 'TodoWrite', tool_input: {} }),
      defaultPolicy,
      FIXED,
      { recorder: spy },
    );
    expect(calls[1]).toMatchObject({ verdict: 'ask', effect: 'ask', reasonCode: 'UNMAPPED_TOOL' });
  });
});
