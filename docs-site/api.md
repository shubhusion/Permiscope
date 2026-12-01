# API Reference

The Permiscope TypeScript API is documented with TypeDoc.

## Generated Reference

The full API reference is generated from TypeScript source and published at:

- **Live:** https://shubhusion.github.io/Permiscope/api/
- **Local:** `npm run docs:api` generates to `web/public/api/`

## Primary Exports

| Export | Description |
|--------|-------------|
| `PermiscopeAdapter` | Primary integration — governed execution |
| `McpGovernor` | MCP tool-call governor |
| `ExecutionGateway` | Central execution orchestrator |
| `PolicyEngine` | Policy evaluation engine |
| `AuditLogger` | Signed audit chain logger |
| `createSidecar` / `startSidecar` | HTTP governance sidecar |
| `defaultPolicy` | Built-in safe command allowlist |

## Installation

```bash
npm install permiscope@latest
# or: pip install permiscope (Python)
```

## Quick Example

```typescript
import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();
const result = await gate.act('run_command', {
  command: 'echo hello',
});
```

## Python SDK

```python
from permiscope import Permiscope

scope = Permiscope(token="dev-token")
decision = scope.decide("run_command", {"command": "echo hello"})
```
