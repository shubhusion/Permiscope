import { randomBytes } from 'crypto';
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
  const env = { ...process.env, PERMISCOPE_AUDIT_SECRET: randomBytes(32).toString('hex') };
  const npm = (cwd: string, ...args: string[]) =>
    execFileSync(process.execPath, [process.env.npm_execpath!, ...args], {
      cwd,
      stdio: 'inherit',
      env,
    });
  try {
    if (!published) npm(root, 'pack', '--silent', '--pack-destination', tmp);
    for (const name of starters) {
      for (const locked of [true, false]) {
        // Use independent installs so the public starter cannot mask missing candidate files.
        const dir = path.join(tmp, name + (locked ? '-locked' : '-candidate'));
        fs.cpSync(path.join(root, 'examples', name), dir, {
          recursive: true,
          filter: (file) => path.basename(file) !== 'node_modules',
        });
        const manifest = json(path.join(dir, 'package.json'));
        const pin = manifest.dependencies?.permiscope ?? manifest.devDependencies.permiscope;
        const expected = locked ? pin : version;
        console.log(
          'Testing',
          name,
          locked ? 'locked' : published ? 'registry' : 'candidate',
          expected,
        );
        if (locked) {
          npm(dir, 'ci', '--ignore-scripts', '--no-audit');
        } else {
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
        }
        const pkg = path.join(dir, 'node_modules', 'permiscope');
        if (json(path.join(pkg, 'package.json')).version !== expected)
          throw new Error('Expected ' + name + ' to install ' + expected);
        if (name === 'starter') npm(dir, 'run', 'demo');
        npm(dir, 'run', 'smoke');
        if (name !== 'starter') continue;
        const policyDir = path.join(dir, '.permiscope');
        fs.mkdirSync(policyDir, { recursive: true });
        fs.copyFileSync(path.join(dir, 'policy.json'), path.join(policyDir, 'policy.json'));
        npm(dir, 'run', 'policy:validate');
        npm(dir, 'run', 'doctor');
        // Published 2.2.2 predates JSON diagnostics and the report command.
        if (locked) continue;
        const cli = path.join(pkg, 'dist/cli/index.js');
        const run = (...args: string[]) =>
          JSON.parse(
            execFileSync(process.execPath, [cli, ...args], { cwd: dir, env, encoding: 'utf8' }),
          );
        const doctor = run('doctor', '--host=claude', '--json');
        if (
          !doctor.checks.some(
            (check: { name: string; detail: string }) =>
              check.name === 'package' && check.detail === 'Permiscope ' + version,
          )
        ) {
          throw new Error('Doctor did not identify the installed CLI version');
        }
        if (!run('report', '--json').chainValid) throw new Error('Fresh report failed');
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
if (require.main === module) smoke(process.argv.includes('--published'));
