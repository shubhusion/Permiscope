# 25. OpenCode plugin adapter and advisory Kilo Code setup

- Status: Accepted
- Date: 2026-11-29

## Context

Permiscope already has native adapters for Claude Code, Cursor and Codex. OpenCode V2 is
the environment used to build this project, and plugins can register
`ctx.permission.hook("evaluate")`, which runs after configured rules and before an action
runs. That is a real interception point. Kilo Code supports `AGENTS.md` and custom
instructions, but Claude-Code-compatible `PreToolUse` hooks are still a feature request,
so it cannot provide deterministic enforcement today.

## Decision

- Add a local plugin under `plugins/opencode` that registers `permission.evaluate`, maps
  the OpenCode action and resource to a governed action, and calls the shared hook
  evaluator from ADR-0023.
- Fail closed: never upgrade an `ask` decision to `allow`; turn `BLOCK` into `deny` with
  the policy reason; deny unmapped tools and external-directory access. Because
  `opencode run --auto` approves `ask`, an approval-required decision is converted to a
  deny with instructions to rerun without `--auto` — otherwise sensitive reads would be
  silently approved. [ADR-0028](./0028-approval-modes.md) later made this the default
  `deny` mode and added explicit `ask`/`passthrough` modes.
- Keep the plugin local to this repository for now. Publishing as a standalone npm
  package is deferred until the V2 plugin API contract stabilises.
- Provide Kilo Code setup only as advisory `AGENTS.md` instructions and a copyable prompt.
  Documentation must state that the model can ignore instructions and that no
  deterministic hook enforcement is available.
- Validate the OpenCode plugin with a live CLI session in a scratch project using one
  allowed and one denied command.

## Consequences

- OpenCode users get the same policy decisions as Claude Code/Cursor/Codex users.
- The plugin depends on OpenCode's V2 `permission.evaluate` contract; a future API change
  requires a plugin update.
- Kilo Code support is honesty-limited: it improves guidance but is not a security
  boundary.
- Harmless host capabilities are explicitly allowed to avoid false positives; only their
  side-effecting tool calls are governed. This keeps fail-closed denial for truly unknown
  actions without blocking skills or subagents.
- Hooks remain cooperative governance (ADR-0001). This ADR originally stated that hooks do
  not write signed audit records; [ADR-0026](./0026-hook-decision-records.md) supersedes that
  point by adding signed decision records. Execution evidence still requires the gateway,
  sidecar or MCP wrapper.

## Alternatives

- **Instructions only for OpenCode** — rejected: a real permission hook exists and is
  stronger than model guidance.
- **Separate published plugin package** — deferred: adds release surface without evidence
  of demand yet.
- **Claim Kilo Code hook enforcement** — rejected: the feature is not available; the claim
  would be false.
