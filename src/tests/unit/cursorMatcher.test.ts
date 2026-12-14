import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HOST_CONFIGS, planInit } from '../../cli/setup';
import { AGENT_PROMPTS } from '../../../web/src/snippets';

/** The matcher `init` used to generate for Cursor shell execution (#329). */
const OLD_MATCHER = /curl|wget|rm|npm|git|node|python/;

const COMMANDS_THAT_MISSED = [
  'bash -c "ls"',
  'sh -c "ls"',
  'pwsh -Command "Get-ChildItem"',
  'bun run dev',
  'deno run main.ts',
  'go run .',
  'cargo run',
  'perl -e 1',
  'ruby -e 1',
  'ls -la',
  'echo hi',
];

/** Cursor semantics: no matcher fires on every occurrence; a matcher is a regex on the command. */
function firesForShell(matcher: string | undefined, command: string): boolean {
  return (
    matcher === undefined || matcher === '' || matcher === '*' || new RegExp(matcher).test(command)
  );
}

interface CursorHooksConfig {
  hooks: {
    beforeShellExecution: Array<{ matcher?: string; failClosed?: boolean }>;
    preToolUse: Array<{ matcher?: string }>;
  };
}

describe('Cursor shell matcher (#329)', () => {
  test('reproduces the old behaviour: the substring matcher missed interpreters', () => {
    for (const command of COMMANDS_THAT_MISSED) {
      expect(OLD_MATCHER.test(command)).toBe(false);
    }
    expect(OLD_MATCHER.test('npm test')).toBe(true);
  });

  test('generated config has no shell matcher, so every command reaches the hook', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-cursor-'));
    try {
      const plan = planInit(root, 'cursor');
      const config = JSON.parse(plan.after) as CursorHooksConfig;
      const shell = config.hooks.beforeShellExecution[0];
      expect(shell.matcher).toBeUndefined();
      expect(shell.failClosed).toBe(true);
      for (const command of COMMANDS_THAT_MISSED) {
        expect(firesForShell(shell.matcher, command)).toBe(true);
      }
      // The tool-name layer stays: preToolUse still matches the Shell tool.
      expect(config.hooks.preToolUse[0].matcher).toContain('Shell');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('the packaged host config template agrees', () => {
    const config = HOST_CONFIGS.cursor.config as unknown as CursorHooksConfig;
    expect(config.hooks.beforeShellExecution[0].matcher).toBeUndefined();
  });

  test('the landing-page prompt snippet carries the same matcherless config', () => {
    const prompt = AGENT_PROMPTS.cursor;
    expect(prompt).not.toContain('curl|wget|rm|npm|git|node|python');
    const json = prompt.slice(prompt.indexOf('{'), prompt.lastIndexOf('}') + 1);
    const config = JSON.parse(json) as CursorHooksConfig;
    expect(config.hooks.beforeShellExecution[0].matcher).toBeUndefined();
  });

  test('the checked-in example config has no shell matcher', () => {
    const example = path.resolve(__dirname, '../../../examples/cursor/hooks.json');
    const config = JSON.parse(fs.readFileSync(example, 'utf-8')) as CursorHooksConfig;
    expect(config.hooks.beforeShellExecution[0].matcher).toBeUndefined();
    expect(config.hooks.preToolUse[0].matcher).toContain('Shell');
  });
});
