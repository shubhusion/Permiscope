# Hook decision records

Native hooks decide before an agent's tool call runs. They do not execute the action and
they do not write execution results, but they can — and now do — write a signed record of
the **decision** ([ADR-0026](./adr/0026-hook-decision-records.md)). That closes the gap where
a hook denied a dangerous call but left no evidence to review later.

> [!IMPORTANT]
> A decision record is not an execution audit trail. It proves what Permiscope decided for a
> tool call; it does not prove what the tool did afterwards. Use `ExecutionGateway`, the
> sidecar or the MCP wrapper when you need INTENT/RESULT evidence ([ADR-0006](./adr/0006-two-phase-audit.md)).

## What is recorded

One `DECISION` entry per hook verdict, including malformed payloads and unmapped tools:

| Field | Meaning |
|---|---|
| `timestamp` | When the hook evaluated the call |
| `agentId` | Host session ID when available, otherwise `<host>-hook` |
| `action` | Minimized governed action (see below) |
| `decision` | `ALLOW`, `REQUIRE_APPROVAL` or `BLOCK` |
| `phase` | `DECISION` |
| `hook.host` | `claude-code`, `cursor`, `codex` or `opencode` |
| `hook.tool` | Original host tool/action name |
| `hook.sessionId` | Host session ID when available |
| `hook.verdict` | Normalized `allow` / `deny` / `ask` |
| `hook.hostEffect` | What the host actually does: `allow`, `deny`, `ask` or `none` |
| `hook.reasonCode` | Policy or guardrail reason, e.g. `GUARDRAIL_COMMAND_NOT_ALLOWED` |
| `hook.reason` | Human-readable reason |
| `sequence`, `previousHash`, `signature`, `keyId` | Hash chain and optional HMAC signature |

`hostEffect` differs from `verdict` by design: Cursor `preToolUse` converts `ask` to `deny`,
Codex leaves `ask` to its native prompt (`none`), and OpenCode's behavior depends on its
approval mode. See [hooks](./hooks.md#shared-rules).

### Parameter minimization

To keep credentials and large payloads out of the log, only these fields are written:

| Action | Logged parameters |
|---|---|
| `run_command` | `command` |
| `read_file`, `write_file`, `external_directory` | `path` |
| `call_api` | `url`, `toolName`, `serverName` |
| `host_capability` | `action` |
| unmapped / malformed | synthetic `hook_decision` with `tool` |

File contents, request headers and unrelated tool input are never written. Recursive
redaction ([ADR-0007](./adr/0007-redaction-model.md)) runs as a second layer.

## Where records are stored

Default: `.permiscope/logs/hooks` in the project root, as a segmented audit log
([ADR-0017](./adr/0017-segmented-audit-log.md)). Add `.permiscope/` to your `.gitignore`.

| Variable | Effect |
|---|---|
| `PERMISCOPE_HOOK_LOG=off` | Disable recording entirely; no directory is created |
| `PERMISCOPE_HOOK_LOG_DIR` | Override the directory (relative paths resolve from the project root) |
| `PERMISCOPE_HOOK_REQUIRE_SIGNATURE=true` | Require a signing key; hooks deny if none is configured |
| `PERMISCOPE_AUDIT_SECRET` | HMAC-SHA256 signing key for the decision chain |
| `PERMISCOPE_AUDIT_KEY_ID`, `PERMISCOPE_AUDIT_KEY_RING` | Key rotation, same as the execution log |

The hook's working directory is the project root for the CLI adapters. The OpenCode plugin
uses `ctx.location.directory` instead of the server process cwd.

## Signing

With `PERMISCOPE_AUDIT_SECRET` (or a matching key ring entry), entries, heads and the manifest
are HMAC-signed. Without it, entries are still SHA-256 hash-chained but **unsigned**; they
detect accidental edits, not an attacker who can rewrite the file. Set
`PERMISCOPE_HOOK_REQUIRE_SIGNATURE=true` if you require signatures and want hooks to fail
closed when the key is missing.

## Verify and inspect

```bash
permiscope verify .permiscope/logs/hooks
permiscope audit show .permiscope/logs/hooks --limit 20
permiscope audit show .permiscope/logs/hooks --json
```

`verify` checks sequence numbers, hash links, head records and signatures. `audit show` is
read-only and prints the most recent decisions first. `permiscope doctor` also derives a
`hooks` check from this log (actions governed, blocked and approvals since the first record),
and `doctor --report` includes those counts without any command or path content (ADR-0044).

## Report: a shareable summary

```bash
permiscope report                    # last 24h, terminal summary
permiscope report --since 7d --out report.html
permiscope report --json             # one JSON document on stdout
```

```text
184 actions · 3 blocked · 2 approval requests · chain verified ✓
```

`report` is read-only over the same log directory (honouring
`PERMISCOPE_HOOK_LOG_DIR`) and writes nothing except the `--out` file. The HTML is
self-contained (no scripts, no external requests), so it can be attached to a PR or incident
review. Output is **redacted by default**: commands appear as `run_command (git)` and URLs as
`call_api (example.com)`, because the log stores the full command string. `--raw` opts into the
logged text verbatim and prints a warning — review raw output before sharing it. `--since`
accepts `24h`, `7d`, `30d` (also `m`/`w`) or an ISO date. The chain is verified over the whole
log: a tampered record exits `2` and the report is labelled INVALID, never "verified". An
empty log is an empty report with exit `0` (ADR-0043).

## Fail-closed behavior

If a record cannot be written (for example an unwritable directory or a missing key in strict
signing mode), an `allow` or `ask` verdict becomes a `deny` with a remediation message. An
existing `deny` stays a deny. This follows ADR-0020: an unwritable audit surface must not
become an allow. Use `PERMISCOPE_HOOK_LOG=off` only when you explicitly accept losing decision
evidence.

## Retention

Segments roll over at 1000 entries. Archive or delete old segments according to your
retention policy; `verify` expects contiguous segments starting at 1, so rotate the whole
directory rather than deleting individual files.

## Limitations

- Hooks remain cooperative governance, not a sandbox ([ADR-0001](./adr/0001-cooperative-governance-boundary.md)).
  A user can remove the hook or bypass it entirely.
- Decision records are local files. They are not a centralized or multi-host audit service.
- A record proves a decision, not the tool's resulting side effects.

The JSON field `approvals` in report and doctor counts decisions marked
`REQUIRE_APPROVAL`. A host may prompt, defer or deny. This counter alone
cannot establish human authorization or execution.
