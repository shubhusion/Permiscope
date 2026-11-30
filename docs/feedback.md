# Feedback and support

Permiscope is alpha software. Feedback is how it gets better. There is no login and no automatic
reporting — you choose what to send.

## Choose a channel

| What you have | Where to go |
|---|---|
| Something behaves incorrectly | [Open a bug report](https://github.com/shubhusion/Permiscope/issues/new?template=bug_report.md) |
| An idea or missing integration | [Open a feature request](https://github.com/shubhusion/Permiscope/issues/new?template=feature_request.md) |
| A question about setup or policy design | [GitHub Discussions](https://github.com/shubhusion/Permiscope/discussions) |
| A security bypass or vulnerability | [Private vulnerability report](https://github.com/shubhusion/Permiscope/security/advisories/new) — do **not** open a public issue |

## What to include

- Permiscope version (`npm view permiscope version` or `permiscope --version`).
- Node.js version and OS.
- The agent host: Claude Code, Cursor, Codex, OpenCode, sidecar or MCP.
- Expected vs actual decision or behavior, including the `reasonCode` if present.
- A minimal reproduction. For policy bugs, a small `PolicyEngine` snippet is ideal; the bug
  template has an example.
- Output of `permiscope doctor --report` if the CLI is involved. It includes versions, the
  detected host, check statuses and reason codes; it omits commands, file paths, policy bodies
  and tokens. Review it before pasting anyway.

## What to redact

Never post tokens, bearer tokens, API keys, `.env` contents, real file paths, policy bodies with
secrets, audit entries or customer data. The diagnostic report omits these fields; if you build
your own reproduction, use placeholder values.

## How feedback is used

Issues and discussions are public and triaged in the open. Anonymous opt-in telemetry is a
separate, aggregate signal described in [telemetry.md](./telemetry.md); the two are not joined.
If you ran the five-developer trial, use the recording sheet in
[the trial plan](./validation/trial-plan.md) and include verbatim quotes where possible.
