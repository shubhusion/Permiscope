# Host coverage matrix

What each host actually hands to Permiscope, and how well that claim is verified.
"Governed" means the host presents the action to Permiscope **before** it runs and honours
the verdict. Cooperative governance only: a host that never hands a tool to hooks cannot be
governed there, and a user who removes a hook removes the gate (ADR-0001).

Legend: ✓ governed · ✗ not handed to Permiscope · ask = `REQUIRE_APPROVAL` reaches a human ·
**Live** = verified against a real host session.

| Host | Shell | Read | Write / Edit | MCP / network | `ask` enforced | Tested in CI (recorded payloads) | Live host session |
|---|---|---|---|---|---|---|---|
| Claude Code (`PreToolUse`) | ✓ `Bash`, `PowerShell` | ✓ `Read`, `Glob`, `Grep` | ✓ `Write`, `Edit`, `NotebookEdit` | ✓ `WebFetch` → `call_api`; MCP tools are unmapped → `ask` | ✓ | ✓ | **Not run in CI — unverified live** |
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
