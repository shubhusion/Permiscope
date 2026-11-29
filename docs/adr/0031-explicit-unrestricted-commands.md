# 31. Explicit opt-in for unrestricted commands

- Status: Accepted
- Date: 2026-11-30

## Context

ADR-0019 introduced a narrow default executable allowlist. Later, a declarative policy file could drop that protection in two ways: an ALLOW scope for `run_command` with no `allowedCommands`, and `mode: "replace"` that omitted the field. Both produced a scope with `allowedCommands: undefined`, which the engine treats as "any executable". A one-line policy edit could therefore turn a fail-closed default into unrestricted command execution while only emitting a warning.

The same audit found that the `safe-regex` heuristic accepts nested ambiguous alternations such as `((a|a)b)*`, which exhibit exponential backtracking. A guardrail that validates patterns must not accept a ReDoS vector while claiming safety.

## Decision

- A declarative `run_command` ALLOW scope that omits `allowedCommands` is rejected at load time unless it sets `allowUnrestrictedCommands: true`.
- `mode: "replace"` that drops an existing `allowedCommands` guardrail is rejected under the same rule. With the explicit opt-in, the previous warning is retained so the change remains visible in CI output.
- `blockedCommandPatterns` are validated by `safe-regex` plus a conservative scanner that rejects nested quantifiers, alternation inside a quantified group (including enclosing groups), non-capturing groups/lookarounds (`(?`), backreferences and unmatched groups. Rejecting a benign pattern is acceptable in a fail-closed guardrail.
- This supersedes the implicit "omitted means unrestricted" behaviour recorded in ADR-0019; that ADR's default allowlist and bypass findings remain in force.

## Consequences

- Policy files can no longer silently restore unrestricted commands; the opt-in is visible in code review and CI.
- Some complex but safe regular expressions are rejected. Authors can express the same rule with simpler patterns or a code-defined scope.
- Existing policies that intentionally allowed any command must be updated with the opt-in field.
- Documentation and tests must keep the opt-in and the conservative regex rules in sync.

## Alternatives

- **Keep warning only** — rejected: warnings are easy to miss and the resulting policy is materially less safe than the default.
- **Forbid unrestricted commands entirely** — rejected: some trusted automation needs a broad allow policy; an explicit field preserves that use case.
- **Move to a formal regex analyser** — deferred: a full parser adds dependency weight and still cannot prove every property; the conservative scanner is sound for the fail-closed direction we need.
- **Remove regex patterns** — rejected: they are a useful guardrail for allowed executables and are already covered by tests.
