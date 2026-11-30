# Telemetry

Permiscope sends **nothing** by default. There is no login, no account and no embedded analytics
service.

## Opt in

Set both variables for the CLI:

```bash
export PERMISCOPE_TELEMETRY=1
export PERMISCOPE_TELEMETRY_URL=https://your-collector.example/permiscope
```

An endpoint alone is not enough. There is no default collector, so no request is made unless you
operate one. To opt out, unset either variable.

The website has a separate, opt-in funnel: `VITE_ANALYTICS_URL` at build time. It is unset on the
public site by default and generates no third-party cookies.

## What is sent

At most one POST per UTC day with exactly these fields:

| Field | Meaning |
|---|---|
| `installId` | Random UUID stored locally; no identity or email |
| `day` | UTC date `YYYY-MM-DD` |
| `version` | Permiscope package version |
| `host` | Detected agent host, or `unknown` |
| `decisions` | Counts by decision: `ALLOW`, `BLOCK`, `REQUIRE_APPROVAL`, `SHADOW_BLOCK` |
| `errors` | Count of CLI failures since the last send |

Not sent: commands, arguments, file paths, policy contents, audit entries, environment values,
tokens, credentials, user or organisation names.

Local state lives in `$XDG_CONFIG_HOME/permiscope/telemetry.json` (or
`~/.config/permiscope/telemetry.json`). Delete that file to reset the install ID.

## Reliability

The request is fire-and-forget with a 2-second timeout. A slow, blocked or invalid endpoint never
delays a governed action or changes its exit code. Failures are discarded.

## Feedback is separate

Telemetry is anonymous aggregate data. It is never joined to GitHub issues, Discussions or the
five-developer trial. If you paste a `doctor --report` bundle into an issue, review it first; see
[feedback.md](./feedback.md). The policy is recorded in
[ADR-0036](./adr/0036-opt-in-telemetry.md).
