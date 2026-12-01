# Policies

Permiscope uses typed scopes to define decisions (`ALLOW`, `BLOCK`, `REQUIRE_APPROVAL`) for actions.

## Default Policy

The default policy allows only a small set of safe commands:

```
echo, pwd, git status, git diff, git log, git show, git rev-parse, npm test
```

Everything else is blocked or requires approval.

## Shared Policy File

Create `.permiscope/policy.json` to share one policy across all adapters:

```json
{
  "version": 1,
  "scopes": [
    {
      "id": "run_command:default",
      "mode": "extend",
      "allowedCommands": ["python --version"]
    }
  ]
}
```

## Scope Decisions

| Decision | Meaning |
|----------|---------|
| `ALLOW` | Action proceeds without intervention |
| `BLOCK` | Action is denied |
| `REQUIRE_APPROVAL` | Action pauses for human approval |

## Command Allowlist

Commands are parsed into argv and matched against an executable allowlist. Operators, substitution, and interpreters fail closed.
