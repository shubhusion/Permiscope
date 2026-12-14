# 47. Engine decisions fail closed: SHADOW_BLOCK is a decision, unknown decisions are rejected

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0006](./0006-two-phase-audit.md), issue #336 (audit remediation)

## Context

`PolicyEngine.evaluateDetailed` handled `ALLOW`, `REQUIRE_APPROVAL` and `BLOCK` in its loop;
a `SHADOW_BLOCK` scope (a valid decision in the type, the JSON schema and the hook mapping)
set `applied` and otherwise fell through to the `ALLOW` initial value — so a staged-rollout
shadow scope executed for real. The constructor validated no decision enum, so a typo'd
decision from a JS caller behaved identically. The same audit found the command parser
flattened newlines into a single argv (hook hosts execute the original string, where newline
separates commands), block-patterns were anchored to the raw argv[0] while allowlist matching
normalized it (`git.exe …` bypass), and nested-shell detection was exact-token only.

## Decision

- The constructor validates every scope's `decision` against
  `ALLOW | BLOCK | REQUIRE_APPROVAL | SHADOW_BLOCK` and throws otherwise.
- `SHADOW_BLOCK` scopes return `SHADOW_BLOCK` immediately (like `BLOCK`, distinct reason);
  any other unexpected value at evaluation time (mutated policy object) returns `BLOCK` /
  `INVALID_DECISION`. The evaluator's fallback is never `ALLOW` by accident.
- `parseCommand` rejects raw newline/CR/NUL/U+2028/U+2029 before parsing.
- Blocked-pattern matching normalizes argv[0] (basename, strip `.exe/.cmd/.bat`) exactly
  like allowlist matching, so anchored `^git …` patterns cannot be bypassed by spelling.
- Nested-shell detection covers bundled short flags (`-lc`, `-xc`), PowerShell parameter
  prefixes (`-enc`, `-file`, …), and interpreter code flags (`python -c`, `node -e`,
  `perl -e`, `ruby -e`, `php -r`). The default allowlist already excluded these executables;
  this hardens policies that allowlist shells/interpreters by prefix.
- Default block patterns gain `npm … -w=` / `-w$` coverage (`-w <ws>` was already blocked).

## Consequences

- Shadow scopes in a policy now actually shadow; gateway `shadowMode` mapping is unchanged.
- Policies with typo'd decisions fail at construction/load instead of silently allowing.
- Multi-line commands are rejected by the parser (fail-closed `GUARDRAIL_COMMAND`), including
  in allowlist entries, which now throw at construction.
- A policy that deliberately allowlists `python -c …` can no longer be expressed; use a
  script file entry instead.

## Alternatives

- **Treat `SHADOW_BLOCK` as `BLOCK` in the engine** — rejected: it erases the distinction the
  gateway, hooks and audit log already record.
- **Warn instead of throwing on invalid decisions** — rejected: a warning in a permission
  path is how the fallthrough happened; construction-time failure matches the existing
  unsafe-regex behaviour.
