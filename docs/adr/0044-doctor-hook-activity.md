# 44. Doctor derives hook activity from the decision log

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0026](./0026-hook-decision-records.md), [ADR-0036](./0036-opt-in-telemetry.md), [ADR-0043](./0043-permiscope-report.md)

## Context

`doctor` checked Node, the package, the policy file, the audit secret and the host config,
but not whether a single hook had ever fired — so an install and a working install looked
identical. Telemetry cannot answer it either: it requires both an opt-in flag and an
operator endpoint (ADR-0036), which is the correct default but leaves the question open
locally.

Issue #328 proposed a separate local counter file next to the telemetry state, updated from
the hook adapters.

## Decision

- Derive the counts from the **existing hook decision log** instead of maintaining a second
  counter file. `readHookActivity(root)` reads the segmented log read-only and aggregates
  total / allowed / blocked / approvals plus first and last timestamps.
- No new write path enters the hook: the recorder already writes the decision record under
  the audit log's lock, so counts inherit its restart and concurrency behaviour, cannot
  drift from the evidence, and a failed counter write can no longer exist as a failure mode.
- Counts are per project (the log the project's hooks write), not per machine.
- `doctor` shows a `hooks` check (`ok` once anything has been governed, `warn` with
  "none yet" otherwise). `doctor --report` adds a `hooks governed:` line with counts and
  dates only — no commands, paths or policy text. `doctor --json` prints the checks plus
  the activity object.
- A missing log is zero activity. A corrupt manifest is reported as "unreadable — run
  verify", never thrown into the diagnostic. Malformed segment lines are skipped by the
  existing reader.
- Nothing is uploaded: doctor performs no network I/O, and telemetry remains opt-in only.

## Consequences

- Doctor answers "did the hooks ever govern anything, and what did they do?" from the same
  evidence `permiscope report` and `permiscope verify` use.
- Installs that predate this change get correct counts immediately, because the log already
  exists.
- Doctor reads the whole log; for very large logs this is O(entries). Acceptable for a
  diagnostic command; segment manifests bound the work to reading, not verifying hashes.

## Alternatives

- **Separate counter file updated by hook adapters** — rejected: a second write path in the
  hook, read-modify-write races between concurrent hook processes, drift from the decision
  log, and per-machine attribution that mixes projects.
- **Leave telemetry as the only counter** — rejected: telemetry is off by default by design
  (ADR-0036), so it cannot answer the question for a normal install.
