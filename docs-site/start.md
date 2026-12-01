# Getting Started

Start here to go from zero to one governed action in a few minutes.

## 1. Try the Demo (60 seconds)

```bash
npx permiscope@latest --demo
```

Expected output:
```text
✔ ALLOWED: echo "Hello World"  -> "Hello World"
🛡️ BLOCKED BY POLICY: rm -rf /
```

## 2. Install Permiscope

```bash
npm install permiscope@latest
# or: pnpm add permiscope@latest
# or: yarn add permiscope@latest
# or: bun add permiscope@latest
```

## 3. Govern One Action

```typescript
import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();

const result = await gate.act('run_command', {
  command: 'echo hello',
});
// -> "hello"
```

## 4. Choose Your Integration

| Your situation | Next read |
|---|---|
| TypeScript agent loop | [Integrations](./integrations.md) |
| Claude Code / Cursor / Codex / OpenCode | [Hosts](./hosts.md) |
| Python agent | [Python SDK](https://github.com/shubhusion/Permiscope/blob/main/python/README.md) |
| HTTP sidecar | [Integrations](./integrations.md) |
| MCP tools | [Integrations](./integrations.md) |

## Need Help?

- [Troubleshooting](https://github.com/shubhusion/Permiscope/blob/main/README.md#troubleshooting)
- [GitHub Discussions](https://github.com/shubhusion/Permiscope/discussions)
- [File a bug report](https://github.com/shubhusion/Permiscope/issues/new?template=bug_report.md)
