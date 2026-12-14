import { execFileSync } from 'child_process';
import * as path from 'path';

const root = path.resolve(__dirname, '..');
// Budgets guard against accidental inclusions (web builds, stray artifacts);
// the byte budget was reviewed in #343 after report/doctor/undo features grew
// dist legitimately (~501 KB unpacked), and again after the audit-remediation
// stack landed (~538 KB). Revisit when contents change shape.
const MAX_UNPACKED_BYTES = 550_000;
const MAX_FILES = 500;
const FORBIDDEN_PREFIXES = ['dist/web/', 'dist/web-live/'];

interface PackFile {
  path: string;
  size?: number;
}

interface PackResult {
  filename?: string;
  entryCount?: number;
  unpackedSize?: number;
  files?: PackFile[];
}

/**
 * npm is a .cmd shim on Windows, which execFileSync cannot launch directly. Use
 * npm's own CLI entry point with the current Node binary when started through npm.
 */
function npm(args: string[]): string {
  const npmCli = process.env.npm_execpath;
  const command = npmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const fullArgs = npmCli ? [npmCli, ...args] : args;
  return String(execFileSync(command, fullArgs, { cwd: root, encoding: 'utf8' }));
}

function fail(message: string): never {
  console.error(`PACKAGE SIZE CHECK FAILED: ${message}`);
  process.exit(1);
}

const output = JSON.parse(npm(['pack', '--dry-run', '--json'])) as PackResult[];
const pack = output[0];
if (!pack) fail('npm pack returned no package');

const files = pack.files ?? [];
const largest = [...files].sort((a, b) => (b.size ?? 0) - (a.size ?? 0)).slice(0, 5);
console.log(
  'Largest packed files (bytes)',
  largest.map((file) => [file.path, file.size]),
);
if (pack.unpackedSize !== undefined)
  console.log('Unpacked budget remaining (bytes)', MAX_UNPACKED_BYTES - pack.unpackedSize);
const forbidden = files.filter((file) =>
  FORBIDDEN_PREFIXES.some((prefix) => file.path.startsWith(prefix)),
);
if (forbidden.length > 0) {
  fail(
    `the tarball includes built site files (${forbidden
      .slice(0, 5)
      .map((file) => file.path)
      .join(', ')}); check the files list in package.json`,
  );
}

const unpackedSize = pack.unpackedSize ?? 0;
const entryCount = pack.entryCount ?? files.length;
if (unpackedSize > MAX_UNPACKED_BYTES) {
  fail(`unpacked size is ${unpackedSize} bytes, above the ${MAX_UNPACKED_BYTES}-byte budget`);
}
if (entryCount > MAX_FILES) {
  fail(`the tarball contains ${entryCount} files, above the ${MAX_FILES}-file budget`);
}

console.log(
  `Package size ok: ${entryCount} files, ${unpackedSize} bytes unpacked (budget ${MAX_UNPACKED_BYTES}).`,
);
