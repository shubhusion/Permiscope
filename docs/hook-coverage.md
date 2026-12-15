# Host coverage matrix

What each host actually hands to Permiscope, and how well that claim is verified.
"Governed" means the host presents the action to Permiscope **before** it runs and honours
the verdict. Cooperative governance only: a host that never hands a tool to hooks cannot be
governed there, and a user who removes a hook removes the gate (ADR-0001).

Legend: ✓ governed · ✗ not handed to Permiscope · ask = `REQUIRE_APPROVAL` reaches a human ·
**Live** = verified against a real host session.

| Host | Shell | Read | Write / Edit | MCP / network | `ask` enforced | Tested in CI (recorded payloads) | Live host session |
|---|---|---|---|---|---|---|---|
| Claude Code (`PreToolUse`) | ✓ `Bash`, `PowerShell` | ✓ `Read`, `Glob`, `Grep` | ✓ `Write`, `Edit`, `NotebookEdit` | ✓ `WebFetch` → `call_api`; MCP tools are unmapped → `ask` | ✓ | ✓ | [Linux CLI fixture](#claude-code-session), Bash and Read only |
| Cursor (`beforeShellExecution`, no matcher) | ✓ every shell command string, incl. `bash -c`, `pwsh`, `bun`, `deno` | — | — | — | ✓ | ✓ | **Not run in CI — unverified live** (matcher semantics per Cursor docs) |
| Cursor (`preToolUse`, `beforeReadFile`, `beforeMCPExecution`) | ✓ `Shell` tool | ✓ `Read`, `Grep` | ✓ `Write`, `Edit`, `Delete` | ✓ `MCP:*` | `before*` ✓; `preToolUse` ✗ (`ask` → deny) | ✓ | **Not run in CI — unverified live** |
| Codex (`PreToolUse`) | ✓ `Bash` | ✗ no read mapping in the matcher | ✓ `apply_patch`, `Write`, `Edit` (a path is required; pathless `apply_patch` denies) | ✓ `mcp__*` → `call_api` | ✗ left to Codex's native prompt | ✓ | **Not run in CI — unverified live** |
| OpenCode (permission `evaluate`) | ✓ `bash` | ✓ `read`, `grep`/`glob` as host capabilities | ✓ `write`, `edit` | ✓ `webfetch`; other tools fail closed or pass as allowed host capabilities | Mode-dependent (default `deny`; see approval modes) | ✓ | Manual smoke test only ([live-agent-smoke](./live-agent-smoke.md)) — **not run in CI** |
| Kilo Code | ✗ | ✗ | ✗ | ✗ | ✗ | — | Advisory `AGENTS.md` guidance only; **not enforcement** (ADR-0025) |

## Reading this table honestly

- **Unit-tested** means the adapter's mapping and verdict rendering are tested against
  payloads recorded from the host's documented shapes. It does not prove the current host
  version still sends those shapes.
- **Live** is "not run" everywhere in CI. If you run a host locally, `permiscope doctor`
  shows whether hooks have fired at all (`hooks governed:` line, ADR-0044), and
  `permiscope report` summarises what they decided (ADR-0043).
- Cursor shell coverage changed in #329/ADR-0045: generated configs no longer filter by a
  command substring list. Configs generated before that still carry the old matcher until
  the line is removed by hand — [hooks](./hooks.md#cursor) explains how.
- Approval support differs by host mechanism, not by policy: the same `REQUIRE_APPROVAL`
  decision becomes `ask`, a native prompt, a denial, or a host-mode-dependent outcome.
  See the shared decision table in [hooks](./hooks.md#shared-rules).

## Undoing an install

`permiscope init --undo [--host=<host>] [--yes]` removes exactly the entries `init` wrote
(matched byte-for-byte as parsed JSON), keeps every other hook, and refuses — naming the
line — when a Permiscope entry was edited by hand (ADR-0046). If `init` created the file,
undo deletes it again.

## From installation to the first decision

![Install locally, initialize hooks, check doctor, run a task and inspect the report. If no record appears, check host coverage and logging.](./assets/hook-setup.svg)

Use the [host instructions](./hooks.md) for the selected integration.
A clean configuration check alone cannot confirm that the host sent an
event. Compare activity before and after the task in the same workspace.

## Claude Code session

On 15 December 2026, Claude Code 2.1.347 ran in print mode on Linux with Node 24.24.0
and the packed 2.2.3 candidate built from [e70d218](https://github.com/shubhusion/Permiscope/commit/e70d21814f3b5900db3076884e587eadde4a7f2b).
A local scripted model supplied deterministic tool requests. The actual host loaded the
generated project hook and returned the following results in a disposable Git project.

| Request | Decision | Host observation |
| --- | --- | --- |
| `git status` | Allow | Git returned workspace status |
| `node --version` | Block | Host reported the pre-tool hook block |
| Read synthetic `review.env` | Require approval | No interactive reviewer. The host denied the read. |

Doctor counted three decisions. The verifier checked five signatures across entries and
anchors with zero missing keys or invalid signatures. Undo removed the generated
Claude settings file. [Read the sample receipt](https://shubhusion.github.io/Permiscope/demo/receipt.html).

This run did not exercise an interactive grant, a hosted model, Windows or every mapped tool.
The Codex CLI session stopped during sandbox startup before hooks ran. Cursor was unavailable.
The available OpenCode 1.19.6 was outside the plugin's supported 2.x range.
Keep [#358](https://github.com/shubhusion/Permiscope/issues/358) open for these checks.

## Recording a live session

Use a disposable project with synthetic data. Repeat for Claude Code, Cursor,
Codex and OpenCode on each supported platform. Start with Windows and Linux.
Keep the matrix above unchanged until the run has evidence.

1. Record the date, OS, host and plugin versions, Node version, Permiscope
   version and commit. Save the initial project configuration for comparison.
2. Install locally, initialize the integration and enable it in the host.
   Record the initial doctor counts and restart the host if required.
3. Request one ordinary workspace task and one harmless task configured for
   review. Observe the host response and any prompt separately from the
   policy decision. Record execution only if independently observed.
4. Compare doctor counts and verified report rows with the session.
   Check the redacted output before sharing. Remove paths, user names,
   session identifiers and credentials from attachments.
5. Run undo for the same host, compare configuration with the baseline
   and record any retained edits. Link the evidence in
   [#358](https://github.com/shubhusion/Permiscope/issues/358) and summarize
   pilot findings in [#287](https://github.com/shubhusion/Permiscope/issues/287).

| Date, OS and versions | Install and normal task | Review and host response | Evidence and undo | Result |
|---|---|---|---|---|
| Enter one session per row | Observed behavior | Prompt, decision and outcome | Redacted link and config comparison | Pass, fail or untested |

A recorded adapter payload or an installed CLI smoke test alone leaves live
host behavior unverified.
