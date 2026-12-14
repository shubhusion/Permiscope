import { execFileSync, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const root = path.resolve(__dirname, '..');
const expectedVersion = (
  JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string }
).version;

/**
 * npm is a .cmd shim on Windows, which execFileSync cannot launch directly. When the
 * script is started through npm, use npm's own CLI entry point with the current Node
 * binary so the command works on every platform.
 */
function npm(args: string[], cwd: string, quiet = false): string {
  const npmCli = process.env.npm_execpath;
  const command = npmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const fullArgs = npmCli ? [npmCli, ...args] : args;
  const result = execFileSync(command, fullArgs, {
    cwd,
    encoding: 'utf8',
    stdio: quiet ? 'ignore' : 'pipe',
  });
  return result ?? '';
}

function runNode(args: string[], cwd: string, quiet = false): string {
  const result = execFileSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    stdio: quiet ? 'ignore' : 'pipe',
  });
  return result ?? '';
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`PACKAGE SMOKE FAILED: ${message}`);
  console.log(`  ok - ${message}`);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-package-'));
let tarball = '';
try {
  console.log(`Packing permiscope@${expectedVersion}...`);
  const packed = JSON.parse(npm(['pack', '--json'], root)) as Array<{ filename: string }>;
  tarball = path.join(root, packed[0].filename);
  check(packed[0].filename.includes(expectedVersion), `tarball version is ${expectedVersion}`);

  console.log('Installing the tarball in a clean directory...');
  npm(['init', '-y'], temp, true);
  npm(['install', tarball, '--no-audit', '--no-fund'], temp, true);

  const installed = JSON.parse(
    fs.readFileSync(path.join(temp, 'node_modules', 'permiscope', 'package.json'), 'utf8'),
  ) as { version: string };
  check(installed.version === expectedVersion, `installed package reports ${expectedVersion}`);

  check(
    fs.existsSync(path.join(temp, 'node_modules', 'permiscope', 'eval', 'cases.json')),
    'eval corpus ships with the package',
  );

  runNode(['-e', "require('permiscope')"], temp, true);
  check(true, 'CommonJS entry point loads from the installed package');

  runNode(
    ['--input-type=module', '-e', "import('permiscope').then(function(){console.log('esm ok')})"],
    temp,
    true,
  );
  check(true, 'ESM entry point loads from the installed package');

  const cli = path.join(temp, 'node_modules', 'permiscope', 'dist', 'cli', 'index.js');
  const demo = runNode([cli, '--demo'], temp);
  check(demo.includes('Demo Complete'), 'README npx demo runs from the installed package');

  const quickStart = `
const { createAgent } = require('permiscope');
createAgent()
  .act('run_command', { command: 'echo smoke' })
  .then(function(out) {
    if (!String(out).includes('smoke')) throw new Error('unexpected output: ' + out);
    console.log('quick-start ok');
  })
  .catch(function(error) {
    console.error(error);
    process.exit(1);
  });
`;
  fs.writeFileSync(path.join(temp, 'quick-start.js'), quickStart);
  const output = runNode(['quick-start.js'], temp);
  check(output.includes('quick-start ok'), 'README quick-start governs a real action');
  const env = {
    ...process.env,
    PERMISCOPE_AUDIT_SECRET: 'temporary-package-test',
    PERMISCOPE_HOOK_LOG_DIR: path.join(temp, 'empty logs'),
  };
  function invoke(args: string[], expected = 0) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: temp,
      env,
      encoding: 'utf8',
    });
    check(
      result.status === expected,
      'CLI ' +
        args.join(' ') +
        ' exits ' +
        expected +
        ' ' +
        (result.status !== expected ? result.stderr : ''),
    );
    if (expected === 0) check(!result.stderr, 'clean stderr');
    else check(Boolean(result.stderr) && !result.stdout, 'failure diagnostics on stderr only');
    return result.stdout;
  }
  const host = ['--host=claude', '--yes'];
  invoke(['init', ...host]);
  const config = path.join(temp, '.claude', 'settings.json');
  check(fs.existsSync(config), 'created Claude configuration');
  const doctor = JSON.parse(invoke(['doctor', '--host=claude', '--json']));
  check(doctor.hooks.total === 0 && Array.isArray(doctor.checks), 'doctor JSON');
  check(JSON.parse(invoke(['report', '--json'])).total === 0, 'report JSON');
  const html = path.join(temp, 'export folder', 'activity report.html');
  invoke(['report', '--out', html]);
  check(fs.readFileSync(html, 'utf8').includes('</html>'), 'complete HTML report');
  invoke(['report', '--out', path.join(html, 'invalid.html')], 2);
  invoke(['init', '--undo', ...host]);
  check(!fs.existsSync(config), 'removed generated configuration');

  console.log('PACKAGE SMOKE PASSED');
} finally {
  if (tarball) fs.rmSync(tarball, { force: true });
  fs.rmSync(temp, { recursive: true, force: true });
}
