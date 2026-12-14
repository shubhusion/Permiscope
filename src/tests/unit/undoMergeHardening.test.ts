import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { applyInit, applyUndo, mergeConfig, planInit, planUndo } from '../../cli/setup';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-hardening-'));
}

describe('undo/merge hardening (#341)', () => {
  test('mergeConfig never overwrites existing scalars or mismatched types', () => {
    expect(mergeConfig({ version: 2 }, { version: 1 })).toEqual({ version: 2 });
    expect(mergeConfig({ hooks: 'teammate-string' }, { hooks: { a: 1 } })).toEqual({
      hooks: 'teammate-string',
    });
    expect(mergeConfig({ flag: false }, { flag: true })).toEqual({ flag: false });
    // New keys still land.
    expect(mergeConfig({}, { version: 1 })).toEqual({ version: 1 });
  });

  test('mergeConfig dedups key-reordered duplicates', () => {
    const merged = mergeConfig({ list: [{ b: 2, a: 1 }] }, { list: [{ a: 1, b: 2 }, { a: 3 }] });
    expect(merged).toEqual({ list: [{ b: 2, a: 1 }, { a: 3 }] });
  });

  test('undo does not strip scalar args from a teammate hook', () => {
    const root = tempRoot();
    try {
      const teammate = {
        hooks: {
          PreToolUse: [
            {
              matcher: 'Bash',
              hooks: [{ type: 'command', command: 'npx', args: ['-y', 'teammate-tool', 'hook'] }],
            },
          ],
        },
      };
      const file = path.join(root, '.claude', 'settings.json');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(teammate, null, 2)}\n`);

      applyInit(planInit(root, 'claude'));
      applyUndo(planUndo(root, 'claude'));

      const restored = JSON.parse(fs.readFileSync(file, 'utf-8')) as typeof teammate;
      expect(restored).toEqual(teammate);
      expect(restored.hooks.PreToolUse[0].hooks[0].args).toEqual(['-y', 'teammate-tool', 'hook']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('a pre-existing skeleton file survives undo', () => {
    const root = tempRoot();
    try {
      const file = path.join(root, '.cursor', 'hooks.json');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const original = `${JSON.stringify({ version: 1 }, null, 2)}\n`;
      fs.writeFileSync(file, original);

      applyInit(planInit(root, 'cursor'));
      const undo = planUndo(root, 'cursor');
      expect(undo.createdByInit).toBe(false);
      expect(undo.after).not.toBeNull();
      applyUndo(undo);
      expect(fs.readFileSync(file, 'utf-8')).toBe(original);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('init records provenance and undo clears it', () => {
    const root = tempRoot();
    try {
      applyInit(planInit(root, 'cursor'));
      const statePath = path.join(root, '.permiscope', 'init-state.json');
      expect(fs.existsSync(statePath)).toBe(true);
      const state = JSON.parse(fs.readFileSync(statePath, 'utf-8')) as {
        records: Record<string, { created: boolean }>;
      };
      const file = path.join(root, '.cursor', 'hooks.json');
      expect(state.records[file]?.created).toBe(true);

      applyUndo(planUndo(root, 'cursor'));
      expect(fs.existsSync(file)).toBe(false);
      expect(fs.existsSync(statePath)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('stale plans refuse to apply over intervening edits', () => {
    const root = tempRoot();
    try {
      const file = path.join(root, '.cursor', 'hooks.json');
      const plan = planInit(root, 'cursor');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, '{"teammate":true}');
      expect(() => applyInit(plan)).toThrow(/changed since the preview/);

      // Undo: plan, then edit, then apply must refuse.
      fs.rmSync(file);
      applyInit(planInit(root, 'cursor'));
      const undo = planUndo(root, 'cursor');
      const current = JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, unknown>;
      current.teammate = true;
      fs.writeFileSync(file, JSON.stringify(current));
      expect(() => applyUndo(undo)).toThrow(/changed since the preview/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
