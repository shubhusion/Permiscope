import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  applyUndo,
  detectPackageManager,
  hasLocalPermiscope,
  HOST_CONFIGS,
  localInstallCommand,
  planInit,
  planUndo,
  runDoctor,
  runInit,
} from '../../cli/setup';
import { AGENT_PROMPTS } from '../../../web/src/snippets';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-pinned-'));
}

function stubLocal(root: string): void {
  fs.mkdirSync(path.join(root, 'node_modules', 'permiscope'), { recursive: true });
  fs.writeFileSync(path.join(root, 'node_modules', 'permiscope', 'package.json'), '{}');
}

function deepStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(deepStrings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(deepStrings);
  return [];
}

describe('ADR-0041 pinned hooks (#340)', () => {
  test('generated templates never use @latest and always --no-install', () => {
    for (const host of Object.keys(HOST_CONFIGS) as Array<keyof typeof HOST_CONFIGS>) {
      const root = tempRoot();
      try {
        const plan = planInit(root, host);
        const parsed = JSON.parse(plan.after) as unknown;
        const strings = deepStrings(parsed).join('\n');
        expect(strings).not.toContain('permiscope@latest');
        if (host !== 'opencode') expect(strings).toContain('--no-install');
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
  });

  test('landing prompt snippets carry the same pinned configs', () => {
    for (const host of ['claude', 'cursor', 'codex'] as const) {
      const prompt = AGENT_PROMPTS[host];
      const json = prompt.slice(prompt.indexOf('{'), prompt.lastIndexOf('}') + 1);
      const parsed = JSON.parse(json) as unknown;
      const strings = deepStrings(parsed).join('\n');
      expect(strings).not.toContain('@latest');
      expect(strings).toContain('--no-install');
    }
  });

  test('package manager detection and pinned install commands', () => {
    const root = tempRoot();
    try {
      expect(detectPackageManager(root)).toBe('npm');
      expect(localInstallCommand(root)).toBe('npm install --save-dev --save-exact permiscope');
      fs.writeFileSync(path.join(root, 'pnpm-lock.yaml'), '');
      expect(detectPackageManager(root)).toBe('pnpm');
      expect(localInstallCommand(root, 'opencode')).toBe(
        'pnpm add --save-dev --save-exact permiscope permiscope-opencode-plugin',
      );
      expect(hasLocalPermiscope(root)).toBe(false);
      stubLocal(root);
      expect(hasLocalPermiscope(root)).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('runInit fails closed without a local install, succeeds with one', async () => {
    const root = tempRoot();
    try {
      const writeLine = jest.fn();
      await expect(runInit(root, { yes: true, hostFlag: 'claude', writeLine })).rejects.toThrow(
        /not installed locally[\s\S]*npm install --save-dev --save-exact permiscope/,
      );
      expect(fs.existsSync(path.join(root, '.claude', 'settings.json'))).toBe(false);

      stubLocal(root);
      await runInit(root, { yes: true, hostFlag: 'claude', writeLine });
      expect(fs.existsSync(path.join(root, '.claude', 'settings.json'))).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('doctor fails a host config that still uses @latest', () => {
    const root = tempRoot();
    try {
      stubLocal(root);
      fs.mkdirSync(path.join(root, '.cursor'), { recursive: true });
      fs.writeFileSync(
        path.join(root, '.cursor', 'hooks.json'),
        JSON.stringify({
          version: 1,
          hooks: {
            beforeShellExecution: [
              { command: 'npx -y permiscope@latest hook cursor', failClosed: true },
            ],
          },
        }),
      );
      const check = runDoctor(root, 'cursor').find((c) => c.name === 'host config');
      expect(check?.status).toBe('fail');
      expect(check?.detail).toMatch(/@latest/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('doctor fails when the local package is missing for an installed entry', () => {
    const root = tempRoot();
    try {
      fs.writeFileSync(path.join(root, 'yarn.lock'), '');
      fs.mkdirSync(path.join(root, '.cursor'), { recursive: true });
      fs.writeFileSync(
        path.join(root, '.cursor', 'hooks.json'),
        JSON.stringify({
          version: 1,
          hooks: {
            beforeShellExecution: [
              { command: 'npx --no-install permiscope hook cursor', failClosed: true },
            ],
          },
        }),
      );
      const check = runDoctor(root, 'cursor').find((c) => c.name === 'host config');
      expect(check?.status).toBe('fail');
      expect(check?.detail).toMatch(/yarn add --dev --exact permiscope/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('undo removes a version-pinned example install', () => {
    const root = tempRoot();
    try {
      const example = fs.readFileSync(
        path.resolve(__dirname, '../../../examples/cursor/hooks.json'),
        'utf-8',
      );
      fs.mkdirSync(path.join(root, '.cursor'), { recursive: true });
      fs.writeFileSync(path.join(root, '.cursor', 'hooks.json'), example);
      const undo = planUndo(root, 'cursor');
      expect(undo.removed.length).toBe(4);
      applyUndo(undo);
      // No init provenance for a hand-copied example file: the skeleton is
      // kept conservatively (ADR-0049); provenance-based deletion is covered
      // in undoMergeHardening.test.ts.
      const remaining = JSON.parse(
        fs.readFileSync(path.join(root, '.cursor', 'hooks.json'), 'utf-8'),
      ) as unknown;
      expect(remaining).toEqual({ version: 1 });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
