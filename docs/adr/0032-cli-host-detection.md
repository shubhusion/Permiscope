# 32. Deterministic host setup in the CLI

- Status: Accepted
- Date: 2026-11-30

## Context

Onboarding asked developers to paste a prompt and let an LLM detect the host and edit JSON. ADR-0023 deliberately kept host detection out of the shared evaluation engine so an unrecognised payload cannot become an implicit allow. That decision is still correct, but it left no deterministic setup path: the CLI had no `init` or `doctor`, and users had to assemble config by hand or trust a model's edit.

## Decision

- Add `permiscope init` at the CLI layer. It detects exactly one host from `.claude`, `.cursor`, `.codex`, `.opencode` or `opencode.json`, accepts an explicit `--host=` override, prints the before/after config, and writes only after confirmation (`--yes` for automation).
- Merging preserves existing configuration: arrays gain unique Permiscope entries and all unrelated keys survive. An unparseable config is an error, never an overwrite.
- Add `permiscope doctor` for Node version, package version, policy validity, audit-secret configuration and host-config wiring. Blocking failures exit non-zero.
- Keep the evaluation engine unaware of host detection. This extends ADR-0023 at the CLI boundary rather than changing it.

## Consequences

- Setup is reviewable and reproducible; no LLM is needed for the mechanical part, and the agent prompt can focus on judgment.
- `doctor` makes deployment readiness visible before an agent runs.
- Multiple detected hosts require an explicit `--host` flag rather than a guess.
- OpenCode init still depends on a local plugin checkout; ADR-0025 governs that limitation until the plugin is published.

## Alternatives

- **Host auto-detection in the engine** — rejected: it would weaken the fail-closed boundary in ADR-0023.
- **Keep the LLM prompt as the only setup path** — rejected: nondeterministic edits are hard to review and fail in offline environments.
- **A separate interactive wizard package** — rejected: extra distribution surface for a few JSON files.
