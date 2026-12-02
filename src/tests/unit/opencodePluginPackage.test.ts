import * as fs from 'fs';
import * as path from 'path';

const pluginDir = path.resolve(__dirname, '../../../plugins/opencode');

describe('OpenCode plugin packaging', () => {
  test('package is publishable and exports a built entry point', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf-8')) as {
      private?: boolean;
      exports?: Record<string, string>;
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      engines?: Record<string, string>;
      repository?: { type: string; url: string; directory: string };
    };
    expect(manifest.private).toBe(false);
    expect(manifest.exports?.['.']).toBe('./dist/index.js');
    expect(manifest.peerDependencies?.permiscope).toBeDefined();
    expect(manifest.engines?.node).toBe('>=24');
    expect(manifest.repository).toEqual({
      type: 'git',
      url: 'git+https://github.com/shubhusion/Permiscope.git',
      directory: 'plugins/opencode',
    });
  });

  test('plugin sources do not import repository internals', () => {
    for (const file of ['index.ts', 'permission.ts', 'approval.ts']) {
      const source = fs.readFileSync(path.join(pluginDir, 'src', file), 'utf-8');
      expect(source).not.toContain('../../../src/');
      expect(source).not.toContain('../../src/');
    }
  });

  test('public API exports the functions the plugin needs', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../../index.ts'), 'utf-8');
    for (const name of [
      'createHookDecisionRecorder',
      'evaluateHookAction',
      'finalizeHookDecision',
      'unmappedDenyVerdict',
      'resolvePolicy',
    ]) {
      expect(source).toContain(name);
    }
  });
});
