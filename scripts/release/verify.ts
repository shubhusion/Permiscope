import * as fs from 'fs';
import * as path from 'path';
import {
  GithubObservation,
  NpmObservation,
  PypiObservation,
  ReleaseObservation,
  describeError,
  formatReport,
  hasFailures,
  verifyRelease,
} from './checks';

type Scope = 'all' | 'core' | 'plugin' | 'pypi' | 'github';

interface CliOptions {
  scope: Scope;
  version: string;
  tag: string;
  commit?: string;
  attempts: number;
  delaySeconds: number;
}

interface NpmVersionMetadata {
  version?: string;
  dist?: {
    attestations?: {
      provenance?: unknown;
    };
  };
}

interface PypiMetadata {
  info?: {
    version?: string;
  };
  urls?: Array<{
    filename?: string;
  }>;
}

interface GithubRelease {
  tag_name?: string;
  draft?: boolean;
}

interface GithubCommit {
  sha?: string;
}

const USAGE = `Usage: npm run release:verify -- [options]

Verify published npm, PyPI and GitHub release artifacts after publishing.

Options:
  --scope <all|core|plugin|pypi|github>  Artifacts to verify (default: all)
  --version <version>                    Expected version without a leading v
  --tag <tag>                            Expected GitHub tag (default: v<version>)
  --commit <sha>                         Expected release commit
  --attempts <count>                     Total attempts (default: 1)
  --delay <seconds>                      Delay between attempts (default: 10)
  --help                                 Show this help
`;

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function parseCount(value: string | undefined, option: string, allowZero = false): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < (allowZero ? 0 : 1)) {
    throw new Error(`${option} must be a ${allowZero ? 'non-negative' : 'positive'} integer`);
  }
  return parsed;
}

function parseArgs(argv: string[]): CliOptions {
  const manifest = readJson<{ version?: string }>(path.resolve(__dirname, '../../package.json'));
  if (!manifest.version) throw new Error('package.json is missing a version');

  const options: CliOptions = {
    scope: 'all',
    version: manifest.version,
    tag: `v${manifest.version}`,
    commit: process.env.GITHUB_SHA,
    attempts: 1,
    delaySeconds: 10,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else if (argument === '--scope') {
      const value = argv[index + 1];
      if (
        value !== 'all' &&
        value !== 'core' &&
        value !== 'plugin' &&
        value !== 'pypi' &&
        value !== 'github'
      ) {
        throw new Error(`unknown scope: ${value ?? ''}`);
      }
      options.scope = value;
      index += 1;
    } else if (argument.startsWith('--scope=')) {
      const value = argument.slice('--scope='.length);
      if (
        value !== 'all' &&
        value !== 'core' &&
        value !== 'plugin' &&
        value !== 'pypi' &&
        value !== 'github'
      ) {
        throw new Error(`unknown scope: ${value}`);
      }
      options.scope = value;
    } else if (argument === '--version') {
      options.version = argv[index + 1] ?? options.version;
      index += 1;
    } else if (argument.startsWith('--version=')) {
      options.version = argument.slice('--version='.length);
    } else if (argument === '--tag') {
      options.tag = argv[index + 1] ?? options.tag;
      index += 1;
    } else if (argument.startsWith('--tag=')) {
      options.tag = argument.slice('--tag='.length);
    } else if (argument === '--commit') {
      options.commit = argv[index + 1] ?? options.commit;
      index += 1;
    } else if (argument.startsWith('--commit=')) {
      options.commit = argument.slice('--commit='.length);
    } else if (argument === '--attempts') {
      options.attempts = parseCount(argv[index + 1], '--attempts');
      index += 1;
    } else if (argument.startsWith('--attempts=')) {
      options.attempts = parseCount(argument.slice('--attempts='.length), '--attempts');
    } else if (argument === '--delay') {
      options.delaySeconds = parseCount(argv[index + 1], '--delay', true);
      index += 1;
    } else if (argument.startsWith('--delay=')) {
      options.delaySeconds = parseCount(argument.slice('--delay='.length), '--delay', true);
    } else {
      throw new Error(`unknown argument: ${argument}`);
    }
  }
  return options;
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T | undefined> {
  const response = await fetch(url, { headers });
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

async function observeNpm(label: string, name: string, version: string): Promise<NpmObservation> {
  try {
    const metadata = await fetchJson<NpmVersionMetadata>(
      `https://registry.npmjs.org/${encodeURIComponent(name)}/${encodeURIComponent(version)}`,
      {},
    );
    return {
      label,
      expectedVersion: version,
      observedVersion: metadata?.version,
      provenance: Boolean(metadata?.dist?.attestations?.provenance),
    };
  } catch (error) {
    return { label, expectedVersion: version, error: describeError(error) };
  }
}

async function observePypi(version: string): Promise<PypiObservation> {
  try {
    const metadata = await fetchJson<PypiMetadata>(
      `https://pypi.org/pypi/permiscope/${encodeURIComponent(version)}/json`,
      {},
    );
    const files = (metadata?.urls ?? []).map((entry) => entry.filename ?? '');
    return {
      expectedVersion: version,
      observedVersion: metadata?.info?.version,
      sdist: files.some((file) => file.endsWith('.tar.gz')),
      wheel: files.some((file) => file.endsWith('.whl')),
    };
  } catch (error) {
    return { expectedVersion: version, error: describeError(error) };
  }
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'permiscope-release-verify',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function observeGithub(tag: string, commit: string | undefined): Promise<GithubObservation> {
  try {
    const headers = githubHeaders();
    const release = await fetchJson<GithubRelease>(
      `https://api.github.com/repos/shubhusion/Permiscope/releases/tags/${encodeURIComponent(tag)}`,
      headers,
    );
    let observedCommit: string | undefined;
    if (release) {
      const tagCommit = await fetchJson<GithubCommit>(
        `https://api.github.com/repos/shubhusion/Permiscope/commits/${encodeURIComponent(tag)}`,
        headers,
      );
      observedCommit = tagCommit?.sha;
    }
    return {
      expectedTag: tag,
      expectedCommit: commit,
      observedTag: release?.tag_name,
      observedCommit,
      draft: release?.draft ?? false,
    };
  } catch (error) {
    return { expectedTag: tag, expectedCommit: commit, error: describeError(error) };
  }
}

async function observe(options: CliOptions): Promise<ReleaseObservation> {
  const observation: ReleaseObservation = {};
  if (options.scope === 'all' || options.scope === 'core') {
    observation.core = await observeNpm('core npm', 'permiscope', options.version);
  }
  if (options.scope === 'all' || options.scope === 'plugin') {
    observation.plugin = await observeNpm(
      'plugin npm',
      'permiscope-opencode-plugin',
      options.version,
    );
  }
  if (options.scope === 'all' || options.scope === 'pypi') {
    observation.pypi = await observePypi(options.version);
  }
  if (options.scope === 'all' || options.scope === 'github') {
    observation.github = await observeGithub(options.tag, options.commit);
  }
  return observation;
}

function wait(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    const entries = verifyRelease(await observe(options));
    if (!hasFailures(entries) || attempt === options.attempts) {
      console.log(formatReport(entries));
      if (hasFailures(entries)) process.exitCode = 1;
      return;
    }
    console.log(
      `Attempt ${attempt}/${options.attempts} failed; retrying in ${options.delaySeconds}s...`,
    );
    await wait(options.delaySeconds);
  }
}

void main().catch((error: unknown) => {
  console.error(describeError(error));
  process.exitCode = 1;
});
