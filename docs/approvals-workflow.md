# Approvals Workflow

Permiscope supports human-in-the-loop approval for sensitive actions.

## Overview

When a policy scope specifies `REQUIRE_APPROVAL`, the action is paused until a human approves or rejects it.

## Approval Lifecycle

![Approval lifecycle](./assets/approval-lifecycle.svg)

A cached approval can skip the wait once: it is claimed by the governed action it
authorized. The gateway is the only owner of the claim and checks the boolean result, so
two waiters on one grant produce exactly one execution. Both rejection and expiry (or a
gateway timeout with no TTY) end in a fail-closed `BLOCK`. Pending requests expire too,
so stale queue entries cannot be approved later. Decided and consumed requests are kept
until their TTL so a second reviewer receives `already_decided` instead of a silent
success.

## Approval Request Structure

```typescript
interface ApprovalRequest {
  id: string;              // Unique request ID (UUID for new records)
  key?: string;            // Stable action key for matching and deduplication
  agentId: string;
  actionName: string;
  params: Record<string, any>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CONSUMED';
  timestamp: string;       // ISO format
  expiresAt?: string;      // TTL expiration
}
```

Legacy `approvals.json` entries whose `id` encoded the action key are still readable;
the key is derived from the stored principal, action and canonical parameters while the
existing ID is preserved. New requests get a distinct ID, so a dashboard decision is
recorded against one request rather than an action shape.

## Approval Key Generation

Keys are deterministic and based on:
- **Authenticated principal ID** — provided by the host via `principalProvider`, never the caller-controlled `agentId` on the action
- Action name
- Parameters (using `fast-json-stable-stringify`)

This ensures the same action from the same principal produces the same key. A caller
claiming another agent's ID cannot reuse that principal's approval.

## CLI Polling

When running in CLI mode, Permiscope polls the approval cache:

```
🔔 [agent-001] wants to run_command: {"command":"rm -rf /tmp/*"}
Do you approve this action? (y/n)

[Polling for approval... Check dashboard at http://127.0.0.1:3000]
```

The CLI waits for:
1. Direct console input (`y`/`n`) when stdin is a TTY
2. Dashboard approval (polled every 500 ms by default)

If stdin is not a TTY, no prompt is opened. The gateway waits only until
`approvalTimeoutMs` (30 s by default) and then **fails closed**. `gateway.close()`
cancels any in-flight wait immediately. An injected `approver` callback replaces both
the prompt and the polling path.

## Dashboard Approval

The web dashboard allows managing approvals remotely:

1. Navigate to `http://127.0.0.1:3000`
2. View pending approvals
3. Click Approve or Reject
4. The waiting action claims the grant and proceeds; a concurrent waiter fails closed

## Cache Behavior

| Behavior | Description |
|----------|-------------|
| **Auto-expiration** | Pending, decided and consumed requests all expire after TTL (default: 1 hour) |
| **Reuse** | Approvals are single-use: one grant authorizes one governed action ([ADR-0022](./adr/0022-single-use-approvals.md), [ADR-0037](./adr/0037-approval-claims-and-execution-outcomes.md)) |
| **Atomic claim** | `takeApprovalById()` checks status and expiry under the same lock as the `APPROVED -> CONSUMED` transition |
| **Deduplication** | A live `PENDING` or unclaimed `APPROVED` request is reused for the same stable action key |
| **No pre-approval** | `approve()` only works on an existing `PENDING` request |
| **Corrupt cache** | Parsed as empty (fail closed), never treated as allow-all |
| **Persistence** | Saved to `data/approvals.json` |

## TTL Configuration

```typescript
const cache = new ApprovalCache('./data', 30 * 60 * 1000); // 30 min
```

## Concurrency Safety

- File locking via `proper-lockfile`
- One lock is held across the entire read-modify-write operation, not separately
  around load and save
- Lookup, reuse, decision and claim each happen under a single lock
- Prevents lost updates between CLI and Dashboard and prevents two waiters from
  spending the same grant

## Best Practices

1. **Use short TTLs** for sensitive actions
2. **Require re-approval** for destructive operations
3. **Monitor pending approvals** in Dashboard
4. **Set DASHBOARD_TOKEN** to prevent unauthorized approvals
