# Audit Logging

Permiscope maintains a hash-chained audit log of all actions. Set `PERMISCOPE_AUDIT_SECRET`
to add HMAC signatures; without it the chain detects edits but does not prevent them.

INTENT entries carry an `intentHash` over the pre-redaction request. Because stored
parameters and results are redacted, the hash cannot be recomputed from the stored entry and
`verify` does not attempt to do so. The chain proves ordering and that entries were not edited;
it does not prove which canonical file was opened or what the executed effect was.

## Overview

Every action, regardless of outcome, is logged with:
- Timestamp
- Agent identity
- Action details
- Decision
- Result
- Cryptographic chain link

## Log File Location

```
./logs/audit.log
```

Each line is a JSON object representing one entry.

## Entry Structure

```json
{
  "timestamp": "2026-02-01T10:30:00.000Z",
  "agentId": "devops-agent",
  "action": {
    "actionName": "run_command",
    "parameters": { "command": "git status" }
  },
  "decision": "ALLOW",
  "result": {
    "success": true,
    "output": "On branch main...",
    "dryRun": false
  },
  "previousHash": "a1b2c3d4...",
  "signature": "e5f6g7h8...",
  "sequence": 42,
  "keyId": "v1"
}
```

## Hash Chaining

Each entry includes `previousHash` — the SHA-256 hash of the preceding entry — and a
monotonically increasing `sequence`. The hash itself is unkeyed so that rotating the
HMAC signing key does not invalidate old links; authenticity comes from the signature.

```
Entry 1: sequence=1, previousHash=0...0, hash(entry1) = H1
Entry 2: sequence=2, previousHash=H1,    hash(entry2) = H2
```

A companion `audit.log.head` file records the last sequence and hash, signed with
HMAC when a secret is configured. It is written under the same lock as the append, so
deleting the tail of the log is detected. Modifying any entry or the head record
without the signing key breaks verification. Signing keys can rotate because the
head carries a `keyId` and verification resolves it from the key ring.

## HMAC Signing

When `PERMISCOPE_AUDIT_SECRET` is set:

- Entries are signed with HMAC-SHA256 and carry a `keyId`
- `signature` field contains the MAC
- Verification looks up the secret by `keyId`, so keys can rotate without
  invalidating history: set `PERMISCOPE_AUDIT_KEY_ID` to the new ID and provide
  `PERMISCOPE_AUDIT_KEY_RING` (JSON mapping of key ID → secret) containing both old and new keys

Without a secret, entries are unsigned (development mode).

## Integrity Verification

```bash
npm run audit:verify                 # verifies ./logs/audit.log
npx permiscope verify ./logs/audit.log
```

Exit code is `0` when the chain is valid and `1` otherwise.

```typescript
const logger = new AuditLogger('./logs', false, {
  keyRing: { v1: 'old-secret', v2: 'new-secret' },
});
const result = logger.verifyChain();
```

The CLI and dashboard report hash-chain integrity separately from signature coverage.
Coverage counts verified, unsigned, missing-key, and invalid signatures across records
examined, including the legacy head or segmented manifest and segment heads. A chain
can have intact links without authenticated signatures. If the log is incomplete or
unreadable, these counts may only cover the records reached before the failure.

`AuditLogger.verifyReport()` exposes both results. The legacy `verifyChain()` result and
CLI exit codes retain combined validity. Exit 0 means existing verification checks passed,
1 means a check failed, and 2 means the target could not be resolved. A successful verification
can include unsigned records under permissive logging.

HMAC verification establishes that a record was signed with a matching shared key.
It does not identify which holder of that key created the record. Audit evidence is
limited to actions routed through Permiscope. For retention and restore procedures,
see [Back up and restore segmented evidence](#back-up-and-restore-segmented-evidence).

### Verification Checks

1. **Sequence continuity** — each entry's `sequence` is the expected number
2. **Chain integrity** — each `previousHash` matches the computed hash
3. **Head agreement and signature** — the last sequence and hash match the signed `audit.log.head` (detects tail truncation and head tampering)
4. **Signature validity** — HMAC matches using the key named by `keyId`
5. **Parse validity** — all entries are valid JSON

Legacy logs without sequence numbers or a head file are reported as unverifiable
rather than silently trusted.

## Genesis Block

The first entry has:
```
previousHash: "0000000000000000000000000000000000000000000000000000000000000000"
```

This 64-character zero string is the chain anchor.

## Atomicity

Log writes use `proper-lockfile`:

1. Acquire lock
2. Read last hash
3. Compute new entry
4. Append atomically
5. Release lock

This prevents corruption from concurrent writes.

## Strict Mode

The execution gateway requires the INTENT write to succeed before calling the
executor. A logger that throws or returns `false` from `logWithStatus()` stops the
action with `AUDIT_WRITE_FAILED` and `outcome: "failed_before_execution"`, even
when the logger itself is configured without strict mode. Older custom loggers
that expose only `log()` must throw to signal a failed write.

`PERMISCOPE_STRICT_LOGGING=true` makes logger writes throw on failure for direct
logger callers. The gateway handles RESULT write failures separately, preserving
the execution outcome and returning `evidenceStatus: "failed"`.

## Log Rotation and Segments

Opt into segmented storage (see [ADR-0017](./adr/0017-segmented-audit-log.md)):

```typescript
const logger = new AuditLogger('./logs', false, {
  secret: process.env.PERMISCOPE_AUDIT_SECRET,
  segmented: true,
  maxSegmentEntries: 1000,
});
```

Entries are written to `<dir>/audit/segment-NNNNNN.log` with a signed head per segment and
a signed `manifest.json` naming the active segment. Rotation happens under the same lock
as the append. `firstHash` of each segment anchors to the previous segment's `lastHash`,
so the chain stays continuous. Sequence numbers remain global.

Verify either layout (read-only; this never rewrites a manifest or creates files):

```bash
permiscope verify ./logs/audit.log        # legacy single file
permiscope verify ./logs/audit            # segment directory
```

Recover a segmented manifest left behind by a crash explicitly:

```bash
permiscope audit recover ./logs/audit
```

Recovery takes the writer lock, rereads the manifest, active segment head and entries,
then repairs the manifest only when that validation succeeds. Construction of a normal
writer no longer performs recovery implicitly.

Migrate an existing verified log once:

```bash
permiscope audit migrate ./logs/audit.log ./logs/audit
```

Migration copies the entries into `segment-000001`, signs its head and the manifest, and
leaves the original file untouched. A corrupt segment or manifest fails verification
rather than being skipped.

## Back up and restore segmented evidence

1. Stop every writer to that segment directory, including hook processes when backing
   up hook decisions, and wait for in-flight writes to finish. A storage snapshot can
   replace the copy step only if it captures a consistent, verified point across the
   entire evidence directory.
2. With the key ring loaded from protected storage, run
   `permiscope verify /path/to/audit`. Resolve any verification failure first.
3. Copy the whole directory to a protected backup location, including `manifest.json`,
   every `segment-*.log`, and each matching `segment-*.head`. Exclude transient lock
   and temporary files. Record the snapshot time and verified final sequence in
   protected backup metadata. Keep current and historical signing keys and key IDs in
   a separate secrets store. Verify the backup copy before resuming the writers.
4. Restore into a fresh, isolated directory with restricted permissions. Load the
   historical keys and run `permiscope verify /path/to/restored/audit`. Confirm that
   the final sequence matches the backup metadata. Treat missing or damaged evidence
   as a failed restore and preserve the original backup for investigation.
5. After verification, point the writer configuration at the restored directory and
   resume it with the intended current key. Keep the previous evidence until the
   restored service is confirmed healthy.

Verification is read-only. For a known interrupted write with a stale manifest, run
`permiscope audit recover` against a working copy and verify it again before using it.
Recovery validates the chain and can repair a lagging manifest. Missing segments or
invalid signatures require a valid backup.

## Hook decision log

Native hooks write a separate, segmented log of pre-execution decisions at
`.permiscope/logs/hooks`. It uses the same chain and signature rules described above but
contains `phase: "DECISION"` entries with `hook` metadata instead of INTENT/RESULT pairs.
See [hook decisions](./hook-decisions.md) and [ADR-0026](./adr/0026-hook-decision-records.md).

```bash
permiscope verify .permiscope/logs/hooks
permiscope audit show .permiscope/logs/hooks --limit 20
```

A decision record proves what Permiscope decided; it does not prove the tool's resulting
side effects. Keep it separate from the execution audit log.

## Best Practices

1. **Set PERMISCOPE_AUDIT_SECRET** in production
2. **Enable strict mode** for compliance environments
3. **Verify chain periodically** via cron or startup
4. **Archive logs** before rotation
5. **Protect log files** with filesystem permissions
