import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '../../..');

function read(file: string): string {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

describe('verification workflow parity', () => {
  test.each(['.github/workflows/ci.yml', '.github/workflows/release.yml'])(
    '%s runs the shared verify script',
    (file) => {
      expect(read(file)).toMatch(/^\s*-\s*run: npm run verify$/m);
    },
  );

  test('verify runs the shared static and test gates', () => {
    const manifest = JSON.parse(read('package.json')) as {
      scripts: Record<string, string>;
    };
    for (const gate of [
      'build',
      'build:esm',
      'build:opencode',
      'typecheck:web',
      'typecheck:plugins',
      'typecheck:tests',
      'lint',
      'format:check',
      'test',
      'eval',
      'redteam',
      'build:web',
      'docs:site',
      'check:package',
    ]) {
      expect(manifest.scripts.verify).toContain(`npm run ${gate}`);
    }
  });

  test('publishers run the release preflight before publishing', () => {
    expect(read('.github/workflows/release.yml')).toContain(
      'npm run release:preflight -- --scope all',
    );
    expect(read('.github/workflows/opencode-plugin-release.yml')).toContain(
      'npm run release:preflight -- --scope plugin',
    );
    expect(read('.github/workflows/pypi.yml')).toContain('Verify built distributions');
  });

  test('the release workflow verifies published artifacts', () => {
    const release = read('.github/workflows/release.yml');
    expect(release).toContain('npm run release:verify -- --scope all');
    expect(release).toContain('--attempts 18 --delay 10');
    expect(read('.github/workflows/opencode-plugin-release.yml')).toContain(
      'npm run release:verify -- --scope plugin',
    );
  });
});
