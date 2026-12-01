import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '..');
const version = (
  JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string }
).version;
const artifactDir = path.join(root, 'dist', 'trial');
// Keep the sandbox outside the system temp directory: the default policy trusts temp,
// so the eval corpus path-traversal cases would be allowed when run from inside it.
const sandbox = path.join(artifactDir, 'sandbox');

/**
 * npm is a .cmd shim on Windows, which execFileSync cannot launch directly. When the
 * script is started through `npm run trial:pack`, npm exposes its own CLI entry point;
 * use that with the current Node binary so the command works on every platform.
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

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`TRIAL PACK FAILED: ${message}`);
  console.log(`  ok - ${message}`);
}

try {
  console.log(`Building permiscope@${version} before packing...`);
  npm(['run', 'build'], root, true);
  npm(['run', 'build:esm'], root, true);

  fs.mkdirSync(artifactDir, { recursive: true });
  fs.rmSync(sandbox, { recursive: true, force: true });
  for (const file of fs.readdirSync(artifactDir)) {
    if (file.endsWith('.tgz')) fs.rmSync(path.join(artifactDir, file), { force: true });
  }

  const packed = JSON.parse(
    npm(['pack', '--json', '--pack-destination', artifactDir], root),
  ) as Array<{ filename: string }>;
  const tarball = path.join(artifactDir, packed[0].filename);
  check(packed[0].filename.includes(version), `tarball version is ${version}`);

  fs.mkdirSync(sandbox, { recursive: true });
  npm(['init', '-y'], sandbox, true);
  npm(['install', tarball, '--no-audit', '--no-fund'], sandbox, true);

  const installed = JSON.parse(
    fs.readFileSync(path.join(sandbox, 'node_modules', 'permiscope', 'package.json'), 'utf8'),
  ) as { version: string };
  check(installed.version === version, `installed package reports ${version}`);

  const cli = path.join(sandbox, 'node_modules', 'permiscope', 'dist', 'cli', 'index.js');
  const run = (args: string[]): string =>
    execFileSync(process.execPath, [cli, ...args], { cwd: sandbox, encoding: 'utf8' });

  const demo = run(['--demo']);
  check(demo.includes('Demo Complete'), 'demo runs from the installed tarball');

  fs.mkdirSync(path.join(sandbox, '.claude'), { recursive: true });
  const init = run(['init', '--host=claude', '--yes']);
  check(init.includes('Wrote '), 'init writes a host config in a clean project');

  const report = run(['doctor', '--host=claude', '--report']);
  check(report.includes(`- version: ${version}`), 'doctor report shows the trial version');

  const evalOutput = run(['eval']);
  const evalMatch = /(\d+)\/(\d+) passed/.exec(evalOutput);
  check(!!evalMatch, 'installed CLI runs the eval corpus');
  check(
    evalMatch !== null && evalMatch[1] === evalMatch[2],
    `installed CLI passes the eval corpus (${evalMatch?.[1]}/${evalMatch?.[2]})`,
  );

  console.log(`TRIAL PACK PASSED`);
  console.log(`Trial tarball: ${tarball}`);
} finally {
  fs.rmSync(sandbox, { recursive: true, force: true });
}
