# Native agent hooks

Permiscope can decide on an agent's built-in tool calls before they run. Every hook
uses the same `PolicyEngine`, default executable allowlist and shared evaluator
([ADR-0021](./adr/0021-native-claude-hook.md),
[ADR-0023](./adr/0023-shared-hook-evaluator.md)); each host adapter only translates
payloads and verdicts.

> [!IMPORTANT]
> Hooks are cooperative governance, not a sandbox ([ADR-0001](./adr/0001-cooperative-governance-boundary.md)).
> A hook can deny a call, but it cannot override a deny or ask permission rule, and a
> user can remove it. Use OS isolation for adversarial code. Hooks decide and write
> [decision records](./hook-decisions.md), but they do not execute actions or write execution
> results.

## One-command setup

Run `npx --no-install permiscope init` in a project with Permiscope 2.2.3 installed. It detects Claude Code,
Cursor, Codex or OpenCode, prints the config it proposes and writes it only after confirmation.
Pass `--host=<name>` when more than one host marker exists, and `--yes` for automation. Existing
hooks are preserved. Follow with `permiscope doctor` to check Node, policy, signing and host
wiring, or `permiscope doctor --report` for a redacted bundle to attach to a bug report. These
commands are available in the published package. See [ADR-0032](./adr/0032-cli-host-detection.md) and
[feedback](./feedback.md).

## Claude Code

Add a `PreToolUse` hook to `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell|Write|Edit|Read|WebFetch",
        "hooks": [
          {
            "type": "command",
            "command": "npx",
            "args": ["-y", "permiscope", "hook"],
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

Output:

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "Permiscope blocked: GUARDRAIL_COMMAND_NOT_ALLOWED"
  }
}
```

| Claude Code tool | Governed action |
|---|---|
| `Bash`, `PowerShell` | `run_command` |
| `Write`, `Edit`, `NotebookEdit` | `write_file` |
| `Read`, `NotebookRead`, `Glob`, `Grep` | `read_file` |
| `WebFetch` | `call_api` |

`PostToolUse` is observational and returns no verdict. Unmapped tools require
confirmation; malformed input and policy errors deny.

## Cursor

Cursor hooks live in `.cursor/hooks.json` (project) or `~/.cursor/hooks.json` (user).
Use the dedicated permission hooks where `ask` is enforced, set `matcher` to the tools
you want governed, and set `failClosed: true` so a crashed or timed-out hook cannot
fail open:

```json
{
  "version": 1,
  "hooks": {
    "beforeShellExecution": [
      {
        "command": "npx -y permiscope hook cursor",
        "matcher": "curl|wget|rm|npm|git|node|python",
        "timeout": 30,
        "failClosed": true
      }
    ],
    "beforeReadFile": [
      { "command": "npx -y permiscope hook cursor", "failClosed": true }
    ],
    "preToolUse": [
      {
        "command": "npx -y permiscope hook cursor",
        "matcher": "Shell|Read|Write|Edit|Delete|Grep|MCP:",
        "failClosed": true
      }
    ]
  }
}
```

On Windows, Cursor runs hook commands through PowerShell; the same `npx` command works.

Output:

```json
{
  "permission": "deny",
  "user_message": "Permiscope blocked: GUARDRAIL_COMMAND_NOT_ALLOWED",
  "agent_message": "Permiscope blocked: GUARDRAIL_COMMAND_NOT_ALLOWED"
}
```

| Cursor event / tool | Governed action |
|---|---|
| `beforeShellExecution`, `preToolUse` `Shell` | `run_command` |
| `beforeReadFile`, `preToolUse` `Read`/`Grep` | `read_file` |
| `preToolUse` `Write`/`Edit`/`Delete` | `write_file` |
| `beforeMCPExecution`, `preToolUse` `MCP:*` | `call_api` |

Cursor accepts `ask` in the `before*` permission hooks but **does not enforce it in
`preToolUse`**. On `preToolUse`, a `REQUIRE_APPROVAL` decision is therefore converted to
a denial so the action cannot proceed silently; use a dedicated `before*` hook to get
`ask`. Malformed input, unmapped tools and policy errors deny. Observational events
(`postToolUse`, `afterFileEdit`, `sessionStart`, `stop`, …) return no verdict.

## Codex

Codex hooks live in `.codex/hooks.json` (trusted project layer), `$CODEX_HOME/hooks.json`
(user) or system config. New or changed hooks must be reviewed once with `/hooks` before
Codex runs them. Codex does not support `ask` on `PreToolUse`, so approval decisions are
left undecided and the native permission prompt handles them.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|apply_patch|Write|Edit|mcp__.*",
        "hooks": [
          {
            "type": "command",
            "command": "npx -y permiscope hook codex",
            "timeout": 30,
            "statusMessage": "Checking Permiscope policy"
          }
        ]
      }
    ],
    "PermissionRequest": [
      {
        "matcher": "Bash|apply_patch|Write|Edit",
        "hooks": [
          { "type": "command", "command": "npx -y permiscope hook codex" }
        ]
      }
    ]
  }
}
```

Output for a denied call:

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "Permiscope blocked: GUARDRAIL_COMMAND_NOT_ALLOWED"
  }
}
```

`PermissionRequest` uses `hookSpecificOutput.decision.behavior` (`allow`/`deny`) instead.
If Permiscope returns no decision, Codex continues with its normal approval prompt.

| Codex tool | Governed action |
|---|---|
| `Bash` | `run_command` |
| `apply_patch`, `Edit`, `Write` | `write_file` (requires a path in `tool_input`) |
| `mcp__<server>__<tool>` | `call_api` |

`apply_patch` payloads without a stable file path are denied rather than guessed.
Malformed input, unmapped tools and policy errors deny. Other events return no verdict.

## OpenCode

Run `opencode --version` before installing the plugin. It requires OpenCode 2.x.
OpenCode 1.x cannot load the generated plugin entry even when `permiscope doctor --host=opencode`
finds it. After setup, use a covered tool and check the [hook decision records](./hook-decisions.md)
to confirm the plugin is active.

OpenCode V2 plugins can register `ctx.permission.hook("evaluate")`. The plugin is packaged as
the npm package `permiscope-opencode-plugin` and imports only the public `permiscope` API, so
the published package can be installed directly:

```bash
npm install permiscope@latest permiscope-opencode-plugin@latest
```

```json
{
  "plugins": [
    {
      "package": "permiscope-opencode-plugin",
      "options": { "approvalMode": "deny", "policyFile": ".permiscope/policy.json" }
    }
  ]
}
```

For local plugin development, build and copy the plugin. Its imports resolve against the installed
`permiscope` package rather than repository paths:

```bash
npm run build:opencode
mkdir -p .opencode/plugins
cp -r <permiscope-repo>/plugins/opencode .opencode/plugins/permiscope
```

OpenCode auto-loads plugins from `.opencode/plugins/` and applies config changes live.
Use the object form to pass options ([ADR-0028](./adr/0028-approval-modes.md), ADR-0033).

It reads the [shared policy file](./policy-files.md) from the project directory at setup;
invalid files deny allow/ask decisions. The hook maps permission actions (`bash`, `read`,
`write`, `edit`, `webfetch`, `external_directory`) to governed actions and uses the shared
evaluator. Harmless host capabilities (`skill`, `glob`, `grep`, `subagent`, `websearch`,
`question`) map to an allowed `host_capability` action; tools they invoke still pass through
policy. It never upgrades an approval request to `allow`. Unknown tools and external
directory access fail closed with explicit reason codes.

### Approval modes

| Mode | Policy `REQUIRE_APPROVAL` |
|---|---|
| `deny` (default) | Deny with “Rerun without `--auto`” remediation |
| `ask` | Set `effect: "ask"` so the host shows its approval prompt |
| `passthrough` | Leave the host's decision unchanged; `BLOCK` still denies |

Configure with `ctx.options.approvalMode` or `PERMISCOPE_APPROVAL_MODE`; the option wins.
Unknown values fail closed to `deny` with a one-time warning. A host `ask` is never downgraded
to `allow`, and `BLOCK` always denies in every mode.

> [!WARNING]
> `opencode run --auto` auto-approves `ask`. Using `ask` or `passthrough` in unattended runs
> can silently approve sensitive reads. The plugin warns at setup when these modes are
> combined with `--auto`, but does not block them. Keep `deny` for automated sessions.

Verify with the [live agent smoke test](./live-agent-smoke.md): a harmless allowed command
should proceed, while a blocked one is denied with a Permiscope reason.

## Kilo Code (advisory only)

Kilo Code recognises `AGENTS.md` and custom instructions, but Claude-Code-compatible
`PreToolUse` hooks are not available yet ([feature request](https://github.com/Kilo-Org/kilocode/issues/15160)).
Add these instructions to `AGENTS.md` if you use Kilo Code:

```text
Before running any shell command, file write, or network request, route it through
Permiscope: use `permiscope run_command "<command>"` or the PermiscopeAdapter in code.
Do not run destructive commands or write outside the workspace without approval.
```

This is guidance the model may ignore. It is **not** deterministic enforcement and not a
security boundary. See [ADR-0025](./adr/0025-opencode-and-kilo-code.md).

## Shared rules

The Claude Code, Cursor and Codex hooks and the OpenCode plugin read
`.permiscope/policy.json` when it exists (or the file named by `PERMISCOPE_POLICY_FILE`), so one
checked-in policy can govern every adapter. An invalid file fails closed with
`POLICY_FILE_INVALID`. See [policy files](./policy-files.md).

The default policy allows only `echo`, `pwd`, `git status`, `git diff`, `git log`,
`git show`, `git rev-parse` and `npm test`, and confines file actions to the workspace
and temp directories. Other commands are denied or require approval.

| Permiscope decision | Claude Code | Cursor `before*` | Cursor `preToolUse` | Codex | OpenCode |
|---|---|---|---|---|---|
| `ALLOW` | `allow` | `allow` | `allow` | `allow` / `behavior: allow` | leave host effect |
| `BLOCK` / `SHADOW_BLOCK` | `deny` | `deny` | `deny` | `deny` / `behavior: deny` | `deny` |
| `REQUIRE_APPROVAL` | `ask` | `ask` | `deny` | no decision (native prompt) | `deny` (default), `ask` or host effect |
| Unmapped tool | `ask` | `deny` | `deny` | `deny` | `deny` |
| Malformed input or policy error | `deny` | `deny` | `deny` | `deny` | `deny` |

`permiscope hook` remains the Claude Code command for compatibility; pass `cursor` or
`codex` to select another adapter. The CLI never auto-detects the host: an unrecognized
payload shape must not become an implicit allow.

By default, evaluated hook decisions write a
[decision record](./hook-decisions.md) to `.permiscope/logs/hooks`. Inspect it with
`permiscope audit show .permiscope/logs/hooks` and verify it with
`permiscope verify .permiscope/logs/hooks`. Set `PERMISCOPE_AUDIT_SECRET` for HMAC signatures,
`PERMISCOPE_HOOK_LOG_DIR` to move the log, or `PERMISCOPE_HOOK_LOG=off` to disable recording.

## Limitations

- Hooks run the **host hook policy**, not the library default. It allows writes inside the
  workspace (the normal work of a coding agent), asks for sensitive files and network calls,
  and refuses writes to `.permiscope/`, `.claude/`, `.cursor/`, `.codex/`, `.opencode/` and
  `opencode.json` (ADR-0042). `run_command` keeps the same allowlist as the library default.
- Hooks write decision records, not execution results. Use the `ExecutionGateway`, sidecar or
  MCP wrapper when you need signed INTENT/RESULT evidence for the execution itself.
- `ask` requires a human; it does not create a cached approval.
- Hooks run with the user's privileges and can be disabled. Use host permission rules,
  `failClosed` and managed settings where available; use OS isolation for adversarial code.
