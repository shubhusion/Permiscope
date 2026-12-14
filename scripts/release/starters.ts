import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '../..');
const starters = ['starter', 'approval-to-evidence'];
function json(file: string) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
export function checkStarterLocks(base = root) {
  for (const name of starters) {
    const dir = path.join(base, 'examples', name);
    const file = path.join(dir, 'package-lock.json');
    const manifest = json(path.join(dir, 'package.json'));
    const field = manifest.dependencies?.permiscope ? 'dependencies' : 'devDependencies';
    const pin = manifest[field]?.permiscope;
    const packages = json(file).packages;
    if (
      !pin ||
      packages?.['']?.[field]?.permiscope !== pin ||
      packages?.['node_modules/permiscope']?.version !== pin
    ) {
      throw new Error(file + ' must match the starter pin permiscope@' + pin);
    }
  }
}
function smoke(published: boolean) {
  checkStarterLocks();
  const version = json(path.join(root, 'package.json')).version;
  const tmp = fs.mkdtempSync(path.join(root, '.starter-check-'));
  const npm = (cwd: string, ...args: string[]) =>
    execFileSync(process.execPath, [process.env.npm_execpath!, ...args], { cwd, stdio: 'inherit' });
  try {
    if (!published) npm(root, 'pack', '--silent', '--pack-destination', tmp);
    for (const name of starters) {
      const dir = path.join(tmp, name);
      fs.cpSync(path.join(root, 'examples', name), dir, {
        recursive: true,
        filter: (file) => path.basename(file) !== 'node_modules',
      });
      if (published) {
        npm(dir, 'ci', '--ignore-scripts', '--no-audit');
        npm(dir, 'run', 'smoke');
      }
      const spec = published
        ? 'permiscope@latest'
        : path.join(tmp, 'permiscope-' + version + '.tgz');
      npm(
        dir,
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--package-lock=false',
        '--no-save',
        spec,
      );
      const pkg = path.join(dir, 'node_modules', 'permiscope');
      if (json(path.join(pkg, 'package.json')).version !== version)
        throw new Error('Expected ' + spec + ' to install ' + version);
      npm(dir, 'run', 'smoke');
      if (name === 'starter') {
        npm(dir, 'run', 'demo');
        const data = execFileSync(
          process.execPath,
          [path.join(pkg, 'dist/cli/index.js'), 'report', '--json'],
          { cwd: dir, encoding: 'utf8' },
        );
        if (!JSON.parse(data).chainValid) throw new Error('Fresh report failed');
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
if (require.main === module) smoke(process.argv.includes('--published'));
