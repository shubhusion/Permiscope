# 37. Approval claims, execution outcomes and request-bound idempotency

- Status: Accepted
- Date: 2026-12-02
- Supersedes: [ADR-0022](./0022-single-use-approvals.md) (record retention and claim
  ownership only; single-use and pending expiry remain)
- Relates to: [ADR-0006](./0006-two-phase-audit.md),
  [ADR-0013](./0013-sidecar-contract.md), [ADR-0020](./0020-fail-closed-host-defaults.md)

## Context

A pre-release audit of the approval and execution lifecycle found four gaps that the
existing records did not cover:

- Approval records were keyed by the action shape, so one request ID could represent
  several concurrent waiters. Checking and consuming a grant were separate operations,
  and the dashboard's decision was a read followed by a write. Two waiters could both
  observe `APPROVED` and both execute. Removing the record after consumption also made
  a second reviewer's decision look like a missing request rather than a conflict.
- A RESULT audit write failure was reported as a generic request failure after the side
  effect had already committed. Callers could not distinguish "nothing ran" from "the
  action ran but the evidence is incomplete".
- `Idempotency-Key` replayed a cached result without binding it to the original request
  contents, and unbounded in-flight work had no capacity limit. A key could replay a
  different action, and a burst of distinct keys could grow without bound.
- Constructing an audit logger silently reconciled a stale segmented manifest, so a
  read-only `verify` could modify evidence. The dashboard bound to all interfaces by
  default and shipped a third-party analytics script into the authenticated console.

## Decision

### Approval claims

- Every approval row has a unique request `id`. A stable `key` derived from the
  authenticated principal, action name and canonical parameters is used only for
  matching and deduplication.
- Legacy rows keep their existing `id`; the key is derived from the stored principal,
  action and parameters when no key is present.
- `requestApproval` reuses a live `PENDING` or unclaimed `APPROVED` row for the same key
  and creates a new `PENDING` row only when neither exists.
- Lookup, reuse, decision and claim each happen under one file lock. `takeApprovalById`
  and `takeApprovalByKey` transition `APPROVED` to `CONSUMED` under that lock and return
  whether this caller won the claim.
- The gateway is the single claim owner after `requestApproval`; a waiter that loses the
  claim receives a fail-closed `BLOCK` and does not execute.
- Decided and consumed rows are retained until their TTL. A second decision receives
  `already_decided` rather than silently succeeding or looking missing.

### Execution outcome and evidence

- `GatewayResult` separates the action status from the audit status:
  `outcome` is `completed`, `failed_before_execution` or `execution_uncertain`, while
  `evidenceStatus` is `recorded` or `failed`. `operationId` identifies the attempt and is
  preserved on replay.
- An INTENT write failure blocks execution and returns HTTP `500` with
  `code: "AUDIT_WRITE_FAILED"` and `outcome: "failed_before_execution"`.
- A successful execution whose RESULT write fails returns HTTP `200` with
  `outcome: "completed"`, `evidenceStatus: "failed"` and `code: "AUDIT_WRITE_FAILED"`.
- An executor that throws after it may have committed effects reports
  `outcome: "execution_uncertain"`. Postconditions continue to detect; they do not undo.
- `AuditLogger.log()` keeps its `Promise<void>` contract. `logWithStatus()` reports
  whether the write was recorded in best-effort mode and still throws in strict mode.

### Idempotent retries

- An idempotency key is scoped to the authenticated principal and bound to a canonical
  fingerprint of the action name, parameters and reason.
- A matching retry replays the stored result with `replayed: true`; a key reused for
  different contents returns HTTP `409` with `code: "IDEMPOTENCY_KEY_REUSE"`.
- Only results with committed side effects are stored: `completed` and
  `execution_uncertain` outcomes, including a RESULT evidence failure. Pre-execution
  outcomes (`failed_before_execution`, or `sideEffects: "none"`, including blocks for
  missing approval or exhausted budget) are returned but never cached, so a retry after
  approval or budget changes with the same key can execute.
- Concurrent matching requests coalesce onto one execution. Pending work is bounded; a
  new key beyond the bound returns HTTP `503` with `code: "IDEMPOTENCY_CAPACITY"`.
  Coalesced callers receive `replayed: true` only when the shared result is cacheable.
- The replay cache remains in-memory. Restart-safe replay requires durable storage in
  front of the sidecar.

### Audit recovery and host exposure

- Constructing an `AuditLogger` never rewrites evidence. `readOnly` construction creates
  no directories or files and rejects writes.
- `verify` and `audit show` use read-only loggers.
- `audit recover` takes the writer lock, validates the manifest signature and the full
  candidate chain, and repairs only a manifest that lags a valid chain.
- The dashboard binds `127.0.0.1` by default. A non-loopback bind requires
  `PERMISCOPE_DASHBOARD_ALLOW_REMOTE=true`.
- The authenticated live console loads no third-party scripts, even when the public site
  build has an analytics endpoint configured.

## Consequences

- One human grant authorizes at most one executor invocation, including under concurrent
  waiters.
- Operators can tell whether an action ran from the action status, and whether its
  evidence is complete from `evidenceStatus`; a missing RESULT no longer masquerades as a
  failed request.
- Retries are safe against accidental request changes and cannot exhaust memory with
  unbounded in-flight keys.
- A pre-execution block does not become sticky: once approval or budget permits the
  action, retrying with the same key is a fresh attempt rather than a cached denial.
- A read-only verification cannot change bytes or timestamps in the evidence store.
- Dashboard exposure is loopback-first, and the live console has no third-party network
  dependency.
- Terminal approval rows stay on disk until expiry, so the file is slightly larger than
  under immediate deletion.
- The replay cache is process-local; multi-process sidecars still need a shared store for
  a strict replay guarantee.

## Alternatives

- **Keep action-shaped IDs and delete on consumption** — rejected: a decision cannot be
  attributed to one waiter, and a second reviewer cannot distinguish a conflict from a
  missing request.
- **Consume inside `isApproved`** — rejected: dry runs and polling would spend a grant
  without executing the action.
- **Return an error when the RESULT write fails** — rejected: the side effect already
  committed, so a request failure misstates what happened.
- **Replay by key alone** — rejected: a key typo or reuse could return another action's
  output.
- **Cache every resolved result** — rejected: a pre-execution BLOCK would be replayed
  after the operator grants approval or budget resets, stranding the grant and never
  executing the action.
- **Auto-recover in the constructor** — rejected: verification must not mutate evidence,
  and recovery must be an explicit operator action.
- **Bind the dashboard publicly by default** — rejected: the approval console is a
  control plane, not a public site.
