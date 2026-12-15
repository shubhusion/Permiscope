import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PermiscopeAdapter } from '../../adapters/PermiscopeAdapter';
import { McpGovernor } from '../../adapters/McpGovernor';
import { Action, Policy } from '../../core/types';
import { PolicyEngine } from '../../engine/PolicyEngine';
import {
  loadPolicyFile,
  mergePolicy,
  PolicyFileError,
  resolvePolicy,
} from '../../policy/loadPolicy';
import { createSidecar } from '../../sidecar/server';
import { AuditLogger } from '../../logging/AuditLogger';

const directories: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-policy-'));
  directories.push(dir);
  return dir;
}

function writePolicy(dir: string, document: unknown, name = 'policy.json'): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify(document));
  return file;
}

function action(actionName: string, parameters: Record<string, unknown> = {}): Action {
  return { actionName, parameters, agentId: 'test', timestamp: new Date() };
}

afterEach(() => {
  while (directories.length) {
    const dir = directories.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('declarative policy files', () => {
  test('extend adds a command without replacing the default allowlist', async () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [
        { id: 'run_command:default', mode: 'extend', allowedCommands: ['python --version'] },
      ],
    });
    const loaded = loadPolicyFile(file, { baseDir: dir });
    const scope = loaded.policy.scopes.find((item) => item.id === 'run_command:default');
    expect(scope?.decision).toBe('ALLOW');
    expect(scope?.allowedCommands).toContain('npm test');
    expect(scope?.allowedCommands).toContain('python --version');
    expect(scope?.blockedCommandPatterns).toBeDefined();
    await expect(
      new PolicyEngine(loaded.policy).evaluateDetailed(
        action('run_command', { command: 'python --version' }),
      ),
    ).resolves.toMatchObject({ decision: 'ALLOW' });
  });

  test('replace substitutes a declarative scope and resolves relative paths', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [
        {
          id: 'write_file:default',
          mode: 'replace',
          decision: 'ALLOW',
          allowedPaths: ['./safe'],
        },
      ],
    });
    const loaded = loadPolicyFile(file, { baseDir: dir });
    const scope = loaded.policy.scopes.find((item) => item.id === 'write_file:default');
    expect(scope?.decision).toBe('ALLOW');
    expect(scope?.allowedPaths).toEqual([path.resolve(dir, 'safe')]);
  });

  test('new scopes can tighten an action', async () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'mcp:delete_all', decision: 'BLOCK' }],
    });
    const loaded = loadPolicyFile(file, { baseDir: dir });
    expect(loaded.policy.scopes).toHaveLength(6);
    await expect(new PolicyEngine(loaded.policy).evaluate(action('mcp:delete_all'))).resolves.toBe(
      'BLOCK',
    );
  });

  test('new ALLOW scopes cannot silently loosen a default block', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'run_command', decision: 'ALLOW', allowedCommands: ['echo hi'] }],
    });
    const loaded = loadPolicyFile(file, { baseDir: dir });
    expect(loaded.warnings.join(' ')).toMatch(/cannot loosen/);
  });

  test('a new ALLOW scope cannot silently restore unrestricted commands', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'run_command', decision: 'ALLOW' }],
    });
    expect(() => loadPolicyFile(file, { baseDir: dir })).toThrow(/allowUnrestrictedCommands/);
  });

  test('replace cannot silently drop the command allowlist', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ id: 'run_command:default', mode: 'replace', decision: 'ALLOW' }],
    });
    expect(() => loadPolicyFile(file, { baseDir: dir })).toThrow(/allowUnrestrictedCommands/);
  });

  test('an explicit opt-in can replace the command allowlist', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [
        {
          id: 'run_command:default',
          mode: 'replace',
          decision: 'ALLOW',
          allowUnrestrictedCommands: true,
        },
      ],
    });
    const loaded = loadPolicyFile(file, { baseDir: dir });
    expect(loaded.warnings.join(' ')).toMatch(/drops allowedCommands/);
    expect(
      loaded.policy.scopes.find((scope) => scope.id === 'run_command:default')?.allowedCommands,
    ).toBeUndefined();
  });

  test('an explicit opt-in allows a new unrestricted command scope', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'run_command', decision: 'ALLOW', allowUnrestrictedCommands: true }],
    });
    const loaded = loadPolicyFile(file, { baseDir: dir });
    expect(
      loaded.policy.scopes.some(
        (scope) => scope.actionName === 'run_command' && scope.allowedCommands === undefined,
      ),
    ).toBe(true);
  });

  test('replace cannot change a scope actionName', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [
        {
          id: 'write_file:default',
          mode: 'replace',
          actionName: 'run_command',
          decision: 'ALLOW',
          allowedCommands: ['echo hi'],
        },
      ],
    });
    expect(() => loadPolicyFile(file, { baseDir: dir })).toThrow(PolicyFileError);
    expect(() => loadPolicyFile(file, { baseDir: dir })).toThrow(
      /replace cannot change actionName/,
    );
  });

  test('the two-scope rename bypass fails validation', () => {
    const dir = tempDir();
    const file = writePolicy(
      dir,
      {
        version: 1,
        scopes: [
          {
            id: 'run_command:default',
            mode: 'replace',
            actionName: 'host_capability',
            decision: 'ALLOW',
          },
          {
            id: 'host_capability:default',
            mode: 'replace',
            actionName: 'run_command',
            decision: 'ALLOW',
          },
        ],
      },
      'rename.json',
    );
    expect(() => loadPolicyFile(file, { baseDir: dir })).toThrow(/cannot change actionName/);
  });

  test('wildcard ALLOW scopes matching run_command require the explicit opt-in', () => {
    const dir = tempDir();
    for (const actionName of ['run_*', '*']) {
      const file = writePolicy(
        dir,
        { version: 1, scopes: [{ actionName, decision: 'ALLOW' }] },
        `wildcard-${actionName.length}.json`,
      );
      expect(() => loadPolicyFile(file, { baseDir: dir })).toThrow(/allowUnrestrictedCommands/);
    }

    const withAllowlist = writePolicy(
      dir,
      {
        version: 1,
        scopes: [{ actionName: 'run_*', decision: 'ALLOW', allowedCommands: ['echo hi'] }],
      },
      'wildcard-allowlist.json',
    );
    expect(loadPolicyFile(withAllowlist, { baseDir: dir }).policy.scopes).toHaveLength(6);

    const optedIn = writePolicy(
      dir,
      {
        version: 1,
        scopes: [{ actionName: 'run_*', decision: 'ALLOW', allowUnrestrictedCommands: true }],
      },
      'wildcard-optin.json',
    );
    expect(loadPolicyFile(optedIn, { baseDir: dir }).policy.scopes).toHaveLength(6);
  });

  test('code-defined base scopes are exempt while declarative replacements need opt-in', () => {
    const dir = tempDir();
    const basePolicy: Policy = {
      scopes: [
        { id: 'code:commands', actionName: 'run_command', decision: 'ALLOW' },
        { id: 'code:wildcard', actionName: 'run_*', decision: 'ALLOW' },
      ],
    };
    const unrelated = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'mcp:note', decision: 'BLOCK' }],
    });
    const loaded = loadPolicyFile(unrelated, { baseDir: dir, basePolicy });
    expect(
      loaded.policy.scopes.find((scope) => scope.id === 'code:commands')?.allowedCommands,
    ).toBeUndefined();

    const extended = mergePolicy(
      basePolicy,
      [{ id: 'code:commands', mode: 'extend', blockedCommandPatterns: ['rm -rf'] }],
      dir,
    );
    expect(
      extended.policy.scopes.find((scope) => scope.id === 'code:commands')?.allowedCommands,
    ).toBeUndefined();

    expect(() =>
      mergePolicy(basePolicy, [{ id: 'code:commands', mode: 'replace', decision: 'ALLOW' }], dir),
    ).toThrow(/allowUnrestrictedCommands/);
    expect(() =>
      mergePolicy(basePolicy, [{ id: 'code:wildcard', mode: 'replace', decision: 'ALLOW' }], dir),
    ).toThrow(/allowUnrestrictedCommands/);

    const replacedWithOptIn = mergePolicy(
      basePolicy,
      [
        {
          id: 'code:commands',
          mode: 'replace',
          decision: 'ALLOW',
          allowUnrestrictedCommands: true,
        },
      ],
      dir,
    );
    expect(
      replacedWithOptIn.policy.scopes.find((scope) => scope.id === 'code:commands')
        ?.allowedCommands,
    ).toBeUndefined();
  });

  test('a new unrestricted command scope is rejected even without a base allowlist', () => {
    const dir = tempDir();
    const basePolicy: Policy = {
      scopes: [{ id: 'other:default', actionName: 'other', decision: 'ALLOW' }],
    };
    expect(() =>
      mergePolicy(basePolicy, [{ actionName: 'run_command', decision: 'ALLOW' }], dir),
    ).toThrow(/allowUnrestrictedCommands/);
  });

  test('rejects unknown ids, duplicate ids and mode without id', () => {
    const dir = tempDir();
    const unknown = writePolicy(
      dir,
      { version: 1, scopes: [{ id: 'missing', decision: 'ALLOW' }] },
      'unknown.json',
    );
    expect(() => loadPolicyFile(unknown)).toThrow(PolicyFileError);
    expect(() => loadPolicyFile(unknown)).toThrow(/unknown id/);

    const duplicate = writePolicy(
      dir,
      {
        version: 1,
        scopes: [
          { id: 'run_command:default', mode: 'extend', allowedCommands: ['echo hi'] },
          { id: 'run_command:default', mode: 'extend', allowedCommands: ['echo bye'] },
        ],
      },
      'duplicate.json',
    );
    expect(() => loadPolicyFile(duplicate)).toThrow(/duplicate id/);

    const noId = writePolicy(
      dir,
      { version: 1, scopes: [{ mode: 'extend', actionName: 'x', decision: 'ALLOW' }] },
      'noid.json',
    );
    expect(() => loadPolicyFile(noId)).toThrow(/mode requires an id/);
  });

  test('rejects code predicates and replacing predicate-based scopes', () => {
    const dir = tempDir();
    const predicate = writePolicy(
      dir,
      { version: 1, scopes: [{ actionName: 'x', decision: 'ALLOW', when: 'true' }] },
      'predicate.json',
    );
    expect(() => loadPolicyFile(predicate)).toThrow(/cannot be expressed/);

    const replace = writePolicy(
      dir,
      { version: 1, scopes: [{ id: 'read_file:sensitive', mode: 'replace', decision: 'ALLOW' }] },
      'replace.json',
    );
    expect(() => loadPolicyFile(replace)).toThrow(/code predicates/);
  });

  test('rejects unknown keys', () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'x', decision: 'ALLOW', allowedPath: ['./'] }],
    });
    expect(() => loadPolicyFile(file)).toThrow(PolicyFileError);
    expect(() => loadPolicyFile(file)).toThrow(/unrecognized key/i);
  });

  test('rejects unsafe regexes and invalid command allowlists at load time', () => {
    const dir = tempDir();
    const regex = writePolicy(
      dir,
      {
        version: 1,
        scopes: [
          {
            id: 'run_command:default',
            mode: 'replace',
            decision: 'ALLOW',
            blockedCommandPatterns: ['('],
          },
        ],
      },
      'regex.json',
    );
    expect(() => loadPolicyFile(regex)).toThrow(PolicyFileError);

    const commands = writePolicy(
      dir,
      {
        version: 1,
        scopes: [
          {
            id: 'run_command:default',
            mode: 'replace',
            decision: 'ALLOW',
            allowedCommands: ['echo && rm'],
          },
        ],
      },
      'commands.json',
    );
    expect(() => loadPolicyFile(commands)).toThrow(PolicyFileError);
  });

  test('rejects missing, invalid and oversized files', () => {
    const dir = tempDir();
    expect(() => loadPolicyFile(path.join(dir, 'missing.json'))).toThrow(PolicyFileError);

    const invalid = path.join(dir, 'invalid.json');
    fs.writeFileSync(invalid, '{');
    expect(() => loadPolicyFile(invalid)).toThrow(/invalid JSON/);

    const large = path.join(dir, 'large.json');
    fs.writeFileSync(
      large,
      JSON.stringify({ version: 1, scopes: [] }).padEnd(1024 * 1024 + 1, 'x'),
    );
    expect(() => loadPolicyFile(large)).toThrow(/exceeds/);
  });

  test('resolvePolicy precedence is explicit policy, named file, project file, default', () => {
    const dir = tempDir();
    const named = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'named:action', decision: 'ALLOW' }],
    });

    expect(resolvePolicy({ cwd: dir, env: { PERMISCOPE_POLICY_FILE: named } }).source).toBe(named);
    expect(resolvePolicy({ cwd: dir, env: {} }).source).toBe('<default>');

    const projectFile = path.join(dir, '.permiscope', 'policy.json');
    fs.mkdirSync(path.dirname(projectFile), { recursive: true });
    fs.writeFileSync(
      projectFile,
      JSON.stringify({ version: 1, scopes: [{ actionName: 'x', decision: 'BLOCK' }] }),
    );
    expect(resolvePolicy({ cwd: dir, env: {} }).source).toBe(projectFile);

    const explicit = { scopes: [] };
    expect(resolvePolicy({ cwd: dir, env: {}, policy: explicit }).policy).toBe(explicit);
    expect(() => resolvePolicy({ cwd: dir, policy: explicit, policyFile: named })).toThrow(
      /not both/,
    );
    expect(() =>
      resolvePolicy({ cwd: dir, env: { PERMISCOPE_POLICY_FILE: path.join(dir, 'none.json') } }),
    ).toThrow(PolicyFileError);
  });

  test('PermiscopeAdapter loads a policy file', async () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [
        {
          id: 'run_command:default',
          mode: 'replace',
          decision: 'ALLOW',
          allowedCommands: ['echo hi'],
        },
      ],
    });
    const adapter = new PermiscopeAdapter({ policyFile: file, policyBaseDir: dir });
    const engine = adapter.getPolicyEngine();
    await expect(engine.evaluate(action('run_command', { command: 'echo hi' }))).resolves.toBe(
      'ALLOW',
    );
    await expect(engine.evaluate(action('run_command', { command: 'npm test' }))).resolves.toBe(
      'BLOCK',
    );
    expect(() => new PermiscopeAdapter({ policy: { scopes: [] }, policyFile: file })).toThrow(
      /not both/,
    );
  });

  test('McpGovernor loads a policy file', async () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'mcp:dangerous', decision: 'BLOCK' }],
    });
    const governor = new McpGovernor({
      client: { callTool: async () => ({ content: [], isError: false }) },
      policyFile: file,
      policyBaseDir: dir,
    });
    const result = await governor.callTool('dangerous');
    expect(result.decision).toBe('BLOCK');
  });

  test('sidecar loads a policy file', async () => {
    const dir = tempDir();
    const file = writePolicy(dir, {
      version: 1,
      scopes: [{ actionName: 'custom:action', decision: 'ALLOW' }],
    });
    const auditLogger = new AuditLogger(dir, false);
    const { gateway } = createSidecar({
      policyFile: file,
      policyBaseDir: dir,
      token: 't',
      gatewayOptions: { auditLogger },
    });
    await expect(gateway.decide(action('custom:action'))).resolves.toBe('ALLOW');
    expect(() =>
      createSidecar({
        policy: { scopes: [] },
        policyFile: file,
        token: 't',
        gatewayOptions: { auditLogger },
      }),
    ).toThrow(/not both/);
  });
});
