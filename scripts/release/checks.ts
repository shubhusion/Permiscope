export interface NpmManifest {
  name?: string;
  version?: string;
  repository?: string | { url?: string };
}

export interface NpmArtifact {
  label: string;
  expectedName: string;
  manifest: NpmManifest;
  expectedFiles?: string[];
  packedFiles?: string[];
}

export interface PythonArtifact {
  name: string;
  version: string;
  distFiles?: string[];
}

export interface PreflightInput {
  expectedVersion: string;
  tag?: string;
  npm: NpmArtifact[];
  python?: PythonArtifact;
}

export interface NpmObservation {
  label: string;
  expectedVersion: string;
  observedVersion?: string;
  provenance?: boolean;
  error?: string;
}

export interface PypiObservation {
  expectedVersion: string;
  observedVersion?: string;
  sdist?: boolean;
  wheel?: boolean;
  error?: string;
}

export interface GithubObservation {
  expectedTag: string;
  expectedCommit?: string;
  observedTag?: string;
  observedCommit?: string;
  draft?: boolean;
  error?: string;
}

export interface ReleaseObservation {
  core?: NpmObservation;
  plugin?: NpmObservation;
  pypi?: PypiObservation;
  github?: GithubObservation;
}

export interface ReportEntry {
  artifact: string;
  ok: boolean;
  message: string;
  recovery?: string;
}

const NPM_RECOVERY =
  'Publish the missing package from the tagged commit, then re-run release:verify. ' +
  'Do not move the tag; if the version is already claimed, release a new patch.';
const PYPI_RECOVERY =
  'Build and publish both the sdist and wheel from python/ for this version, then re-run ' +
  'release:verify. Do not move the tag; if PyPI already has the version, release a new patch.';
const GITHUB_RECOVERY =
  'Create or repair the GitHub release for the existing tag. Never delete or move the tag.';

function repositoryUrl(manifest: NpmManifest): string | undefined {
  const repository = manifest.repository;
  if (typeof repository === 'string') return repository;
  return repository?.url;
}

function isPermiscopeRepository(url: string | undefined): boolean {
  if (!url) return false;
  return /^(?:git\+)?https?:\/\/github\.com\/shubhusion\/Permiscope(?:\.git)?$/i.test(
    url.replace(/^git\+/, ''),
  );
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function parsePackedFiles(output: unknown): string[] {
  const packs = Array.isArray(output) ? output : [output];
  const files: string[] = [];
  for (const pack of packs) {
    if (!pack || typeof pack !== 'object') continue;
    const entries = (pack as { files?: unknown }).files;
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (typeof entry === 'string') {
        files.push(entry);
      } else if (entry && typeof entry === 'object') {
        const file = entry as { path?: unknown };
        if (typeof file.path === 'string') files.push(file.path);
      }
    }
  }
  return files;
}

function npmChecks(
  artifact: NpmArtifact,
  expectedVersion: string,
  checkPackedFiles: boolean,
): ReportEntry {
  const problems: string[] = [];
  if (artifact.manifest.name !== artifact.expectedName) {
    problems.push(
      `manifest name is ${artifact.manifest.name ?? 'missing'}, expected ${artifact.expectedName}`,
    );
  }
  if (artifact.manifest.version !== expectedVersion) {
    problems.push(
      `manifest version is ${artifact.manifest.version ?? 'missing'}, expected ${expectedVersion}`,
    );
  }
  const repository = repositoryUrl(artifact.manifest);
  if (!repository) {
    problems.push('repository URL is missing; npm provenance requires it');
  } else if (!isPermiscopeRepository(repository)) {
    problems.push(`repository URL ${repository} is not the Permiscope repository`);
  }
  if (checkPackedFiles) {
    const packed = new Set(artifact.packedFiles ?? []);
    for (const file of artifact.expectedFiles ?? []) {
      if (!packed.has(file)) problems.push(`packed artifact is missing ${file}`);
    }
  }
  return {
    artifact: artifact.label,
    ok: problems.length === 0,
    message:
      problems.length === 0
        ? `${artifact.expectedName}@${expectedVersion} is aligned`
        : problems.join('; '),
    recovery: problems.length === 0 ? undefined : NPM_RECOVERY,
  };
}

export function preflightRelease(input: PreflightInput): ReportEntry[] {
  const entries: ReportEntry[] = [];

  if (input.tag) {
    const normalized = input.tag.replace(/^v/, '');
    entries.push({
      artifact: 'release tag',
      ok: normalized === input.expectedVersion,
      message:
        normalized === input.expectedVersion
          ? `tag ${input.tag} matches ${input.expectedVersion}`
          : `tag ${input.tag} does not match manifest version ${input.expectedVersion}`,
      recovery: normalized === input.expectedVersion ? undefined : 'Retag from the correct commit.',
    });
  }

  for (const artifact of input.npm) {
    entries.push(npmChecks(artifact, input.expectedVersion, artifact.packedFiles !== undefined));
  }

  if (input.python) {
    const problems: string[] = [];
    if (input.python.name !== 'permiscope') {
      problems.push(`package name is ${input.python.name}, expected permiscope`);
    }
    if (input.python.version !== input.expectedVersion) {
      problems.push(`version is ${input.python.version}, expected ${input.expectedVersion}`);
    }
    if (input.python.distFiles) {
      const sdist = input.python.distFiles.some(
        (file) => file.endsWith('.tar.gz') && file.includes(input.expectedVersion),
      );
      const wheel = input.python.distFiles.some(
        (file) => file.endsWith('.whl') && file.includes(input.expectedVersion),
      );
      if (!sdist) problems.push('built distributions are missing the sdist');
      if (!wheel) problems.push('built distributions are missing the wheel');
    }
    entries.push({
      artifact: 'python sdk',
      ok: problems.length === 0,
      message:
        problems.length === 0
          ? `permiscope ${input.expectedVersion} is aligned`
          : problems.join('; '),
      recovery: problems.length === 0 ? undefined : PYPI_RECOVERY,
    });
  }

  return entries;
}

function npmObservation(observation: NpmObservation, label: string): ReportEntry {
  const problems: string[] = [];
  if (observation.error) problems.push(observation.error);
  if (observation.observedVersion !== observation.expectedVersion) {
    problems.push(
      `registry reports ${observation.observedVersion ?? 'nothing'}, expected ${observation.expectedVersion}`,
    );
  }
  if (!observation.provenance) problems.push('npm provenance attestation was not found');
  return {
    artifact: label,
    ok: problems.length === 0,
    message:
      problems.length === 0
        ? `${label.replace(' npm', '')}@${observation.expectedVersion} is published with provenance`
        : problems.join('; '),
    recovery: problems.length === 0 ? undefined : NPM_RECOVERY,
  };
}

function pypiObservation(observation: PypiObservation): ReportEntry {
  const problems: string[] = [];
  if (observation.error) problems.push(observation.error);
  if (observation.observedVersion !== observation.expectedVersion) {
    problems.push(
      `PyPI reports ${observation.observedVersion ?? 'nothing'}, expected ${observation.expectedVersion}`,
    );
  }
  if (!observation.sdist) problems.push('PyPI is missing the sdist');
  if (!observation.wheel) problems.push('PyPI is missing the wheel');
  return {
    artifact: 'pypi',
    ok: problems.length === 0,
    message:
      problems.length === 0
        ? `permiscope ${observation.expectedVersion} is published with sdist and wheel`
        : problems.join('; '),
    recovery: problems.length === 0 ? undefined : PYPI_RECOVERY,
  };
}

function githubObservation(observation: GithubObservation): ReportEntry {
  const problems: string[] = [];
  if (observation.error) problems.push(observation.error);
  if (observation.observedTag !== observation.expectedTag) {
    problems.push(
      `release tag is ${observation.observedTag ?? 'missing'}, expected ${observation.expectedTag}`,
    );
  }
  if (observation.draft) problems.push('GitHub release is still a draft');
  if (
    observation.expectedCommit &&
    observation.observedCommit &&
    observation.expectedCommit !== observation.observedCommit
  ) {
    problems.push(
      `release commit ${observation.observedCommit} does not match ${observation.expectedCommit}`,
    );
  }
  const commitNote =
    observation.expectedCommit && !observation.observedCommit
      ? ' (tag commit was not exposed by the API)'
      : '';
  return {
    artifact: 'github release',
    ok: problems.length === 0,
    message:
      problems.length === 0
        ? `${observation.expectedTag} is published${commitNote}`
        : problems.join('; '),
    recovery: problems.length === 0 ? undefined : GITHUB_RECOVERY,
  };
}

export function verifyRelease(observation: ReleaseObservation): ReportEntry[] {
  const entries: ReportEntry[] = [];
  if (observation.core) entries.push(npmObservation(observation.core, 'core npm'));
  if (observation.plugin) entries.push(npmObservation(observation.plugin, 'plugin npm'));
  if (observation.pypi) entries.push(pypiObservation(observation.pypi));
  if (observation.github) entries.push(githubObservation(observation.github));
  return entries;
}

export function hasFailures(entries: ReportEntry[]): boolean {
  return entries.some((entry) => !entry.ok);
}

export function formatReport(entries: ReportEntry[]): string {
  const lines = entries.map((entry) => {
    const status = entry.ok ? 'ok  ' : 'FAIL';
    const recovery = entry.recovery ? `\n     recovery: ${entry.recovery}` : '';
    return `${status} ${entry.artifact}: ${entry.message}${recovery}`;
  });
  const passed = entries.filter((entry) => entry.ok).length;
  lines.push('', `${passed}/${entries.length} checks passed.`);
  return lines.join('\n');
}

export { describeError };
