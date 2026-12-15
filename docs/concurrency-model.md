# Concurrency Model

Permiscope is designed for concurrent access by multiple agents and approval sources.

## Overview

File-based persistence with locking ensures data integrity across:

- Multiple agent processes
- CLI and Dashboard simultaneous access
- Concurrent approval requests

## File Locking Strategy

Permiscope uses [`proper-lockfile`](https://www.npmjs.com/package/proper-lockfile) for atomic file operations.

### Lock Points

| File | Operations | Lock Type |
|------|------------|-----------|
| `data/approvals.json` | read, write, decide, claim | Exclusive |
| `logs/audit.log` | append, head write | Exclusive |
| `logs/audit/manifest.json` | append, rotation, explicit recovery | Exclusive |

### Lock Configuration

```typescript
await lockfile.lock(filePath, { retries: 3 });
```

- **Retries**: 3 attempts before failure
- **Type**: Exclusive (no concurrent access)
- **Scope**: Per-file

## Async Flows

All I/O operations are asynchronous:

```typescript
// ApprovalCache
async requestApproval(...): Promise<string> // request ID
async decideApproval(id, status): Promise<'applied' | 'missing' | 'expired' | 'already_decided'>
async takeApprovalById(id): Promise<boolean>
async takeApprovalByKey(agentId, actionName, params): Promise<boolean>

// AuditLogger
async log(entry): Promise<void>
async logWithStatus(entry): Promise<boolean>
async recover(): Promise<void> // explicit; takes the writer lock
```

## Race Condition Prevention

### Scenario: Concurrent Waiter Claims

```
Process A: requestApproval(key) -> request r1 (PENDING)
Process B: requestApproval(key) -> reuses r1 (PENDING)
Dashboard: decideApproval(r1, APPROVED) -> applied
Process A: takeApprovalByKey(key) -> true  (APPROVED -> CONSUMED)
Process B: takeApprovalByKey(key) -> false (already consumed)
```

Exactly one process executes; the other returns a fail-closed `BLOCK`. This works because:

1. Lookup, reuse, decision and claim each acquire the lock before a fresh read.
2. `APPROVED -> CONSUMED` is one transition inside that lock.
3. Terminal rows stay until expiry, so a late reviewer gets `already_decided` instead of
   reviving a spent grant.

### Scenario: Dashboard Decision Race

```
Reviewer A: decideApproval(r1, APPROVED) -> applied
Reviewer B: decideApproval(r1, REJECTED) -> already_decided (HTTP 409)
```

The second decision never overwrites the first, and both reviewers receive a distinct
outcome.

### Scenario: Concurrent Log Writes

```
Agent 1: log(entry1)
  -> acquire lock
  -> read last hash
  -> compute new hash
  -> append
  -> release lock

Agent 2: log(entry2)
  -> waits for lock
  -> acquires lock
  -> reads updated last hash
  -> compute new hash
  -> append
  -> release lock
```

Hash chain remains consistent.

### Scenario: Read-only Verification During Appends

`verify` and `audit show` construct a read-only logger. They never create a log file,
directory or manifest, and they never rewrite a stale manifest. Verification can race an
append, but it cannot change evidence. `audit recover` is the only repair path: it takes
the writer lock, validates the manifest signature and candidate chain, and writes only a
manifest that lags a valid chain.

## Potential Issues

| Issue | Mitigation |
|-------|------------|
| Lock timeout | Retry logic with exponential backoff |
| Stale lock | `proper-lockfile` has stale detection |
| Deadlock | Single lock per file, no cross-file locking |
| High contention | Lock held briefly; computation happens outside locks where safe |
| Manifest crash window | Explicit `audit recover` under lock; construction never repairs |
| Duplicate idempotency keys | Fingerprint-bound replay cache for committed results; 409 on mismatch and 503 at capacity; pre-execution blocks are not cached |

## Performance Considerations

- **Lock duration**: Read-modify-write stays inside the lock; hashing and validation stay
  outside it where possible.
- **File size**: Large logs may cause slow reads within locks.
- **Contention**: High-volume agents may experience delays.

## Best Practices

1. **Keep log files reasonably sized** - Rotate periodically
2. **Use TTL for approvals** - Reduces cache file size
3. **Monitor lock wait times** - May indicate contention
4. **Run one dashboard writer per approval file** - Atomic decisions make review safe,
   but the approval store is still local to one machine

## Not Supported

- **Distributed locking** - File locks are per-machine
- **Database storage** - Extension point, not implemented
- **Cross-machine coordination** - Requires external service
- **Durable idempotency replay** - The cache is in-memory; put durable storage in front
  of the sidecar if replay must survive a restart
