# Shared policy files

One declarative policy can govern every Permiscope surface: native hooks, the OpenCode
plugin, the sidecar, `PermiscopeAdapter` and `McpGovernor`
([ADR-0027](./adr/0027-shared-policy-file.md)). It removes the need to duplicate rules in
each host's configuration.

## Discovery

In precedence order:

1. An explicit `policy` object passed in code.
2. An explicit `policyFile` option.
3. `PERMISCOPE_POLICY_FILE`.
4. `.permiscope/policy.json` in the host's project directory.
5. The built-in default policy.

A file named by an option or env var must exist; a missing project file is not an error.
Providing both `policy` and `policyFile` is an error. An invalid file **fails closed**: hooks
return a `POLICY_FILE_INVALID` deny, the OpenCode plugin denies allow/ask decisions,
`permiscope serve` refuses to start, and library constructors throw.

## Format

```json
{
  "$schema": "../docs/policy.schema.json",
  "version": 1,
  "scopes": [
    {
      "id": "run_command:default",
      "mode": "extend",
      "allowedCommands": ["python --version"]
    },
    {
      "actionName": "mcp:delete_all",
      "decision": "BLOCK"
    }
  ]
}
```

`version` must be `1` and `scopes` must contain at least one entry. Unknown keys are rejected:
a typo such as `allowedPath` is an error, not a silently weakened rule. Files larger than
1 MiB are rejected.

## Default scope ids

Scopes with an `id` can be targeted precisely:

| ID | Action | Notes |
|---|---|---|
| `read_file:sensitive` | `read_file` | Approves `.env`, keys and similar files. Uses a code predicate; can be extended, not replaced, from JSON. |
| `run_command:default` | `run_command` | Default executable allowlist and block patterns |
| `write_file:default` | `write_file` | Writes under workspace/temp |
| `read_file:default` | `read_file` | General reads under workspace/temp |
| `host_capability:default` | `host_capability` | Skills, subagents and search tools |

## `extend` vs `replace`

- **`extend`** (requires `id`): keeps the base scope's decision and code predicates and
  **appends** the arrays you provide, deduplicated. Use this to add a command, path, block
  pattern or role without copying the defaults:

  ```json
  { "id": "run_command:default", "mode": "extend", "allowedCommands": ["python --version"] }
  ```

  `extend` cannot change `decision` or `actionName`.

- **`replace`** (requires `id`): substitutes a whole declarative scope. `decision` is
  required. Predicate-based scopes (`read_file:sensitive`) cannot be replaced from JSON —
  use `extend` or `definePolicy()` in code. `replace` cannot change `actionName` either;
  define a new scope or use a code-defined policy when an action needs a different name.
  The loader warns when a replacement drops existing guardrails, because an omitted
  allowlist or path list changes the policy.

- **New scope** (no `id`): requires `actionName` and `decision`. It is appended. New `ALLOW`
  scopes cannot loosen an existing scope's guardrails; the most restrictive decision wins.
  Use `replace` by id to change an existing rule.

## Paths and validation

Relative entries in `allowedPaths` resolve against the **project root** (the directory where
the host runs), not the policy file's directory. They are converted to absolute paths at
load time so later cwd changes cannot alter containment. An explicitly empty
`allowedCommands` list denies every command. Omitting it on a declarative `ALLOW` scope
that can match `run_command` — exactly or through a suffix wildcard such as `run_*` or
`*` — fails validation unless the scope sets `"allowUnrestrictedCommands": true`. The
same opt-in is required when `mode: "replace"` drops an existing `allowedCommands`
guardrail. The invariant is checked after all file scopes are merged, so renaming scopes
cannot sidestep it; `replace` and `extend` both refuse to change `actionName`, and
code-defined base scopes that were not created or replaced by the file are exempt. See
[ADR-0031](./adr/0031-explicit-unrestricted-commands.md) and
[ADR-0053](./adr/0053-policy-replace-and-unrestricted-command-invariant.md).

Command allowlist entries are parsed without a shell and block patterns are checked
conservatively when the file is loaded: nested quantifiers, alternation inside a quantified
group, non-capturing groups and backreferences are rejected. Invalid entries fail before any
action is evaluated.

## What JSON cannot express

`when`, `guard`, `validator` and `postconditions` are functions and cannot be represented in
JSON. The loader rejects those keys with a clear error. If you need predicates or
post-execution checks, keep using `definePolicy()` or pass a `policy` object directly:

```typescript
import { definePolicy } from 'permiscope';

const policy = definePolicy()
  .scope('read_file')
    .requireApproval()
    .when((action) => String(action.parameters.path).includes('.env'))
  .done()
  .build();
```

## CLI

```bash
permiscope policy show       # effective source, scopes and warnings
permiscope policy validate   # exits 1 on an invalid file
```

`policy show` is the fastest way to confirm which file a host found and why a rule did not
take effect.

## Security notes

- Treat the policy file as trusted configuration. Anyone who can edit it can widen the
  policy; protect it with the same care as host permission files.
- Hooks are cooperative governance, not a sandbox ([ADR-0001](./adr/0001-cooperative-governance-boundary.md)).
- Overriding a default scope changes decisions for every surface that reads the shared file,
  not just one host.
