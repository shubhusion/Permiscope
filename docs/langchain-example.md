# Govern a LangChain tool call

Wrap a LangChain tool's executor with `PermiscopeAdapter.wrap()` so the policy
decision happens before the executor runs. Permiscope provides cooperative governance.
Code that calls the underlying executor or other system APIs directly remains outside
that boundary. Use OS isolation when you need a sandbox.

## Install

In a new directory with Node.js 24 or newer, install these dependencies:

```bash
npm init -y
npm install --save-exact permiscope@2.2.0 @langchain/core@1.5.1 zod@4.6.7
```

## Wrap and invoke the tool

Save this as `demo.mts`. The example uses synthetic data and invokes the tool directly
so you can see both outcomes without an LLM or API key.

```typescript
import { strict as assert } from 'node:assert';
import { tool } from '@langchain/core/tools';
import { PermiscopeAdapter } from 'permiscope';
import { z } from 'zod';

const adapter = new PermiscopeAdapter({
  policy: {
    scopes: [
      {
        actionName: 'lookup_document',
        decision: 'ALLOW',
        guard: (action) => action.parameters.id === 'handbook',
      },
    ],
  },
});

let executions = 0;
const lookupDocument = tool(
  adapter.wrap('lookup_document', async () => {
    executions += 1;
    return 'Example handbook';
  }),
  {
    name: 'lookup_document',
    description: 'Read an approved document by ID.',
    schema: z.object({ id: z.string() }),
  },
);

console.log(await lookupDocument.invoke({ id: 'handbook' }));

await assert.rejects(
  () => lookupDocument.invoke({ id: 'internal-notes' }),
  /Permiscope Blocked Action: BLOCK \(GUARD_FAILED\)/,
);
assert.equal(executions, 1);
console.log('Blocked internal-notes before execution.');
```

Run it with:

```bash
node demo.mts
```

The first call prints `Example handbook`. The second rejects with Permiscope's
policy error and reason code `GUARD_FAILED`. The counter confirms the blocked call
did not run the executor. In an agent loop, handle the rejection at the tool boundary
or use the framework's tool-error handling so the agent receives a failure. Give the
agent a brief, safe explanation and require a policy-approved alternative for any
subsequent tool call.

LangChain's schema checks the shape of the arguments. The adapter evaluates the
action and its arguments against the [policy engine](./policy-engine.md) before the
wrapped function runs. See [integrations](./integrations.md) for other frameworks and
[audit logging](./audit-logging.md) for signing and evidence configuration.
