# Install

## Requirements

- Node.js 24+ and npm 10+

## Install

```bash
npm install permiscope@latest
```

## Initialize Hooks

```bash
npx permiscope@latest init --host=claude --yes
npx permiscope@latest doctor
```

## Supported Hosts

| Host | Config file | Command |
|------|-------------|---------|
| Claude Code | `.claude/settings.json` | `permiscope hook` |
| Cursor | `.cursor/hooks.json` | `permiscope hook cursor` |
| Codex | `.codex/hooks.json` | `permiscope hook codex` |
| OpenCode | `opencode.json` | `permiscope-opencode-plugin` |

## Verify

```bash
npx permiscope@latest doctor --report
```
