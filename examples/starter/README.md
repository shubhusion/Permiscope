# Permiscope Starter

A ready-to-use starter project with [Permiscope](https://github.com/shubhusion/Permiscope) governed agent setup for Claude Code.

## What's included

- `package.json` — Permiscope as a dev dependency with demo/init/doctor scripts
- `.claude/settings.json` — Native Claude Code PreToolUse hook wired to Permiscope
- `.permiscope/policy.json` — Shared declarative policy file (one policy for all adapters)

## Setup

```bash
# Install dependencies
npm install

# Run the demo (see Permiscope govern actions)
npm run demo

# Initialize Permiscope hooks in this project
npm run init

# Verify setup
npm run doctor
```

## How it works

1. Claude Code routes `Bash|PowerShell|Write|Edit|Read|WebFetch` calls through `permiscope hook`
2. Permiscope evaluates each action against `.permiscope/policy.json`
3. Safe commands (`echo`, `git status`, `npm test`, etc.) are allowed
4. Sensitive actions (API calls, file writes outside workspace) require approval
5. Every decision is recorded as a signed audit entry

## Next steps

- Read the [getting started guide](../docs/getting-started.md)
- Customize `.permiscope/policy.json` for your project's needs
- Explore other integrations: [HTTP sidecar](../docs/integrations.md), [Python SDK](../python/README.md), [MCP governor](../docs/integrations.md)