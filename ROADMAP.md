# Roadmap

**Status:** v1.1.0, v1.2.0, v2.0.0, v2.1.0 and v2.2.2 released · alpha
[![CI](https://github.com/shubhusion/Permiscope/actions/workflows/ci.yml/badge.svg)](https://github.com/shubhusion/Permiscope/actions/workflows/ci.yml)
**[Live demo →](https://shubhusion.github.io/Permiscope/)** ·
[Eval corpus](./eval/cases.json) · [Security policy](./SECURITY.md) ·
[Architecture decisions](./docs/adr/README.md)

GitHub Issues are the source of truth; this file is a status summary. The
[ADR index](./docs/adr/README.md) records *why* each decision was made.

## Shipped in v1.1.0

| Issue | Delivered |
|---|---|
| [#9](https://github.com/shubhusion/Permiscope/issues/9) | Maintainer rules and contribution workflow |
| [#11](https://github.com/shubhusion/Permiscope/issues/11) | Up-to-date toolchain, ESLint 10, Node 24/26 CI |
| [#1](https://github.com/shubhusion/Permiscope/issues/1) | Shell-injection bypass fixed with AST tokenization |
| [#10](https://github.com/shubhusion/Permiscope/issues/10) | `wrap()` gateway bypass and double execution fixed |
| [#2](https://github.com/shubhusion/Permiscope/issues/2) | Fail-closed path guardrails with realpath containment |
| [#3](https://github.com/shubhusion/Permiscope/issues/3) | Authenticated approvals, TTL, non-interactive fail-closed |
| [#4](https://github.com/shubhusion/Permiscope/issues/4) | Sequence numbers, `verify` CLI and key rotation |
| [#5](https://github.com/shubhusion/Permiscope/issues/5) | HTTP sidecar and stdlib Python SDK |
| [#6](https://github.com/shubhusion/Permiscope/issues/6) | 36-case adversarial corpus, 100% pass rate |
| [#7](https://github.com/shubhusion/Permiscope/issues/7) | React console and hosted read-only demo |
| [#8](https://github.com/shubhusion/Permiscope/issues/8) | Release, changelog, security policy, architecture post |

## Shipped in v1.2.0

Published to npm with provenance on 2026-11-28.

| Issue | Delivered |
|---|---|
| #58 | Real-process E2E harness and manual validation checklist |
| #60 | Real MCP SDK client/server integration tests |
| #62 | Bearer tokens removed from the audit log; recursive redaction |
| #63 | INTENT written before execution; strict logging blocks before side effects |
| #64 | `decide()` and `/v1/decide` share the governed path |
| #65 | Explicit `when`/`guard` scope predicates |
| #66 | Unsafe regexes fail closed at policy construction |
| #67 | Release workflow, npm Trusted Publishing, tarball smoke test |
| #68 | Host-only shadow mode |
| #69 | Path TOCTOU closed by re-resolving before I/O |
| #70 | Detection-only postconditions with optional compensation |
| #71 | Budget attempts/executions split |
| #72 | `Idempotency-Key` replay cache |
| #73 | Sensitive output redacted from logs and dashboard |
| #74 | Configurable dashboard CORS; ignored `_agentId` removed |
| #75 | Documentation drift and sidecar bind-error handling |

## Shipped in v2.0.0

This is a breaking release; see the [migration guide](./docs/migration.md#1x--20).

| Issue | Delivered |
|---|---|
| #90 | Trusted Publishing replaced token auth; provenance retained |
| #91 | Documentation refresh with Archify diagrams |
| #93 | `ExecutionGateway.run` split into focused helpers |
| #95 | JWT verification split into focused helpers |
| #97 | npm advisories cleared; GitHub Actions v6 |
| #99 | File-backed shared budget store for multiple processes |
| #101 | ADR set and `AGENTS.md` working rules |
| #103 | Streaming audit chain verification |
| #105 | Segmented audit logs, signed segment heads and migration CLI ([ADR-0017](./docs/adr/0017-segmented-audit-log.md)) |
| #107 | Roadmap reconciled with v1.1.0/v1.2.0 releases |
| #109 | Explicit branching, tagging and release rules ([ADR-0018](./docs/adr/0018-branching-and-release-model.md)) |
| #111 | Default command allowlist closes interpreter and network escape ([ADR-0019](./docs/adr/0019-default-command-allowlist.md)) |
| #113 | Honest demo fixtures with a verified chain and CI drift gate |
| #115 | Fail-closed dashboard and sidecar defaults ([ADR-0020](./docs/adr/0020-fail-closed-host-defaults.md)) |
| #117 | Segmented audit crash recovery, atomic migration and read-only verify |
| #119 | Project landing page at the site root |
| #121 | Refreshed contributor and security onboarding |
| #123 | Native Claude Code PreToolUse hook ([ADR-0021](./docs/adr/0021-native-claude-hook.md)) |
| #125 | Single-use approvals with pending expiry ([ADR-0022](./docs/adr/0022-single-use-approvals.md)) |

## Shipped in v2.1.0

| Issue | Delivered |
|---|---|
| #129 | Native Cursor hook adapter and shared hook evaluator ([ADR-0023](./docs/adr/0023-shared-hook-evaluator.md)) |
| #131 | Native Codex hook adapter |

## Shipped in v2.2.0

| Issue | Delivered |
|---|---|
| #135 | Documentation index, launch post and hook examples |
| #138 | Landing page refresh with native hook section |
| #141 | WCAG 2.2 AA gate for the web UI ([ADR-0024](./docs/adr/0024-accessibility-gate.md)) |
| #143 | Centered, problem-led landing composition |
| #145 | User-first README and Getting Started guide |
| #147 | One-click onboarding with copyable commands and agent prompt |
| #149 | Conversion-first hero and discovery metadata |
| #151 | Evergreen copyable install commands |
| #152 | Self-contained agent setup prompt |
| #153 | Hero package-manager choice and copy announcements |
| #157 | Budget configuration through PermiscopeAdapter |
| #158 | OpenCode plugin and advisory Kilo Code setup ([ADR-0025](./docs/adr/0025-opencode-and-kilo-code.md)) |
| #161 | OpenCode A/B/C validation study |
| #162 | OpenCode external-path mapping and auto-approval hardening |
| #165 | OpenCode false-positive reduction for host capabilities |
| #167 | Signed hook decision records with per-project verification |
| #169 | One shared declarative policy file for every adapter |
| #170 | Explicit approval modes for OpenCode |
| #173 | Landing spacing, compact mobile navigation and console topbar overflow fixes ([ADR-0024](./docs/adr/0024-accessibility-gate.md)) |
| #174 | Accurate landing content: OpenCode onboarding, evergreen commands and qualified evidence claims |
| #175 | Console focus management, accessible log controls and honest live/fixture data ([ADR-0024](./docs/adr/0024-accessibility-gate.md)) |
| #176 | Web design tokens, readable typography and scoped CSS ([ADR-0029](./docs/adr/0029-web-design-system.md)) |
| #177 | Two-column hero, host logos, flow diagram and two integration paths |
| #178 | Lazy console chunk, self-hosted fonts, wider lint/typecheck and SEO metadata |
| #185 | Landing grid, brand marks and link affordance fixes |
| #187 | Host-specific onboarding prompts, highlighted snippets and persisted package-manager choice ([ADR-0030](./docs/adr/0030-build-time-snippet-highlighting.md)) |
| #189 | Detailed issue and PR templates with evidence, ADR, security and verification sections |
| #198 | Default label for project-task issues and label guidance for contributors |
| #191 | Docs/package alignment, honest claim qualification and release-readiness checklist |
| #192 | Atomic single-use approvals and fail-closed audit verification |
| #193 | Explicit unrestricted-command opt-in and conservative regex validation ([ADR-0031](./docs/adr/0031-explicit-unrestricted-commands.md)) |
| #194 | `permiscope init` and `doctor` with deterministic host detection ([ADR-0032](./docs/adr/0032-cli-host-detection.md)) |
| #195 | Publishable OpenCode plugin package ([ADR-0033](./docs/adr/0033-publishable-opencode-plugin.md)) |
| #196 | Python SDK packaging and runnable framework examples ([ADR-0034](./docs/adr/0034-python-sdk-distribution.md)) |
| #197 | Red-team gate, scope-precedence eval cases, archived A/B/C study and trial plan ([ADR-0035](./docs/adr/0035-redteam-gate.md)); closes #137 |
| #207 | Discoverable feedback channels with Discussions and redaction guidance |
| #208 | Redacted `permiscope doctor --report` diagnostics bundle |
| #209 | Human-facing CLI report hints with no hook-stdout changes |
| #210 | Opt-in anonymous telemetry and feedback separation ([ADR-0036](./docs/adr/0036-opt-in-telemetry.md)) |
| #215 | Trial tarball, `trial:pack` verification and honest unreleased markers |
| #216 | Generated TypeDoc API, `llms.txt`/`llms-full.txt`, docs navigation and CI drift check |

## Merged since v2.2.2

- #284 separates integrity checks from signature coverage in audit verification.
- #281 adds opt-in structured TypeScript adapter outcomes.

## Next

Ideas, not commitments. Open an issue before starting any of them.

- Automate the GitHub Release and milestone closure (npm publishing is already automatic).
- Multi-host audit collection and verification across archived segments; same-machine segmentation is shipped.
- Distributed approval storage and role-based approvals.
- Resource limits and timeouts for all built-in executors, not just shell commands.
- Cross-host budget stores (Redis/Postgres) using the `BudgetStore` interface; the file-backed store covers one host.
- Document and validate [service probes](./docs/hosting.md#service-probes) as part of the private dashboard deployment path (#250).
- Per-principal sidecar tokens, rate limiting and TLS for remote deployments.
- Python SDK follow-up module: chain verification, approval management, async and retries.
- Optional maintenance refactors from Architecture Diagnosis: CLI `main`, `createSidecar`, `executeAction`, `PolicyEngine.evaluateDetailed`.

## Non-goals

Permiscope is cooperative governance, not a sandbox ([ADR-0001](./docs/adr/0001-cooperative-governance-boundary.md)).
See [limitations](./docs/limitations.md). It is single-machine by default; segmentation
and the file-backed budget store share state across processes on one host. The demo is
read-only and never exposes a live approval endpoint.

The [web redesign](https://github.com/shubhusion/Permiscope/issues/269) covers the landing page, operator console, docs theme, and brand assets.
