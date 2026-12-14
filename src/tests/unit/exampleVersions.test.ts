import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '../../..');
const rootManifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as {
  version: string;
};
const version = rootManifest.version;

const published = JSON.parse(
  fs.readFileSync(path.join(root, 'examples/starter/package.json'), 'utf8'),
).devDependencies.permiscope as string;

const pinnedFiles = [
  'examples/README.md',
  'examples/claude-code/settings.json',
  'examples/codex/hooks.json',
  'examples/cursor/hooks.json',
  'docs/integrations.md',
  'docs/langchain-example.md',
  'docs/migration.md',
  'docs/validation/trial-brief.md',
  'docs/validation/trial-plan.md',
];

const pinPattern = /permiscope@(\d+\.\d+\.\d+)/g;

describe('current-release example pins', () => {
  test.each(pinnedFiles)('%s uses the published starter pin', (file) => {
    const text = fs.readFileSync(path.join(root, file), 'utf-8');
    const pins = Array.from(text.matchAll(pinPattern), (match) => match[1]);
    expect(pins.length).toBeGreaterThan(0);
    expect(new Set(pins)).toEqual(new Set([published]));
  });

  test('public starters match their published documentation and resolved locks', () => {
    const guide = fs.readFileSync(path.join(root, 'docs/approval-starter.md'), 'utf8');
    const pins = Array.from(guide.matchAll(pinPattern), (match) => match[1]);
    expect(pins.length).toBeGreaterThan(0);
    expect(new Set(pins).size).toBe(1);
    for (const file of [
      'examples/starter/package.json',
      'examples/approval-to-evidence/package.json',
    ]) {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, file), 'utf-8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      expect(manifest.devDependencies?.permiscope ?? manifest.dependencies?.permiscope).toBe(
        pins[0],
      );
      const lock = JSON.parse(
        fs.readFileSync(path.join(root, path.dirname(file), 'package-lock.json'), 'utf8'),
      );
      expect(lock.packages['node_modules/permiscope'].version).toBe(pins[0]);
    }
  });

  test('release manifests and lockfile agree with the root version', () => {
    const plugin = JSON.parse(
      fs.readFileSync(path.join(root, 'plugins/opencode/package.json'), 'utf-8'),
    ) as { version: string };
    expect(plugin.version).toBe(version);

    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf-8')) as {
      version: string;
      packages: Record<string, { version?: string }>;
    };
    expect(lock.version).toBe(version);
    expect(lock.packages['']?.version).toBe(version);

    const pyproject = fs.readFileSync(path.join(root, 'python/pyproject.toml'), 'utf-8');
    expect(pyproject).toContain(`version = "${version}"`);
  });

  test('integrations example pins the published version as a caret range', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, 'examples/integrations/package.json'), 'utf-8'),
    ) as { dependencies?: Record<string, string> };
    expect(manifest.dependencies?.permiscope).toBe(`^${published}`);
  });

  test('examples do not describe shipped features as unreleased', () => {
    const readme = fs.readFileSync(path.join(root, 'examples/README.md'), 'utf-8');
    expect(readme).not.toContain('v2.2.0 (unreleased)');
    expect(readme).not.toContain('pinned 2.1.0');
  });
});
