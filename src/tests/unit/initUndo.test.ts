import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { applyInit, applyUndo, planInit, planUndo, runInitUndo } from '../../cli/setup';

function workspace(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-undo-'));
}

const TEAMMATE = {
  hooks: {
    PreToolUse: [
      {
        matcher: 'Bash',
        hooks: [{ type: 'command', command: 'teammate-guard.sh' }],
      },
    ],
  },
};

describe('init --undo', () => {
  let root: string;

  beforeEach(() => {
    root = workspace();
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('clean round-trip restores the original file byte-for-byte', () => {
    const file = path.join(root, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const original = `${JSON.stringify(TEAMMATE, null, 2)}\n`;
    fs.writeFileSync(file, original);

    applyInit(planInit(root, 'claude'));
    expect(fs.readFileSync(file, 'utf-8')).not.toBe(original);

    const undo = planUndo(root, 'claude');
    applyUndo(undo);
    expect(fs.readFileSync(file, 'utf-8')).toBe(original);
    expect(undo.removed.length).toBeGreaterThan(0);
  });

  test('undo deletes a file that init created', () => {
    applyInit(planInit(root, 'cursor'));
    const file = path.join(root, '.cursor', 'hooks.json');
    expect(fs.existsSync(file)).toBe(true);

    const undo = planUndo(root, 'cursor');
    expect(undo.after).toBeNull();
    applyUndo(undo);
    expect(fs.existsSync(file)).toBe(false);
  });

  test('a shared file keeps a teammate\u2019s hooks and reports what was left', () => {
    const file = path.join(root, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(TEAMMATE, null, 2)}\n`);
    applyInit(planInit(root, 'claude'));

    const undo = planUndo(root, 'claude');
    expect(undo.kept.join('\n')).toMatch(/kept/);
    applyUndo(undo);
    const restored = JSON.parse(fs.readFileSync(file, 'utf-8')) as typeof TEAMMATE;
    expect(restored).toEqual(TEAMMATE);
  });

  test('a hand-edited Permiscope entry is refused, naming its line', () => {
    const file = path.join(root, '.cursor', 'hooks.json');
    applyInit(planInit(root, 'cursor'));
    const edited = JSON.parse(fs.readFileSync(file, 'utf-8')) as {
      hooks: { beforeShellExecution: Array<Record<string, unknown>> };
    };
    edited.hooks.beforeShellExecution[0].timeout = 99;
    const text = `${JSON.stringify(edited, null, 2)}\n`;
    fs.writeFileSync(file, text);
    const expectedLine =
      text.split('\n').findIndex((line) => line.includes('permiscope@latest hook cursor')) + 1;

    expect(() => planUndo(root, 'cursor')).toThrow(new RegExp(`line ${expectedLine}`));
    expect(() => planUndo(root, 'cursor')).toThrow(/edited by hand/);
    // The file is untouched by a refused undo.
    expect(fs.readFileSync(file, 'utf-8')).toBe(text);
  });

  test('missing file is a no-op plan', () => {
    const undo = planUndo(root, 'codex');
    expect(undo.before).toBe('');
    expect(undo.after).toBeNull();
    expect(undo.removed).toEqual([]);
    expect(() => applyUndo(undo)).not.toThrow();
    expect(fs.existsSync(path.join(root, '.codex', 'hooks.json'))).toBe(false);
  });

  test('malformed JSON is refused', () => {
    const file = path.join(root, '.codex', 'hooks.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{not json');
    expect(() => planUndo(root, 'codex')).toThrow(/refusing to undo/);
  });

  test('runInitUndo with --yes removes only Permiscope entries', async () => {
    const file = path.join(root, '.cursor', 'hooks.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const original = {
      version: 1,
      hooks: {
        beforeShellExecution: [{ command: 'teammate-shell-guard.sh', failClosed: true }],
      },
    };
    const originalText = `${JSON.stringify(original, null, 2)}\n`;
    fs.writeFileSync(file, originalText);
    applyInit(planInit(root, 'cursor'));

    const lines: string[] = [];
    await runInitUndo(root, {
      hostFlag: 'cursor',
      yes: true,
      writeLine: (line) => lines.push(line),
    });
    expect(fs.readFileSync(file, 'utf-8')).toBe(originalText);
    expect(lines.join('\n')).toMatch(/kept/);
  });

  test('an OpenCode plugin entry round-trips', () => {
    const file = path.join(root, 'opencode.json');
    fs.writeFileSync(file, `${JSON.stringify({ theme: 'dark' }, null, 2)}\n`);
    applyInit(planInit(root, 'opencode'));
    applyUndo(planUndo(root, 'opencode'));
    expect(fs.readFileSync(file, 'utf-8')).toBe(`${JSON.stringify({ theme: 'dark' }, null, 2)}\n`);
  });
});
