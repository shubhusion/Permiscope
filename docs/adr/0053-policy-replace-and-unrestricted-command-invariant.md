# 53. Policy replace cannot rename scopes; unrestricted-command opt-in enforced post-merge

- Status: Accepted
- Date: 2026-12-15
- Clarifies and extends: [ADR-0031](./0031-explicit-unrestricted-commands.md)
- Relates to: [ADR-0019](./0019-default-command-allowlist.md),
  [ADR-0001](./0001-cooperative-governance-boundary.md), issue #376 (deep-audit high fixes)

## Context

ADR-0031 required an explicit `allowUnrestrictedCommands: true` opt-in before a
declarative policy file could create a `run_command` `ALLOW` scope without
`allowedCommands`, or drop an existing allowlist with `mode: "replace"`. The check had
two gaps:

- `mode: "extend"` forbade changing a scope's `actionName`, but `mode: "replace"`
  allowed it. Two replacements could rename `run_command:default` away and move another
  scope (for example `host_capability:default`) onto `run_command` with `ALLOW` and no
  allowlist. The result was unrestricted command execution with only a warning for the
  dropped guardrails.
- The loader only checked the exact action name `run_command` and only when the base
  scope had an allowlist. A declarative suffix-wildcard scope such as `run_*` or `*`
  matches `run_command` in the engine and bypassed the check, as did a new unrestricted
  scope merged over a custom base policy without a command allowlist.

## Decision

- `mode: "replace"` cannot change a scope's `actionName`; parity with `extend`. A
  different action name requires a new declarative scope or a code-defined policy.
- After merging every file scope, validate each final declarative scope (new or
  replaced) against the unrestricted-command invariant: if it can match `run_command`
  by exact name or suffix wildcard (`PolicyEngine` matching), has decision `ALLOW`, and
  omits `allowedCommands`, it must set `allowUnrestrictedCommands: true`.
- Untouched code-defined base scopes, and scopes only extended in place, are exempt
  because they were already defined in code and `extend` cannot change decision,
  actionName or drop `allowedCommands`. A scope replaced or created by the file is
  always subject to the opt-in.
- The opt-in remains a loader-only declaration; it is not carried on the final
  `PermissionScope`.

## Consequences

- The two-scope rename bypass fails validation, as do direct renames, unrestricted
  wildcard `ALLOW` scopes matching `run_command`, and new unrestricted scopes over a
  custom base policy.
- Policy files that used `replace` to move an existing scope to another action must use
  a new scope or a code-defined policy instead.
- Rules for code-defined base scopes are unchanged, and explicit
  `allowUnrestrictedCommands: true` remains the only declarative opt-in.
- Loader docs and regression tests must stay aligned with the engine's suffix-wildcard
  matching semantics.

## Alternatives

- **Reject only the observed two-scope rename sequence** — rejected: it patches the
  example rather than the root cause; a different pair or future merge ordering could
  reopen the bypass.
- **Allow `replace` to rename scopes when the destination has an allowlist** — rejected:
  action identity is part of what an existing scope means; repurposing it makes policy
  review and audit evidence misleading.
- **Check only the exact `run_command` action name** — rejected: `run_*` and `*` scopes
  govern `run_command` in `PolicyEngine`, so validation must use the same matching rule.
- **Keep warning-only for dropped guardrails without the opt-in** — rejected: ADR-0031
  already determined warnings are too easy to miss for unrestricted command execution.
