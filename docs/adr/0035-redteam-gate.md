# 35. Reproducible red-team gate

- Status: Accepted
- Date: 2026-11-30

## Context

The landing page and README presented `56/56` as evidence of security, but the corpus only compared hand-authored expected decisions from `PolicyEngine.evaluate()`. It never executed actions, exercised approvals or used generated adversarial inputs. ADR-0019 already records that a green `36/36` corpus missed six real bypasses. Comparable open-source guardrail projects publish attack success rate (ASR) and false-positive rate (FPR), which say what the corpus actually covers in both directions.

## Decision

- Extend `EvalCase` with optional declarative `scopes` and `roles` so scope-precedence cases can live in the same versioned corpus. This closes issue #137 and raises the corpus to v1.2.0 (62 cases).
- Run `npm run redteam` in CI after `npm run eval`. Report the fraction of expected
  BLOCK cases that blocked, the fraction of expected ALLOW cases with any non-ALLOW
  verdict, and match counts for expected REQUIRE_APPROVAL cases. Report empty rates as
  unavailable and serialize them as null in `reports/redteam.json` (schema version 2).
  Any unexpected decision fails the gate.
- Keep the metric description honest: it is a deterministic decision-regression gate, not proof against real hosts or adversarial code. `verifyChain()` and host e2e checks cover different properties.
- Archive the OpenCode A/B/C study's written results and provide a replay procedure; raw transcripts were kept in a temporary directory and were not retained.

## Consequences

- A policy change that blocks a benign command or allows a must-block command fails CI with explicit block and benign-friction counts.
- The corpus now covers scope precedence, including wildcard, role and guardrail interactions.
- The report is a build artefact, not committed source; it is regenerated on every CI run.
- The A/B/C study remains reproducible only as a procedure, not from archived transcripts. Docs say so explicitly.

## Alternatives

- **Keep reporting only the pass count** — rejected: it hides false positives and was previously blind to real bypasses.
- **Generate random attacks at test time** — deferred: non-deterministic gates are hard to diagnose in CI.
- **Require a third-party security audit before any claim** — out of scope for an alpha OSS project; the gate is a floor, not a certificate.
