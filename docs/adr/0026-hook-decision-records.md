# 26. Signed hook decision records

- Status: Accepted
- Date: 2026-11-29

## Context

ADR-0021 and ADR-0023 gave every native host a shared evaluator, but a hook only returned a
JSON verdict. `docs/hooks.md`, `README.md`, ADR-0023 and ADR-0025 all had to state that hooks
write no audit records. That made "signed evidence" true only for the gateway, sidecar and MCP
surfaces, and left no reviewable trace when a hook denied a dangerous call.

The existing `AuditLogger` already supplies sequence numbers, SHA-256 links, optional HMAC
signatures, signed heads and segmented storage ([ADR-0005](./0005-audit-chain-design.md),
[ADR-0017](./0017-segmented-audit-log.md)). Reusing it avoids a second integrity protocol.

## Decision

- Each native hook adapter writes exactly one `DECISION` record per verdict, including
  malformed input, unmapped tools and policy errors. Observational events write nothing.
- Records go to a separate segmented log at `.permiscope/logs/hooks`, not the execution audit
  log. `PERMISCOPE_HOOK_LOG_DIR` overrides the directory; `PERMISCOPE_HOOK_LOG=off` disables
  recording explicitly.
- A new `hook` metadata field records host, tool, session, normalized verdict, effective
  host effect, reason code and reason. The `hostEffect` is captured **after** host-specific
  translation, so Cursor's `ask → deny`, Codex's `ask → none` and OpenCode's approval modes
  are visible.
- Action parameters are minimized to command, path, URL/MCP identity or capability name.
  File contents, headers and unrelated tool input are never logged. Recursive redaction from
  ADR-0007 remains a second layer.
- Signing uses the existing `PERMISCOPE_AUDIT_SECRET` / key ring. Without a key, records are
  hash-chained but unsigned. `PERMISCOPE_HOOK_REQUIRE_SIGNATURE=true` makes a missing key a
  hard failure. Defaulting to strict signing would break first-run hooks, so it is opt-in.
- If writing fails, an `allow` or `ask` verdict becomes a deny with remediation; an existing
  deny is unchanged. This follows the fail-closed posture of ADR-0020.
- Add `permiscope audit show` to inspect records. `permiscope verify` already verifies both
  legacy and segmented layouts.

## Consequences

- Hook verdicts are now reviewable and verifiable, with the same integrity guarantees as
  execution logs when a signing key is configured.
- Hooks perform one lock and a few small file writes per tool call. This is acceptable for
  `PreToolUse` hooks with the documented 30-second timeouts, but it is not free.
- The log grows with agent activity; segmented storage bounds individual files, but users
  still need a retention policy.
- Documentation must keep the distinction explicit: a decision record is not INTENT/RESULT
  evidence and does not prove what the tool did after the hook returned.
- Adding a field to `AuditLogEntry` is backward compatible: older entries simply lack it.

## Alternatives

- **Write hook decisions into the main execution log** — rejected: the dashboard and chain
  consumers expect INTENT/RESULT pairs; mixing decision-only entries would blur the meaning
  of the execution audit trail.
- **A separate integrity protocol** — rejected: it would duplicate sequence, hash, signing
  and rotation logic and introduce a second thing to verify.
- **Require a signing key by default** — rejected: native hooks are the easiest onboarding
  path, and a hard failure before the first action would undermine it. Strict signing is
  available as an explicit opt-in.
- **Log full tool input** — rejected: it would leak file contents, headers and credentials
  into a file users are encouraged to keep.
- **Fail open when logging fails** — rejected by the security posture in AGENTS.md and
  ADR-0020.
