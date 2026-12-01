# Permiscope

Governed side effects for cooperative agents.

Permiscope is a small layer between your agent and the real world. It checks every command, file write and API call against policy, pauses sensitive actions for a human, and records signed evidence of what happened. It is **cooperative governance, not a sandbox**.

## Quick Start

```bash
npm install permiscope@latest
npx permiscope@latest --demo
```

## Documentation

- [Getting Started](./start.md) — First governed action and integration chooser
- [Install](./install.md) — npm, host hooks, `permiscope init`, `permiscope doctor`
- [Hosts](./hosts.md) — Claude Code, Cursor, Codex, OpenCode setup
- [Policies](./policies.md) — Scopes, precedence, shared policy files
- [Integrations](./integrations.md) — TypeScript adapter, HTTP sidecar, MCP governor, Python SDK
- [Evidence](./evidence.md) — Eval corpus, red-team gate, audit chain verification
- [Operate](./operate.md) — Signing keys, dashboard, limitations, troubleshooting
- [Reference](./reference.md) — Generated API reference and ADR index
- [API](./api.md) — Generated TypeDoc reference

## Try the Demo

[Open the live console →](https://shubhusion.github.io/Permiscope/#/console/overview)

## Project

- [GitHub](https://github.com/shubhusion/Permiscope)
- [npm](https://www.npmjs.com/package/permiscope)
- [PyPI](https://pypi.org/project/permiscope/)
- [CHANGELOG](https://github.com/shubhusion/Permiscope/blob/main/CHANGELOG.md)
- [Roadmap](https://github.com/shubhusion/Permiscope/blob/main/ROADMAP.md)
