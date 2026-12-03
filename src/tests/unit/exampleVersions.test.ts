import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '../../..');
const rootManifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as {
  version: string;
};
const version = rootManifest.version;

const pinnedFiles = [
  'examples/README.md',
  'examples/claude-code/settings.json',
  'examples/codex/hooks.json',
  'examples/cursor/hooks.json',
  'docs/approval-starter.md',
  'docs/integrations.md',
  'docs/langchain-example.md',
  'docs/migration.md',
  'docs/validation/trial-brief.md',
  'docs/validation/trial-plan.md',
];

const pinPattern = /permiscope@(\d+\.\d+\.\d+)/g;

describe('current-release example pins', () => {
  test.each(pinnedFiles)('%s uses the root package version', (file) => {
    const text = fs.readFileSync(path.join(root, file), 'utf-8');
    const pins = Array.from(text.matchAll(pinPattern), (match) => match[1]);
    expect(pins.length).toBeGreaterThan(0);
    expect(new Set(pins)).toEqual(new Set([version]));
  });

  test('example package manifests use the root package version', () => {
    for (const file of [
      'examples/starter/package.json',
      'examples/approval-to-evidence/package.json',
    ]) {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, file), 'utf-8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      expect(manifest.devDependencies?.permiscope ?? manifest.dependencies?.permiscope).toBe(
        version,
      );
    }
  });

  test('examples do not describe shipped features as unreleased', () => {
    const readme = fs.readFileSync(path.join(root, 'examples/README.md'), 'utf-8');
    expect(readme).not.toContain('v2.2.0 (unreleased)');
    expect(readme).not.toContain('pinned 2.1.0');
  });
});
