import { checkStarterLocks } from './starters';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import {
  NpmArtifact,
  NpmManifest,
  PreflightInput,
  PythonArtifact,
  formatReport,
  hasFailures,
  parsePackedFiles,
  preflightRelease,
} from './checks';

const root = path.resolve(__dirname, '../..');

type Scope = 'all' | 'core' | 'plugin' | 'pypi';

interface CliOptions {
  scope: Scope;
  tag?: string;
  distDir?: string;
}

interface ProjectTable {
  name?: string;
  version?: string;
}

const USAGE = `Usage: npm run release:preflight -- [options]

Validate the tag, npm manifests, packed files and Python metadata before publishing.

Options:
  --scope <all|core|plugin|pypi>  Artifacts to validate (default: all)
  --tag <tag>                    Release tag, for example v2.2.2
  --dist-dir <directory>         Built Python distributions to validate
  --help                         Show this help
`;

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function npm(args: string[], cwd: string): string {
  const npmCli = process.env.npm_execpath;
  const command = npmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const fullArgs = npmCli ? [npmCli, ...args] : args;
  const result = execFileSync(command, fullArgs, { cwd, encoding: 'utf8' });
  return String(result);
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { scope: 'all' };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else if (argument === '--scope') {
      const value = argv[index + 1];
      if (!value) throw new Error('--scope requires a value');
      if (value !== 'all' && value !== 'core' && value !== 'plugin' && value !== 'pypi') {
        throw new Error(`unknown scope: ${value}`);
      }
      options.scope = value;
      index += 1;
    } else if (argument.startsWith('--scope=')) {
      const value = argument.slice('--scope='.length);
      if (value !== 'all' && value !== 'core' && value !== 'plugin' && value !== 'pypi') {
        throw new Error(`unknown scope: ${value}`);
      }
      options.scope = value;
    } else if (argument === '--tag') {
      options.tag = argv[index + 1];
      index += 1;
    } else if (argument.startsWith('--tag=')) {
      options.tag = argument.slice('--tag='.length);
    } else if (argument === '--dist-dir') {
      options.distDir = argv[index + 1];
      index += 1;
    } else if (argument.startsWith('--dist-dir=')) {
      options.distDir = argument.slice('--dist-dir='.length);
    } else {
      throw new Error(`unknown argument: ${argument}`);
    }
  }
  return options;
}

function defaultTag(): string | undefined {
  const refName = process.env.GITHUB_REF_NAME;
  if (refName?.startsWith('v')) return refName;
  const ref = process.env.GITHUB_REF;
  if (ref?.startsWith('refs/tags/')) return ref.slice('refs/tags/'.length);
  return undefined;
}

function readProjectTable(file: string): ProjectTable {
  const values: ProjectTable = {};
  let inProject = false;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^\[.+\]\s*$/.test(line)) {
      inProject = line.trim() === '[project]';
      continue;
    }
    if (!inProject) continue;
    const name = /^name\s*=\s*"([^"]+)"/.exec(line);
    if (name) values.name = name[1];
    const version = /^version\s*=\s*"([^"]+)"/.exec(line);
    if (version) values.version = version[1];
  }
  return values;
}

function packedFiles(directory: string): string[] {
  const output = npm(['pack', '--dry-run', '--json'], directory);
  return parsePackedFiles(JSON.parse(output));
}

function npmArtifact(
  label: string,
  directory: string,
  expectedName: string,
  expectedFiles: string[],
): NpmArtifact {
  return {
    label,
    expectedName,
    manifest: readJson<NpmManifest>(path.join(directory, 'package.json')),
    expectedFiles,
    packedFiles: packedFiles(directory),
  };
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const manifest = readJson<NpmManifest>(path.join(root, 'package.json'));
  if (!manifest.version) throw new Error('package.json is missing a version');

  const tag = options.tag ?? defaultTag();
  const npmArtifacts: NpmArtifact[] = [];
  if (options.scope === 'all' || options.scope === 'core') {
    checkStarterLocks();
    npmArtifacts.push(
      npmArtifact('core npm', root, 'permiscope', [
        'dist/index.js',
        'dist/index.mjs',
        'dist/cli/index.js',
      ]),
    );
  }
  if (options.scope === 'all' || options.scope === 'plugin') {
    npmArtifacts.push(
      npmArtifact('plugin npm', path.join(root, 'plugins/opencode'), 'permiscope-opencode-plugin', [
        'dist/index.js',
        'README.md',
      ]),
    );
  }

  let python: PythonArtifact | undefined;
  if (options.scope === 'all' || options.scope === 'pypi') {
    const project = readProjectTable(path.join(root, 'python/pyproject.toml'));
    const distDir = options.distDir ? path.resolve(options.distDir) : undefined;
    const distFiles = distDir
      ? fs
          .readdirSync(distDir)
          .filter((file) => file.endsWith('.tar.gz') || file.endsWith('.whl'))
          .sort()
      : undefined;
    python = {
      name: project.name ?? '',
      version: project.version ?? '',
      distFiles,
    };
  }

  const input: PreflightInput = {
    expectedVersion: manifest.version,
    tag,
    npm: npmArtifacts,
    python,
  };
  const entries = preflightRelease(input);
  console.log(formatReport(entries));
  if (hasFailures(entries)) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
