# Integrations

Permiscope integrates with multiple runtimes and frameworks.

## TypeScript Adapter

```typescript
import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();
const result = await gate.act('run_command', { command: 'echo hello' });
```

## HTTP Sidecar

```bash
PERMISCOPE_SIDECAR_TOKEN=dev-token npx permiscope serve
```

The sidecar binds to `127.0.0.1:8787` and exposes `/v1/decide` and `/v1/execute`.

## Python SDK

```bash
pip install permiscope
```

```python
from permiscope import Permiscope

scope = Permiscope(token="dev-token")
decision = scope.decide("run_command", {"command": "echo hello"})
```

## MCP Governor

Wrap MCP tool calls with Permiscope governance:

```typescript
import { McpGovernor } from 'permiscope';

const governor = new McpGovernor(mcpClient);
const result = await governor.govern(toolCall);
```

## Framework Examples

- [LangChain](../examples/integrations/langchain.ts)
- [CrewAI](../examples/integrations/crewai.ts)
- [Custom loops](../examples/integrations/custom-loop.ts)
- [Workflow runner](../examples/integrations/workflow-runner.ts)
