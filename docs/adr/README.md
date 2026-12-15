# Architecture decision records

Canonical records of decisions that shape Permiscope. Each ADR records the context, the
decision, its consequences and the alternatives that were rejected. They are the source of
truth for _why_ the code looks the way it does; `docs/architecture-post.md` is a short
narrative summary and `CHANGELOG.md` records _what_ shipped.

When working on a change, identify the relevant ADR and mention it in your response and PR
description. If a material decision has no ADR, add one in the same PR. See
[`AGENTS.md`](../../AGENTS.md).

| ADR                                                      | Title                                                                          | Status                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------- |
| [0001](./0001-cooperative-governance-boundary.md)        | Cooperative governance, not a sandbox                                          | Accepted               |
| [0002](./0002-ast-command-tokenization.md)               | AST command tokenization, no shell string                                      | Accepted               |
| [0003](./0003-fail-closed-path-containment.md)           | Fail-closed path containment and TOCTOU                                        | Accepted               |
| [0004](./0004-host-provided-identity.md)                 | Identity from the host, not the caller                                         | Accepted               |
| [0005](./0005-audit-chain-design.md)                     | Unkeyed links, keyed signatures, signed head                                   | Accepted               |
| [0006](./0006-two-phase-audit.md)                        | INTENT before execution, RESULT after                                          | Accepted               |
| [0007](./0007-redaction-model.md)                        | Credentials off domain objects; default-deny output                            | Accepted               |
| [0008](./0008-approval-model.md)                         | Identity-bound, TTL'd approvals with fail-closed timeout                       | Accepted               |
| [0009](./0009-when-guard-vs-validator.md)                | `when` skips, `guard` denies, legacy `validator` remains                       | Accepted               |
| [0010](./0010-regex-fail-closed.md)                      | Unsafe regexes reject the policy                                               | Accepted               |
| [0011](./0011-postconditions-detection-only.md)          | Postconditions detect; they do not undo                                        | Accepted               |
| [0012](./0012-budget-ordering-and-sharing.md)            | Budget attempts vs executions, atomic reservation                              | Accepted               |
| [0013](./0013-sidecar-contract.md)                       | Loopback sidecar contract and shared decide/run path                           | Accepted               |
| [0014](./0014-dual-cjs-esm-package.md)                   | Dual CJS/ESM package, Node 24+                                                 | Accepted               |
| [0015](./0015-fixture-backed-demo.md)                    | One console, two data sources, read-only demo                                  | Accepted               |
| [0016](./0016-trusted-publishing.md)                     | npm Trusted Publishing with provenance                                         | Accepted               |
| [0017](./0017-segmented-audit-log.md)                    | Segmented audit log and streaming verification                                 | Accepted               |
| [0018](./0018-branching-and-release-model.md)            | GitHub Flow with explicit tag discipline                                       | Accepted               |
| [0019](./0019-default-command-allowlist.md)              | Default command allowlist                                                      | Accepted               |
| [0020](./0020-fail-closed-host-defaults.md)              | Fail-closed dashboard and sidecar defaults                                     | Accepted               |
| [0021](./0021-native-claude-hook.md)                     | Native Claude Code hook decision adapter                                       | Accepted               |
| [0022](./0022-single-use-approvals.md)                   | Single-use approvals with pending expiry                                       | Superseded by ADR-0037 |
| [0023](./0023-shared-hook-evaluator.md)                  | Shared evaluator for native hook adapters                                      | Accepted               |
| [0024](./0024-accessibility-gate.md)                     | Automated WCAG 2.2 AA gate                                                     | Accepted               |
| [0025](./0025-opencode-and-kilo-code.md)                 | OpenCode plugin and advisory Kilo Code setup                                   | Accepted               |
| [0026](./0026-hook-decision-records.md)                  | Signed hook decision records                                                   | Accepted               |
| [0027](./0027-shared-policy-file.md)                     | Declarative shared policy file                                                 | Accepted               |
| [0028](./0028-approval-modes.md)                         | Explicit approval modes for auto-approval hosts                                | Accepted               |
| [0029](./0029-web-design-system.md)                      | Web design system: tokens, custom CSS and headless primitives                  | Accepted               |
| [0030](./0030-build-time-snippet-highlighting.md)        | Build-time snippet highlighting and host-specific prompts                      | Accepted               |
| [0031](./0031-explicit-unrestricted-commands.md)         | Explicit opt-in for unrestricted commands                                      | Accepted               |
| [0032](./0032-cli-host-detection.md)                     | Deterministic host setup in the CLI                                            | Accepted               |
| [0033](./0033-publishable-opencode-plugin.md)            | Publishable OpenCode plugin package                                            | Accepted               |
| [0034](./0034-python-sdk-distribution.md)                | Python SDK distribution and runnable examples                                  | Accepted               |
| [0035](./0035-redteam-gate.md)                           | Reproducible red-team gate                                                     | Accepted               |
| [0036](./0036-opt-in-telemetry.md)                       | Opt-in anonymous telemetry, no identity                                        | Accepted               |
| [0037](./0037-approval-claims-and-execution-outcomes.md) | Approval claims, execution outcomes and request-bound idempotency              | Accepted               |
| [0038](./0038-searchable-documentation-site.md)          | Searchable documentation site on GitHub Pages                                  | Accepted               |
| [0039](./0039-light-first-web-identity.md)               | Light-first web identity and decision-led landing page                         | Accepted               |
| [0040](./0040-pilot-evidence-gate.md)                    | Pilot evidence gates infrastructure expansion                                  | Accepted               |
| [0041](./0041-project-local-pinned-hooks.md)             | Project-local, pinned hook commands                                            | Accepted               |
| [0042](./0042-host-hook-default-policy.md)               | Host hooks get their own default policy                                        | Accepted               |
| [0043](./0043-permiscope-report.md)                      | `permiscope report` turns hook decisions into a shareable artifact             | Accepted               |
| [0044](./0044-doctor-hook-activity.md)                   | Doctor derives hook activity from the decision log                             | Accepted               |
| [0045](./0045-cursor-shell-matcher.md)                   | Cursor shell hook drops its command matcher                                    | Accepted               |
| [0046](./0046-init-undo-exact-match.md)                  | `init --undo` removes only byte-identical entries                              | Accepted               |
| [0047](./0047-engine-decisions-fail-closed.md)           | Engine decisions fail closed (`SHADOW_BLOCK`, unknown decisions rejected)      | Accepted               |
| [0048](./0048-protected-path-invariant-completed.md)     | Protected-path invariant completed (any write-shaped action, gateway re-check) | Accepted               |
| [0049](./0049-undo-merge-hardening.md)                   | Undo/merge hardening: provenance-gated deletion, non-overwriting merges        | Accepted               |
| [0050](./0050-report-output-sanitized.md)                | Report output sanitized at every field; verifier errors never echo log content | Accepted               |
| [0051](./0051-require-finite-jwt-expiry.md)              | Verified JWTs require a finite numeric expiry                                  | Accepted               |
| [0052](./0052-scrub-child-process-environment.md)        | Governed child processes do not inherit `PERMISCOPE_*` environment             | Accepted               |
| [0053](./0053-policy-replace-and-unrestricted-command-invariant.md) | Policy replace cannot rename scopes; unrestricted-command opt-in checked post-merge | Accepted |
