import { Policy, PermissionDecision } from '../../core/types';
import { defaultPolicy } from '../../defaults/defaultPolicy';
import { parseCommand } from '../../engine/commandPolicy';
import { PolicyEngine } from '../../engine/PolicyEngine';

const at = (command: string) => ({
  actionName: 'run_command',
  parameters: { command },
  agentId: 'test',
  timestamp: new Date('2026-12-14T00:00:00Z'),
});

describe('engine fail-closed decisions (#336)', () => {
  test('SHADOW_BLOCK scope returns SHADOW_BLOCK, never ALLOW', async () => {
    const engine = new PolicyEngine({
      scopes: [{ actionName: 'run_command', decision: 'SHADOW_BLOCK' }],
    });
    await expect(engine.evaluate(at('echo hi'))).resolves.toBe('SHADOW_BLOCK');
    const explained = await engine.evaluateDetailed(at('echo hi'));
    expect(explained.reasonCode).toBe('SHADOW_BLOCK');
  });

  test('constructor rejects unknown or miscased decisions', () => {
    for (const decision of ['allow', 'DENY', '', 'MAYBE'] as unknown as PermissionDecision[]) {
      expect(() => new PolicyEngine({ scopes: [{ actionName: 'run_command', decision }] })).toThrow(
        /Invalid decision/,
      );
    }
  });

  test('a scope mutated to an unknown decision after construction blocks', async () => {
    const policy: Policy = { scopes: [{ actionName: 'run_command', decision: 'ALLOW' }] };
    const engine = new PolicyEngine(policy);
    policy.scopes[0].decision = 'allow' as PermissionDecision;
    const explained = await engine.evaluateDetailed(at('echo hi'));
    expect(explained.decision).toBe('BLOCK');
    expect(explained.reasonCode).toBe('INVALID_DECISION');
  });

  test('BLOCK and REQUIRE_APPROVAL behaviour is unchanged', async () => {
    const engine = new PolicyEngine(defaultPolicy);
    await expect(engine.evaluate(at('rm -rf /'))).resolves.toBe('BLOCK');
    await expect(engine.evaluate(at('echo hi'))).resolves.toBe('ALLOW');
  });
});

describe('command parsing fail-closed (#336)', () => {
  test.each([
    'echo hi\ntouch /tmp/pwned',
    'echo hi\rtouch /tmp/pwned',
    'echo hi\r\ntouch /tmp/pwned',
  ])('rejects multi-line command %j', (command) => {
    expect(parseCommand(command).ok).toBe(false);
  });

  test.each([
    'bash -lc id',
    'bash -xc id',
    'sh -s',
    'pwsh -enc aGk=',
    'pwsh -Command Get-Date',
    'powershell -e aGk=',
    'powershell -File x.ps1',
    'cmd //c dir',
    'python -c "print(1)"',
    'node -e "console.log(1)"',
    'perl -e 1',
    'ruby -e 1',
  ])('rejects nested shell / interpreter code execution: %s', (command) => {
    expect(parseCommand(command).ok).toBe(false);
  });

  test('ordinary commands still parse', () => {
    expect(parseCommand('git status --short')).toEqual({
      ok: true,
      argv: ['git', 'status', '--short'],
    });
    expect(parseCommand('python --version').ok).toBe(true);
    expect(parseCommand('node --version').ok).toBe(true);
    expect(parseCommand('powershell -NoProfile Get-Date').ok).toBe(true);
  });

  test('path-qualified and .exe argv[0] cannot bypass anchored block patterns', async () => {
    const engine = new PolicyEngine(defaultPolicy);
    for (const command of [
      'git.exe diff --output=/tmp/x',
      '/usr/bin/git diff --output=/tmp/x',
      'C:/tools/git.exe diff --output=/tmp/x',
      'npm.cmd test --workspace=evil',
    ]) {
      await expect(engine.evaluate(at(command))).resolves.toBe('BLOCK');
    }
  });

  test('benign path-qualified forms still match the allowlist', async () => {
    const engine = new PolicyEngine(defaultPolicy);
    await expect(engine.evaluate(at('/usr/bin/git status'))).resolves.toBe('ALLOW');
    await expect(engine.evaluate(at('git.exe status --short'))).resolves.toBe('ALLOW');
  });

  test('npm test -w=evil is blocked', async () => {
    const engine = new PolicyEngine(defaultPolicy);
    await expect(engine.evaluate(at('npm test -w=evil'))).resolves.toBe('BLOCK');
    await expect(engine.evaluate(at('npm test -w other'))).resolves.toBe('BLOCK');
  });

  test('multi-line commands block under the default policy, not just the parser', async () => {
    const engine = new PolicyEngine(defaultPolicy);
    await expect(engine.evaluate(at('echo hi\ntouch /tmp/pwned'))).resolves.toBe('BLOCK');
    await expect(engine.evaluate(at('git status\ntouch /tmp/pwned'))).resolves.toBe('BLOCK');
  });
});
