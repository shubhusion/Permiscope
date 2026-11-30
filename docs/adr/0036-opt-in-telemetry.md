# 36. Opt-in anonymous telemetry, no identity

- Status: Accepted
- Date: 2026-11-30

## Context

The project had no signal about which hosts or flows succeed beyond download counts. Default telemetry or user accounts would break the "no phone-home by default" promise on the landing page and add identity data to a security product whose own rule is that credentials never enter domain objects or audit logs. Accounts would also create permanent obligations: auth provider, databases, retention, deletion requests and breach response — disproportionate for an alpha OSS project with no evidence of demand. Aggregate counts cannot explain *why* a user failed; that is handled by user-initiated feedback in [feedback.md](../feedback.md).

## Decision

- Telemetry is disabled unless **both** `PERMISCOPE_TELEMETRY=1` and a non-empty `PERMISCOPE_TELEMETRY_URL` are set. There is no default collector.
- A random local install ID lives in `$XDG_CONFIG_HOME/permiscope/telemetry.json` (or `~/.config/permiscope/telemetry.json`). No account, email, token or host-provided identity is created or sent.
- Payload fields are fixed: install ID, UTC day, package version, host type, counts of `ALLOW`/`BLOCK`/`REQUIRE_APPROVAL`/`SHADOW_BLOCK` decisions and an error boolean. No commands, arguments, paths, policy contents, audit entries, environment values or credentials are included.
- At most one POST per UTC day, fire-and-forget with a 2-second timeout. Network failure, an invalid URL or missing `fetch` never changes a governance decision or CLI exit code.
- Instrumentation stays at the CLI boundary in `src/cli/index.ts`. Nothing enters `src/core/types`, domain objects or the audit logger.
- Website funnel events remain opt-in through `VITE_ANALYTICS_URL`, with no new third-party script or cookies. The landing claim becomes "no phone-home by default".
- Feedback remains user-initiated and is never joined to telemetry data. An install ID appears in an issue only if the user pastes it voluntarily.

## Consequences

- Operators who want aggregate signal can get it without creating accounts; everyone else remains silent by default.
- The public claim is narrower but still truthful, and a disclosure page lists every field.
- Telemetry cannot answer why a user failed; issues, Discussions and the five-developer trial remain the qualitative channels.
- Adding a default endpoint later would require superseding this ADR; it is intentionally out of scope here.

## Alternatives

- **Accounts/login** — rejected: high trust and ops cost, collects the most sensitive data class, and most OSS users would not sign up anyway.
- **Default-on analytics** — rejected: contradicts the positioning and would be discovered and criticised.
- **No telemetry at all** — considered viable; opted for anonymous opt-in because it is cheap and does not change the default promise.
- **Join telemetry to issue reports** — rejected: it would turn an anonymous install ID into an identity without consent.
