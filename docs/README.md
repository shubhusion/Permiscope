# Documentation index

Start with the [README](../README.md) for the pitch, quick start and security configuration. This index groups the detailed guides by what you are trying to do.

For the current version, see [npm](https://www.npmjs.com/package/permiscope) or the
[release notes](../CHANGELOG.md).

## Most-used guides

| If you want to                               | Start here                                    |
| -------------------------------------------- | --------------------------------------------- |
| Install Permiscope and govern a first action | [Getting started](./getting-started.md)       |
| Configure human review                       | [Approvals workflow](./approvals-workflow.md) |
| Inspect or verify signed evidence            | [Audit logging](./audit-logging.md)           |
| Run the console or configure service probes  | [Hosting the demo](./hosting.md)              |

Try the [approval-to-evidence starter](./approval-starter.md) for a guided run with the private console.

## Start here

- [Getting started](./getting-started.md) — install, govern one action, choose an integration, troubleshoot
- [Core concepts](./core-concepts.md) — actions, scopes, decisions and approvals
- [Security model](./security-model.md) — threat model and fail-closed behavior
- [Limitations](./limitations.md) — what Permiscope does **not** protect
- [Positioning](./positioning.md) — how it compares to native host permissions and sandboxes
- [FAQ](./faq.md) — common questions and troubleshooting
- [Architecture](./architecture.md) and [architecture post](./architecture-post.md) — design and tradeoffs

## Integrate

- [Policy engine](./policy-engine.md) — guardrails, decision order and the command allowlist
- [Shared policy files](./policy-files.md) — one declarative policy for every adapter
- [Approvals workflow](./approvals-workflow.md) — identity-bound, single-use approvals
- [Execution gateway](./execution-gateway.md) — the governed execution path
- [Custom executors](./custom-executors.md) — wrap your own actions
- [Integrations](./integrations.md) — adapters, sidecar and MCP
- [Worked LangChain example](./langchain-example.md) — wrap a tool and handle a policy denial
- [Native hooks](./hooks.md) — Claude Code, Cursor, Codex and OpenCode setup
- [Live agent smoke test](./live-agent-smoke.md) — verify decisions in a real agent session
- [OpenCode A/B/C validation](./validation/opencode-ab.md) — baseline vs native permissions vs Permiscope
- [OpenCode A/B/C repeat (2026-12)](./validation/opencode-ab-2026-12.md) — pinned versions, archived transcripts, shell-fallback and compound-command probes
- [Shadow mode](./shadow-mode.md) — observe without executing
- [Python SDK](../python/README.md) — stdlib-only sidecar client

## Operate

- [Audit logging](./audit-logging.md) — chain, signatures, segments and verification
- [Hook decision records](./hook-decisions.md) — signed verdicts from native hooks
- [Host coverage matrix](./hook-coverage.md) — what each host hands to Permiscope, and how it was verified
- [Dashboard](./dashboard.md) — approvals and audit API
- [Hosting the demo](./hosting.md) — local console and static deployment
- [Concurrency model](./concurrency-model.md) — locks, budgets and idempotency
- [End-to-end validation](./e2e.md) — live process checks
- [Performance](./performance.md) — benchmark and measured overhead
- [Migration guide](./migration.md) — upgrading and compatibility policy
- [Release procedure](./releases.md) — branching, tagging and publishing

## Reference

- [API reference](https://shubhusion.github.io/Permiscope/api/) — generated TypeDoc reference for the public TypeScript API
- [llms.txt](https://shubhusion.github.io/Permiscope/llms.txt) and [llms-full.txt](https://shubhusion.github.io/Permiscope/llms-full.txt) — agent-readable docs; the format is a convention, not a standard
- [Architecture decisions](./adr/README.md) — why the design is the way it is

## Contribute

- [AGENTS.md](../AGENTS.md) — repository working rules
- [CONTRIBUTING.md](../CONTRIBUTING.md) — first contribution path and verification gates
- [MAINTAINING.md](../MAINTAINING.md) — reviewer and release checklist
- [Code of Conduct](../CODE_OF_CONDUCT.md) — community expectations
- [Security policy](../SECURITY.md) — supported versions and private reporting
- [Feedback and support](./feedback.md) — where to report bugs, ask questions and redact data
- [Telemetry](./telemetry.md) — what is sent, how to opt in and how to opt out
- [Roadmap](../ROADMAP.md) and [CHANGELOG](../CHANGELOG.md) — shipped and planned work

## Launch material

- [Launch post](./launch-post.md) — announcement with positioning and links
- [Worked examples](../examples/README.md) — copy-pasteable hook configs

See [brand assets](./brand.md) for approved marks, avatars, and social previews.
