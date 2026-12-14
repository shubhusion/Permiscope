import { checkStarterLocks } from '../../../scripts/release/starters';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
test('starter preflight rejects a stale resolved package even with a correct root pin', () => {
  checkStarterLocks();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-lock-'));
  try {
    const example = path.join(dir, 'examples', 'starter');
    fs.mkdirSync(example, { recursive: true });
    fs.writeFileSync(
      path.join(example, 'package.json'),
      JSON.stringify({ devDependencies: { permiscope: '1.0.0' } }),
    );
    fs.writeFileSync(
      path.join(example, 'package-lock.json'),
      JSON.stringify({
        packages: {
          '': { devDependencies: { permiscope: '1.0.0' } },
          'node_modules/permiscope': { version: '0.9.0' },
        },
      }),
    );
    expect(() => checkStarterLocks(dir)).toThrow(/package-lock.json.*permiscope@1\.0\.0/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
