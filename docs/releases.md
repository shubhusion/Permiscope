# Release procedure

This follows [ADR-0018](./adr/0018-branching-and-release-model.md) and the
[release workflow](../.github/workflows/release.yml). Only the latest minor is supported;
see [SECURITY.md](../SECURITY.md).

## v2.2.2 published artifacts

The [GitHub release](https://github.com/shubhusion/Permiscope/releases/tag/v2.2.2)
points to [`e91e8a7`](https://github.com/shubhusion/Permiscope/commit/e91e8a7d0f7e37abee9ed5ce329b4d74cc193f82).
Both npm packages report that commit as their `gitHead`.

| Artifact | Release evidence |
|---|---|
| [Core npm package](https://www.npmjs.com/package/permiscope/v/2.2.2) | [npm provenance](https://registry.npmjs.org/-/npm/v1/attestations/permiscope@2.2.2) |
| [OpenCode plugin](https://www.npmjs.com/package/permiscope-opencode-plugin/v/2.2.2) | [npm provenance](https://registry.npmjs.org/-/npm/v1/attestations/permiscope-opencode-plugin@2.2.2) |
| [Python SDK](https://pypi.org/project/permiscope/2.2.2/) | [Successful publish workflow](https://github.com/shubhusion/Permiscope/actions/runs/46910306446) |

## v2.2.0 published artifacts

| Artifact | Source recorded by the registry |
|---|---|
| [Core npm package](https://www.npmjs.com/package/permiscope/v/2.2.0) | [`3a4ca32`](https://github.com/shubhusion/Permiscope/commit/3a4ca323d1a3eaa9879b65f1d65bf2481354a2c8), recorded by npm metadata and the [provenance attestation](https://registry.npmjs.org/-/npm/v1/attestations/permiscope@2.2.0) |
| [OpenCode plugin](https://www.npmjs.com/package/permiscope-opencode-plugin/v/2.2.0) | [`8ce9530`](https://github.com/shubhusion/Permiscope/commit/8ce95304443c29a9a92bd1ccc8475a67f7cddb52), recorded by npm metadata |
| [Python SDK](https://pypi.org/project/permiscope/2.2.0/) | PyPI lists 2.2.0 wheel and source artifacts |

The [historical GitHub release](https://github.com/shubhusion/Permiscope/releases/tag/v2.2.0)
records the existing `v2.2.0` tag at `dcf4e29`. That commit differs from the source
recorded by the registry for both npm artifacts. The corresponding core publish job was rejected
because npm already had 2.2.0. Use the artifact-specific source above when
investigating a published package. ADR-0018 requires corrections to ship under
a new version. Core npm and PyPI published 2.2.1. The OpenCode plugin publish
for 2.2.1 failed provenance validation because its package manifest omitted
the repository URL. Version 2.2.2 includes the corrected plugin manifest.

## Normal release

1. Ensure `main` is green and the milestone issues are closed.
2. Move `CHANGELOG.md` entries under the release version heading and bump the core npm,
   OpenCode plugin and Python SDK manifests together in a PR. Run
   `npm version <patch|minor|major> --no-git-tag-version` for the root npm manifest and lockfile.
   Check that the version is unused in npm, PyPI and Git tags before preparing the release.
3. Reconcile `README.md`, `ROADMAP.md` and docs links in the same PR. The npm package README is
   generated from the repository `README.md` at publish time, so `README.md` is the source of
   truth for published docs.
4. Complete the docs/package alignment checklist below before tagging.
5. Review, CI green, squash merge. **Do not tag until after the merge** — the tag must
   point at the commit that contains the final workflow and changelog.
6. Tag the exact green commit:

   ```bash
   git checkout main
   git pull --ff-only
   git tag v<version>
   git push origin v<version>
   ```

   To retry from GitHub Actions, dispatch the relevant workflow against the existing tag.

7. The workflow runs the full gate and `npm run release:preflight`, which validates the tag,
   all three manifests, the actual npm pack contents and repository metadata. It then
   publishes with `npm publish --provenance` and signs a Sigstore attestation.
8. After the GitHub release exists, `npm run release:verify` checks the npm versions and
   provenance, the PyPI sdist and wheel, and the GitHub release tag and commit. The check
   retries while registries propagate and prints artifact-specific recovery steps without
   moving the tag. Verify what users get:

   ```bash
   npm view permiscope version
   npm view permiscope@<version> dist.attestations --json
   npm view permiscope-opencode-plugin@<version> gitHead
   ```

   Install the tarball in a clean directory and run the README quick-start.

9. Create the GitHub Release with generated notes, close the milestone and close the
   release issue.

## Docs/package alignment checklist

Complete this before tagging. Each item prevents a repeat of the 2.1.0 docs drift.

- [ ] Every command shown in `README.md` and `docs/` exists in the version about to be
      published. Run `npm pack`, install the tarball in a clean directory and try each one.
- [ ] Features marked **v2.2.0 (unreleased)** are either included in the release or still
      explicitly marked as unreleased after the version bump.
- [ ] `README.md` contains no stale eval counts or approval-cache claims; the "Verify the
      claims" section describes what the corpus actually measures.
- [ ] `docs/e2e.md`, `docs/architecture-post.md` and `docs/limitations.md` match the current
      version and corpus size.
- [ ] Historical posts (for example `docs/launch-post.md`) say which version they describe.
- [ ] Security claims use "tamper-evident", not "tamper-proof", and state that HMAC signing
      is optional.
- [ ] `CHANGELOG.md`, `ROADMAP.md`, `docs/adr/README.md` and the README documentation index
      are reconciled in the same PR.
- [ ] No tag or publish happens before CI is green on the exact commit being released.

## If a release must be corrected

Never move or delete a published tag. Release the next version instead. If you must patch
an older minor, first update `SECURITY.md` to promise that support, then:

1. `git checkout -b hotfix/vX.Y.Z vX.Y.(Z-1)` from the published tag.
2. Fix, test, PR and CI on that branch.
3. Tag the green hotfix commit and push the tag to publish the patch.
4. Merge the hotfix branch back into `main` so the fix is not lost.

## Release gates

The workflow runs `npm audit --audit-level=moderate`, then the shared `npm run verify`
gate (build CJS/ESM/OpenCode, typecheck web/plugins/tests, tests, lint, format check,
eval, redteam, web and docs builds, package check), then the release-only accessibility
scan, E2E and package smoke test. `npm run release:preflight` validates the tag, root and
plugin npm manifests, actual packed files, repository metadata, and the Python manifest
before publishing. After the GitHub release is created, `npm run release:verify` checks
the core and plugin npm versions and provenance, the PyPI sdist and wheel, and the GitHub
release tag and commit against the tagged commit. Each failing artifact prints its own
recovery step; the tag is never moved. The plugin workflow runs the npm preflight for its
own package, and the PyPI workflow checks the manifest and the built sdist and wheel
before uploading.
