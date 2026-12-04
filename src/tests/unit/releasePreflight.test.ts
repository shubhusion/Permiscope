import { describe, expect, test } from '@jest/globals';
import {
  preflightRelease,
  verifyRelease,
  formatReport,
  hasFailures,
  parsePackedFiles,
  NpmArtifact,
  PythonArtifact,
  PreflightInput,
  ReleaseObservation,
  NpmObservation,
  PypiObservation,
  GithubObservation,
} from '../../../scripts/release/checks';

const CORE_NPM_ARTIFACT: NpmArtifact = {
  label: 'core npm',
  expectedName: 'permiscope',
  manifest: {
    name: 'permiscope',
    version: '2.2.2',
    repository: { url: 'https://github.com/shubhusion/Permiscope.git' },
  },
  packedFiles: ['dist/index.js', 'dist/index.mjs', 'dist/cli/index.js'],
  expectedFiles: ['dist/index.js', 'dist/index.mjs', 'dist/cli/index.js'],
};

const PLUGIN_NPM_ARTIFACT: NpmArtifact = {
  label: 'plugin npm',
  expectedName: 'permiscope-opencode-plugin',
  manifest: {
    name: 'permiscope-opencode-plugin',
    version: '2.2.2',
    repository: { url: 'git+https://github.com/shubhusion/Permiscope.git' },
  },
  packedFiles: ['dist/index.js', 'README.md'],
  expectedFiles: ['dist/index.js', 'README.md'],
};

const PYTHON_ARTIFACT: PythonArtifact = {
  name: 'permiscope',
  version: '2.2.2',
  distFiles: ['permiscope-2.2.2.tar.gz', 'permiscope-2.2.2-py3-none-any.whl'],
};

const CORE_OBSERVATION: NpmObservation = {
  label: 'core npm',
  expectedVersion: '2.2.2',
  observedVersion: '2.2.2',
  provenance: true,
};

const PLUGIN_OBSERVATION: NpmObservation = {
  label: 'plugin npm',
  expectedVersion: '2.2.2',
  observedVersion: '2.2.2',
  provenance: true,
};

const PYPI_OBSERVATION: PypiObservation = {
  expectedVersion: '2.2.2',
  observedVersion: '2.2.2',
  sdist: true,
  wheel: true,
};

const GITHUB_OBSERVATION: GithubObservation = {
  expectedTag: 'v2.2.2',
  expectedCommit: 'ec175bc',
  observedTag: 'v2.2.2',
  observedCommit: 'ec175bc',
};

describe('release preflight', () => {
  test('preflightRelease tag mismatch reports failure', () => {
    const input: PreflightInput = {
      expectedVersion: '2.2.2',
      tag: 'v2.2.1',
      npm: [CORE_NPM_ARTIFACT, PLUGIN_NPM_ARTIFACT],
      python: PYTHON_ARTIFACT,
    };
    const entries = preflightRelease(input);
    expect(hasFailures(entries)).toBe(true);
    expect(entries[0].message).toContain('tag v2.2.1 does not match');
  });

  test('preflightRelease aligned versions report ok', () => {
    const input: PreflightInput = {
      expectedVersion: '2.2.2',
      tag: 'v2.2.2',
      npm: [CORE_NPM_ARTIFACT, PLUGIN_NPM_ARTIFACT],
      python: PYTHON_ARTIFACT,
    };
    const entries = preflightRelease(input);
    expect(hasFailures(entries)).toBe(false);
    expect(entries.length).toBe(4); // tag + 2 npm + python
    expect(formatReport(entries)).toContain('4/4 checks passed');
    expect(entries[0].ok).toBe(true);
    expect(entries[1].ok).toBe(true);
    expect(entries[2].ok).toBe(true);
    expect(entries[3].ok).toBe(true);
  });

  test('preflightRelease missing repository URL fails', () => {
    const artifactWithoutRepo: NpmArtifact = {
      ...PLUGIN_NPM_ARTIFACT,
      manifest: {
        name: 'permiscope-opencode-plugin',
        version: '2.2.2',
        // no repository
      },
    };
    const input: PreflightInput = {
      expectedVersion: '2.2.2',
      tag: 'v2.2.2',
      npm: [CORE_NPM_ARTIFACT, artifactWithoutRepo],
      python: PYTHON_ARTIFACT,
    };
    const entries = preflightRelease(input);
    expect(hasFailures(entries)).toBe(true);
    const pluginEntry = entries.find((e: { artifact: string }) => e.artifact === 'plugin npm');
    expect(pluginEntry).not.toBeUndefined();
    expect(pluginEntry!.message).toContain('repository URL is missing');
  });

  test('preflightRelease wrong repository URL fails', () => {
    const wrongRepoArtifact: NpmArtifact = {
      ...PLUGIN_NPM_ARTIFACT,
      manifest: {
        name: 'permiscope-opencode-plugin',
        version: '2.2.2',
        repository: { url: 'https://gitlab.com/other/repo.git' },
      },
    };
    const input: PreflightInput = {
      expectedVersion: '2.2.2',
      tag: 'v2.2.2',
      npm: [CORE_NPM_ARTIFACT, wrongRepoArtifact],
    };
    const entries = preflightRelease(input);
    expect(hasFailures(entries)).toBe(true);
    const pluginEntry2 = entries.find((e: { artifact: string }) => e.artifact === 'plugin npm');
    expect(pluginEntry2).not.toBeUndefined();
    expect(pluginEntry2!.message).toContain('is not the Permiscope repository');
  });

  test('verifyRelease with all observations reports ok', () => {
    const observation: ReleaseObservation = {
      core: CORE_OBSERVATION,
      plugin: PLUGIN_OBSERVATION,
      pypi: PYPI_OBSERVATION,
      github: GITHUB_OBSERVATION,
    };
    const entries = verifyRelease(observation);
    expect(hasFailures(entries)).toBe(false);
    expect(formatReport(entries)).toContain('4/4 checks passed');
  });

  test('verifyRelease missing github is not an error (not checked)', () => {
    const observation: ReleaseObservation = {
      core: CORE_OBSERVATION,
      plugin: PLUGIN_OBSERVATION,
      pypi: PYPI_OBSERVATION,
      // no github
    };
    const entries = verifyRelease(observation);
    expect(hasFailures(entries)).toBe(false);
    // github entry is simply not present when not provided
    const githubEntry = entries.find((e: { artifact: string }) => e.artifact === 'github release');
    expect(githubEntry).toBeUndefined();
  });

  test('preflightRelease missing packed artifact fails', () => {
    const incomplete: NpmArtifact = {
      ...CORE_NPM_ARTIFACT,
      packedFiles: ['dist/index.js', 'dist/cli/index.js'],
    };
    const entries = preflightRelease({
      expectedVersion: '2.2.2',
      npm: [incomplete],
    });
    expect(hasFailures(entries)).toBe(true);
    expect(entries[0].message).toContain('packed artifact is missing dist/index.mjs');
  });

  test('preflightRelease missing python wheel fails', () => {
    const entries = preflightRelease({
      expectedVersion: '2.2.2',
      npm: [],
      python: {
        name: 'permiscope',
        version: '2.2.2',
        distFiles: ['permiscope-2.2.2.tar.gz'],
      },
    });
    expect(hasFailures(entries)).toBe(true);
    expect(entries[0].message).toContain('missing the wheel');
  });

  test('parsePackedFiles reads path and string entries', () => {
    const files = parsePackedFiles([
      { files: [{ path: 'dist/index.js' }, 'README.md'] },
      { files: [{ path: 'dist/index.mjs' }] },
    ]);
    expect(files).toEqual(['dist/index.js', 'README.md', 'dist/index.mjs']);
  });

  test('verifyRelease missing provenance fails', () => {
    const entries = verifyRelease({
      core: { ...CORE_OBSERVATION, provenance: false },
    });
    expect(hasFailures(entries)).toBe(true);
    expect(entries[0].message).toContain('provenance attestation was not found');
  });
});
