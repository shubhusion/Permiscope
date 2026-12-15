# 51. Verified JWTs require a finite numeric expiry

- Status: Accepted
- Date: 2026-12-15
- Relates to: [ADR-0004](./0004-host-provided-identity.md), issue #373 (deep-audit high fixes)

## Context

`verifiedPrincipalProvider` documented that it verifies expiry, but `assertTokenClaims`
only checked `exp` when present and relied on JavaScript coercion for `exp + tolerance`.
A correctly signed token with no `exp`, or with `"exp": "never"`, was therefore accepted
forever. `nbf` had the same type gap, `iat` was unchecked, and non-object JSON header or
payload values could throw a raw `TypeError`.

## Decision

- Require `exp` to be a finite number on every token unless the caller explicitly sets
  `allowMissingExp: true` for a legacy integration.
- Reject non-numeric or non-finite `exp`, `nbf` and `iat` claims. Validate `exp` and
  `nbf` against the clock with the configured tolerance; validate `iat` as a finite
  number when present.
- Reject JSON header or payload values that are not objects as `Invalid principal token`.
- Keep issuer and audience enforcement when configured.

## Consequences

- Every verified token now needs an absolute expiry, matching the security-model claim.
- Integrations relying on non-expiring tokens must either add `exp` or opt out explicitly
  with `allowMissingExp: true`; malformed claims remain rejected even then.
- Tests and the e2e script sign tokens with `exp`.

## Alternatives

- **Accept missing or non-numeric `exp` for compatibility** — rejected: it defeats expiry
  verification and lets a leaked token remain valid indefinitely.
- **Coerce numeric strings to numbers** — rejected: it makes `"exp": "never"` / `NaN`-like
  values ambiguous; claim types must be explicit.
