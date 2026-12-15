# Framework Integrations

Permiscope is designed as a **framework-agnostic trust layer**. It does not create agents itself; instead, it provides a secure gateway to govern the actions of **any** autonomous system.

## Choose a runtime

The table describes this checkout. Public npm commands use 2.2.2. Execution evidence refers to
actions invoked through the gateway. Enable HMAC signing with an audit key.

| Runtime | What it governs | Human approval | Evidence and verification |
| --- | --- | --- | --- |
| TypeScript adapter or gateway | Calls routed through `act()`, `wrap()` or `run()` | Configured approver, or the gateway's approval wait with a shared approval store | INTENT and RESULT. Run `permiscope verify` on the configured audit store. |
| HTTP sidecar and Python SDK | Calls submitted to `/v1/execute`; `/v1/decide` previews policy | The stock `permiscope serve` runtime declines new requests that require interactive approval. An embedded sidecar can supply an approver. | INTENT and RESULT on the sidecar host. Verify on that host or use a copy of its evidence. |
| MCP governor | MCP tools invoked through the wrapped client | Uses the gateway configured for the wrapper | INTENT and RESULT for mediated tool calls. Verify the gateway's audit store. |
| Claude Code, Cursor and Codex hooks | Tool events mapped from the installed host hook | Host-specific prompt or denial. See the [hook decision table](./hooks.md#shared-rules). | Decision records, with no execution result. Verify `.permiscope/logs/hooks`. |
| OpenCode plugin | Mapped OpenCode permission events | Deny by default on approval-required actions. Ask and passthrough delegate to host permissions. | Decision records. Verify `.permiscope/logs/hooks`. |
| Kilo Code guidance | Advisory rules in the project | Host-managed | Permiscope writes no audit evidence for advisory rules. |

See the [trust boundary](./limitations.md) and the [hook log signing guide](./hook-decisions.md#signing).

## Integration Philosophy

1.  **Lightweight Interception**: Don't rewrite your agent. Simply wrap the point where it interacts with the real world (files, commands, APIs).
2.  **Flexible Patterns**: Use `PermiscopeAdapter.act()` for centralized loops, or `wrap()`/`withPermiscope()` for functional integration.
3.  **Audit First**: Even in non-agent scripts, Permiscope records a hash-chained audit trail.
    Configure HMAC signing for tamper evidence; it is not tamper-proof against file access.

---

## 🔗 LangChain

LangChain agents use "Tools" to interact with environments. You can wrap any Tool's executor function with Permiscope.

### Example

Install the example dependencies from `examples/integrations/package.json`, then:

```typescript
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { withPermiscope } from 'permiscope';

export const safeSearch = tool(
  withPermiscope('call_api', async ({ query }: { query: string }) => webSearch(query)),
  {
    name: 'safe_search',
    description: 'Search the web through Permiscope policy.',
    schema: z.object({ query: z.string() }),
  },
);
```
See [examples/integrations/langchain.ts](../examples/integrations/langchain.ts) for a runnable implementation.
See the [worked LangChain guide](./langchain-example.md) for a complete allow and deny walkthrough.

---

## 🤖 CrewAI

In multi-agent systems, you can route every task through Permiscope while preserving the identity of the specific agent performing the action.

### Example

`act()` accepts an action name and parameters. Pass identity through the adapter's
`defaultAgentId` or a configured `principalProvider`, not as a third argument:

```typescript
import { PermiscopeAdapter } from 'permiscope';

const permiscope = new PermiscopeAdapter({ defaultAgentId: 'agent-001' });

// Inside your execution loop
const result = await permiscope.act(task.action, task.params);
```
See [examples/integrations/crewai.ts](../examples/integrations/crewai.ts) for a multi-agent pattern.

---

## 🔁 Custom Agent Loops

If you have a bespoke `while(true)` agent cycle, use Permiscope as the single exit point for all side effects.

### Example
```typescript
for (const step of plan) {
  // Wrap and govern the step
  const result = await permiscope.act(step.action, step.params);
}
```
See [examples/integrations/custom-loop.ts](../examples/integrations/custom-loop.ts).

---

## ⚙️ Workflow Runners & Automations

Permiscope is not limited to "agents." Use it to govern CI/CD bots, internal scripts, or any automated process where auditability and human-in-the-loop are required.

### Example
```typescript
const safeDeploy = withPermiscope('deploy', async (params) => {
  // Deployment logic
});

await safeDeploy({ env: 'production' }); // Triggers approval workflow
```
See [examples/integrations/workflow-runner.ts](../examples/integrations/workflow-runner.ts).

---

## Read structured TypeScript execution outcomes

Use `actWithResult()` for a built-in action or `wrapWithResult()` for your own executor.
The legacy `act()` and `wrap()` methods still return output on success and throw on failure.

```typescript
const result = await permiscope.actWithResult('run_command', { command: 'echo hello' });

if (result.outcome === 'execution_uncertain' || result.evidenceStatus === 'failed') {
  console.error('Inspect execution and evidence before retrying', {
    operationId: result.operationId,
    outcome: result.outcome,
    evidenceStatus: result.evidenceStatus,
  });
} else if (!result.success) {
  console.error(result.decision, result.reasonCode);
} else {
  console.log(result.output);
}
```

- **`failed_before_execution`** means the executor did not run. Address the denial, approval requirement, or other reported cause before resubmitting.
- **`completed`** means execution finished. Check `success` and `compensated` for postconditions and compensation, and don’t replay a completed action just to repair missing evidence.
- **`execution_uncertain`** means an executor threw and may already have committed effects. Inspect the destination before deciding whether to retry.
- **`evidenceStatus: "failed"`** means the RESULT write failed independently of execution. When present, `operationId` matches the audit entries' `intentHash`. Use it to locate the INTENT and any RESULT, then [verify the audit store](./audit-logging.md#integrity-verification).
- **INTENT write failures** still reject with `code: "AUDIT_WRITE_FAILED"` and `outcome: "failed_before_execution"`. Shadow blocks return `decision: "SHADOW_BLOCK"` with a synthetic output and no execution outcome.

## Language-Agnostic Sidecar

For agent stacks that are not Node.js, run Permiscope as a loopback HTTP service.
It requires a bearer token, binds to `127.0.0.1` by default, validates JSON bodies
with zod, caps request size at 64 KB, and never waits for interactive approval.

```bash
PERMISCOPE_SIDECAR_TOKEN=dev-token PERMISCOPE_AUDIT_SECRET=dev-signing-key npx permiscope@2.2.2 serve
# optional: PERMISCOPE_SIDECAR_HOST / PERMISCOPE_SIDECAR_PORT
```

Endpoints (all except `/health` require `Authorization: Bearer <token>`):

| Endpoint | Body | Response |
|---|---|---|
| `POST /v1/decide` | `{ actionName, parameters?, reason? }` | `{ decision }` |
| `POST /v1/execute` | `{ actionName, parameters?, reason? }` | `{ decision, success, output?, error? }` |
| `GET /health` | — | `{ status: "ok" }` |

`POST /v1/execute` accepts an optional `Idempotency-Key` header. Keys are scoped to the
authenticated principal and bound to a canonical fingerprint of the action name,
parameters and reason. A retry with the same key and fingerprint replays the stored
result with `replayed: true` instead of executing again. Only results with committed
side effects are cached; pre-execution blocks (for example `APPROVAL_NOT_GRANTED` or
`BUDGET_EXCEEDED` with `sideEffects: "none"`) are not cached, so retrying the same key
after approval or budget changes can execute. Reusing a key for different
request contents returns HTTP `409` with code `IDEMPOTENCY_KEY_REUSE`. The cache is
bounded (1000 completed entries and 1000 pending operations by default); when pending
work is full, new keys return HTTP `503` with code `IDEMPOTENCY_CAPACITY`, while an
existing matching pending request still coalesces. Configure it with `idempotencyCache`,
`maxIdempotencyEntries` or `idempotencyTtlMs`.

The replay cache is in-memory. Restart-safe replay requires durable storage in front of
the sidecar; a process restart or cache eviction loses the replay guarantee.

`/v1/execute` results now separate what happened to the action from what happened to its
evidence:

| Field | Values | Meaning |
|---|---|---|
| `operationId` | intent hash | Identifies one attempt; preserved on cached replay. |
| `outcome` | `completed`, `failed_before_execution`, `execution_uncertain` | Action status. |
| `evidenceStatus` | `recorded`, `failed` | Whether the RESULT audit entry was written. |
| `errorCode` | e.g. `AUDIT_WRITE_FAILED` | Sanitized machine-readable code. |

A successful execution whose RESULT write fails returns HTTP `200` with
`outcome: "completed"`, `evidenceStatus: "failed"` and `errorCode: "AUDIT_WRITE_FAILED"`.
An INTENT write failure blocks execution and returns HTTP `500` with
`outcome: "failed_before_execution"`. A custom executor that throws after it may have
committed effects reports `outcome: "execution_uncertain"`.

Both endpoints share the same path: principal verification (when a provider is configured),
role-gated scopes, approval cache and budget consumption. `/v1/decide` is a preview — it
never executes or waits for approval, and a `REQUIRE_APPROVAL` decision is reported as-is.
A decide call still records one budget attempt so policies cannot be probed for free,
but it does not consume an execution — only actions that actually run do.

The TypeScript adapter exposes the same controls as `AdapterConfig`: `budget`,
`budgetStore` and `budgetTracker`. To share budgets across sidecar or
adapter processes on the same machine, pass a `FileBudgetStore` as `budgetStore` (and configure
`gatewayOptions.budget` or the adapter's `budget`). Cross-host deployments can supply any
`BudgetStore` implementation with atomic `compareAndSet`.

Python clients need no third-party packages - see [python/README.md](../python/README.md).
`Permiscope.execute(..., idempotency_key="...")` sends the `Idempotency-Key` header.
Non-loopback binding is refused unless the sidecar is created programmatically with
`allowRemote: true`, and should only be done behind TLS with a strong token.

---

## MCP tool calls

`McpGovernor` decorates an MCP client-like object and routes every `tools/call`
through the gateway. Tool names are mapped to actions as `mcp:<toolName>`, so a
policy scope can govern a single tool or all tools with `mcp:*`.

```typescript
import { McpGovernor, defaultMcpPolicy } from 'permiscope';

const governor = new McpGovernor({
  client: mcpClient,           // { listTools?, callTool }
  policy: defaultMcpPolicy(),  // all tools require approval by default
  principalId: 'agent-001',
});

const result = await governor.callTool('read_file', { path: 'config.json' });
if (result.isError) console.error(result.content[0].text);
```

The default policy requires approval for every tool; override with specific scopes
(`mcp:read_file`) or a broader wildcard (`mcp:*`). Results follow MCP's shape
(`content`, `isError`) and include the decision and reason code. Governed calls are
written to the audit chain like any other action.

---

## Best Practices

-   **Intercept Early**: Wrap tool definitions directly so the agent doesn't even "see" raw execution results for blocked actions.
-   **Identify Callers**: Supply a `principalProvider` in the adapter config. Caller-provided `agentId` values are not trusted for approval identity.
-   **Handle Exceptions**: Always wrap calls in `try/catch`. A `BLOCK` or `REJECTED` decision will throw an error, which your agent should handle as "Action failed due to policy."
-   **Fail Closed**: Ensure your agent defaults to a safe state if Permiscope blocks an action.
