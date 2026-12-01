# Hosts

Permiscope provides native hooks and plugins for four coding agent hosts.

## Claude Code

Add a `PreToolUse` hook to `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell|Write|Edit|Read|WebFetch",
        "hooks": [
          {
            "type": "command",
            "command": "npx -y permiscope@latest hook",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

## Cursor

Add hooks to `.cursor/hooks.json`:

```json
{
  "version": 1,
  "hooks": {
    "preToolUse": [
      {
        "command": "npx -y permiscope hook cursor",
        "matcher": "Shell|Read|Write|Edit|Delete|Grep|MCP:",
        "failClosed": true
      }
    ]
  }
}
```

## Codex

Add hooks to `.codex/hooks.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|apply_patch|Write|Edit|mcp__.*",
        "hooks": [
          {
            "type": "command",
            "command": "npx -y permiscope hook codex",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

## OpenCode

Install the plugin and configure `opencode.json`:

```bash
npm install permiscope@latest permiscope-opencode-plugin@latest
```

```json
{
  "plugins": [
    {
      "package": "permiscope-opencode-plugin",
      "options": { "approvalMode": "deny" }
    }
  ]
}
```

## Kilo Code (Advisory)

Add Permiscope guidance to `AGENTS.md`:

```text
Before running any shell command, file write, or network request, route it through
Permiscope: use `permiscope run_command "<command>"` or the PermiscopeAdapter in code.
```
