# 33. Publishable OpenCode plugin

- Status: Accepted
- Date: 2026-11-30

## Context

ADR-0025 kept the OpenCode plugin repo-local because the V2 plugin API was still stabilising. The documented copy recipe then asked users to copy `plugins/opencode` into a project, but the plugin imported repo internals through `../../../src/...`; those paths do not exist in a copied directory. Working examples therefore pointed back at the original checkout by absolute path. A developer without the repository could not use the plugin.

## Decision

- Publish the plugin as `permiscope-opencode-plugin`, built by `npm run build:opencode` with esbuild into `plugins/opencode/dist/index.js`.
- The plugin imports only the public `permiscope` API (`resolvePolicy`, `createHookDecisionRecorder`, `evaluateHookAction`, `finalizeHookDecision` and their types), which are exported from `src/index.ts`. It declares `permiscope` as a peer-style dependency and requires Node 24+.
- `opencode.json` references the package name `permiscope-opencode-plugin` rather than a repository path. The local copy recipe still works after building, because imports resolve against the installed package.
- Approval modes remain governed by ADR-0028. Publishing is preparation only; the actual npm publish requires explicit approval and is not part of this change.

This supersedes the "defer publishing" part of ADR-0025.

## Consequences

- Installation no longer requires a Permiscope source checkout.
- Public API exports used by the plugin become part of the supported surface and must not be removed without a major version.
- The plugin has a separate build artefact and must be built before packing or local copying.
- A new npm package must be published before the documented install command works; until then docs mark it as unreleased v2.2.0 work.

## Alternatives

- **Bundle repository internals into the plugin** — rejected: duplicated policy engine code would drift from the main package and import paths would still break.
- **Keep the local copy recipe** — rejected: it was broken for users without the repo and hard to verify.
- **Publish the whole Permiscope package as the plugin** — rejected: OpenCode loads a plugin package's default export; the root package already exports the library API.
