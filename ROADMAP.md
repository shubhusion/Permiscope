# Roadmap

**Status:** v2.2.3 · alpha · [Published versions](https://github.com/shubhusion/Permiscope/releases)
[![CI](https://github.com/shubhusion/Permiscope/actions/workflows/ci.yml/badge.svg)](https://github.com/shubhusion/Permiscope/actions/workflows/ci.yml)
**[Live demo →](https://shubhusion.github.io/Permiscope/)** ·
[Eval corpus](./eval/cases.json) · [Security policy](./SECURITY.md) ·
[Architecture decisions](./docs/adr/README.md)

GitHub Issues are the source of truth; this file is a status summary. The
[ADR index](./docs/adr/README.md) records _why_ each decision was made.

## Strategy

Permiscope is in a validation phase. The next round of infrastructure is gated on
evidence from real approval and evidence workflows, not on feature count. Three issues
remain in the gate:

- [#218](https://github.com/shubhusion/Permiscope/issues/218) — five-developer trial.
- [#279](https://github.com/shubhusion/Permiscope/issues/279) — one internal-agent
  approval and evidence workflow.
- [#287](https://github.com/shubhusion/Permiscope/issues/287) — record pilot evidence
  before expanding reviewer and workflow infrastructure.

The pinned OpenCode comparison ([#286](https://github.com/shubhusion/Permiscope/issues/286))
is complete; its [repeat report](./docs/validation/opencode-ab-2026-12.md) records a
compound-command gap in the OpenCode adapter
([#318](https://github.com/shubhusion/Permiscope/issues/318)). Until the remaining issues
report, work stays focused on release integrity, trial operations and the fixes the pilots
surface. Items under **Next** are candidates, not commitments; open an issue before starting
one. This sequencing is recorded in
[ADR-0040](./docs/adr/0040-pilot-evidence-gate.md).

## Now

[Watch the approval demo](https://shubhusion.github.io/Permiscope/demo/) or review the [Claude Code session](./docs/hook-coverage.md#claude-code-session). Live results for other hosts remain tracked in #358.

### Validation gate

- [#218](https://github.com/shubhusion/Permiscope/issues/218) Run the five-developer
  trial and capture where onboarding, decisions or evidence break down.
- [#279](https://github.com/shubhusion/Permiscope/issues/279) Validate one complete
  internal-agent approval and evidence workflow end to end.
- [#287](https://github.com/shubhusion/Permiscope/issues/287) Record the pilot evidence
  and decide which infrastructure, if any, the results justify.

### OpenCode validation follow-up

[The implementation](https://github.com/shubhusion/Permiscope/commit/1f0d5e8)
for [#318](https://github.com/shubhusion/Permiscope/issues/318) now evaluates
all resources in compound events and includes regression tests. The #286
report preserves the earlier observation. Repeat the live comparison on a
recorded host and plugin version under [#358](https://github.com/shubhusion/Permiscope/issues/358)
before claiming live confirmation.

### Release and trial operations

- [#250](https://github.com/shubhusion/Permiscope/issues/250) Define a supported private
  deployment path for the live dashboard.
- [#248](https://github.com/shubhusion/Permiscope/issues/248) Wire opt-in landing
  analytics and document launch measurement.
- [#246](https://github.com/shubhusion/Permiscope/issues/246) Add redacted structured
  operational logging for service hosts.

## Next

Contingent on the validation gate:

- Multi-host audit collection and verification across archived segments; same-machine
  segmentation is shipped.
- Resource limits and timeouts for all built-in executors, not just shell commands.
- Per-principal sidecar tokens, rate limiting and TLS for remote deployments, if
  [#250](https://github.com/shubhusion/Permiscope/issues/250) identifies remote
  deployment as necessary.
- Python SDK follow-up module: chain verification, approval management, async and
  retries.
- Optional maintenance refactors from the Architecture Diagnosis: CLI `main`,
  `createSidecar`, `executeAction`, `PolicyEngine.evaluateDetailed`.

## Later

No start date until the validation gate reports:

- Distributed approval storage and role-based approvals.
- Cross-host budget stores (Redis/Postgres) behind the `BudgetStore` interface; the
  file-backed store covers one host.
- A hosted console beyond the private deployment path in
  [#250](https://github.com/shubhusion/Permiscope/issues/250).
- Broad host expansion beyond Claude Code, Cursor, Codex and OpenCode.
- Launch and community programs beyond the measurement described in
  [#248](https://github.com/shubhusion/Permiscope/issues/248).
- Finish the remaining web redesign in
  [#269](https://github.com/shubhusion/Permiscope/issues/269) for the operator console
  and docs theme.

## Shipped

| Version                                  | Highlights                                                                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [2.2.2](./CHANGELOG.md#222---2026-12-02) | OpenCode plugin manifest fix so npm can verify provenance.                                                                                             |
| [2.2.1](./CHANGELOG.md#221)              | Searchable VitePress docs; atomic single-use approval claims; explicit `outcome`/`evidenceStatus`; read-only verification; tighter dashboard defaults. |
| [2.2.0](./CHANGELOG.md#220---2026-12-01) | Shared policy files, signed hook decisions, OpenCode plugin, `init`/`doctor`, red-team and telemetry gates, generated API and `llms.txt`.              |
| [2.1.0](./CHANGELOG.md#210---2026-11-28) | Native Cursor and Codex hooks on the shared hook evaluator.                                                                                            |
| [2.0.0](./CHANGELOG.md#200---2026-11-28) | Breaking release: fail-closed host defaults, segmented audit logs, default command allowlist, single-use approvals, native Claude Code hook.           |
| [1.2.0](./CHANGELOG.md#120---2026-11-27) | E2E and MCP integration coverage, redaction, shadow mode, budget and idempotency controls.                                                             |
| [1.1.0](./CHANGELOG.md#110---2026-11-27) | Shell-injection and path-guardrail fixes, authenticated approvals, audit verification and sidecar/Python SDK.                                          |

Per-issue and per-artifact detail lives in the [CHANGELOG](./CHANGELOG.md) and
[release guide](./docs/releases.md).

### Merged after v2.2.2

- Landing, console and brand: #274, #275, #276, #277, #278, #292, #296, #299, #300.
- Evidence and integrations: #289, #290, #297, #298.
- Onboarding, probes and release docs: #268, #288, #294.
- Release integrity and audit follow-ups: #285, #301, #302, #303, #304, #305, #306,
  #307.
- Validation evidence: #286 (pinned OpenCode A/B/C repeat).
- Front door and hook governance: #325 (pinned hooks, packaging), #326 (hook workspace
  policy + protected paths), #327 (`permiscope report`), #328 (doctor hook activity),
  #329 (Cursor shell matcher), #330 (`init --undo` + coverage matrix).

## Non-goals

Permiscope is cooperative governance, not a sandbox
([ADR-0001](./docs/adr/0001-cooperative-governance-boundary.md)). See
[limitations](./docs/limitations.md). It is single-machine by default; segmentation and
the file-backed budget store share state across processes on one host. The demo is
read-only and never exposes a live approval endpoint.
