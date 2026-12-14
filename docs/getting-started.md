# Getting started

This page gets you from zero to one governed action in a few minutes. If you already know
which integration you need, jump to [choose your path](#choose-your-path).

For coding agents, follow the [hook setup flowchart](./hook-coverage.md#from-installation-to-the-first-decision) to confirm that your host records decisions.

## Before you start

- Node.js 24+ and npm 10+
- A project where an agent can call your code (TypeScript/JavaScript, or any language via
  the sidecar)
- No credentials are needed for the demo or the default TypeScript adapter

## 1. See it work (60 seconds)

```bash
npx permiscope@latest --demo
```

Expected outline:

```text
✔ ALLOWED: echo "Hello World"  -> "Hello World"
🛡️ BLOCKED BY POLICY: rm -rf /
```

You may see a local warning that `PERMISCOPE_AUDIT_SECRET` is not set. That is expected for
a demo; hosts require a secret in production ([security configuration](../README.md#security-configuration)).

For a preconfigured Claude Code project, follow the [Permiscope starter](../examples/starter/README.md).

## 2. Govern one action in your code

```bash
npm install permiscope@latest
# or: pnpm add permiscope@latest
# or: yarn add permiscope@latest
# or: bun add permiscope@latest
```

```typescript
import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();

const result = await gate.act('run_command', {
  command: 'echo hello',
});
// -> "hello"
```

Now try `npm test` (allowed) and `rm -r -f /` (blocked). The default policy allows only
`echo`, `pwd`, `git status`, `git diff`, `git log`, `git show`, `git rev-parse` and
`npm test`, and confines file actions to the workspace and temp directory.

**What just happened:** the gateway evaluated the action, wrote a signed INTENT record
before execution, ran the command as argv without a shell, then wrote a RESULT record.
See [the execution gateway](./execution-gateway.md) and [audit logging](./audit-logging.md).

### Or let your agent do it

Copy this into Claude Code, Cursor, Codex or OpenCode. It installs the package, detects the host,
writes the matching hook config, runs the demo, and leaves changes uncommitted:

```text
Install permiscope in this project as a pinned (exact) dev dependency — e.g. "npm install --save-dev --save-exact permiscope" or the equivalent for this project's package manager — so the hooks below run the local copy and never download code inside a tool call. Detect which coding agent host this workspace uses by checking for .claude/, .cursor/, .codex/, .opencode/ or opencode.json. Write the matching config below into that host's config file. If the file exists, merge the Permiscope entry and keep every other hook. Do not commit anything. Then run "npx permiscope --demo" and summarize the allowed and blocked actions. Ask before changing files outside the host config directory or package.json.

Claude Code (.claude/settings.json):
{"hooks":{"PreToolUse":[{"matcher":"Bash|PowerShell|Write|Edit|Read|NotebookEdit|NotebookRead|Glob|Grep|WebFetch","hooks":[{"type":"command","command":"npx","args":["--no-install","permiscope","hook"],"timeout":30}]}]}}

Cursor (.cursor/hooks.json):
{"version":1,"hooks":{"beforeShellExecution":[{"command":"npx --no-install permiscope hook cursor","timeout":30,"failClosed":true}],"beforeReadFile":[{"command":"npx --no-install permiscope hook cursor","failClosed":true}],"beforeMCPExecution":[{"command":"npx --no-install permiscope hook cursor","failClosed":true}],"preToolUse":[{"command":"npx --no-install permiscope hook cursor","matcher":"Shell|Read|Write|Edit|Delete|Grep|MCP:","failClosed":true}]}}

Codex (.codex/hooks.json):
{"hooks":{"PreToolUse":[{"matcher":"Bash|apply_patch|Write|Edit|mcp__.*","hooks":[{"type":"command","command":"npx --no-install permiscope hook codex","timeout":30,"statusMessage":"Checking Permiscope policy"}]}],"PermissionRequest":[{"matcher":"Bash|apply_patch|Write|Edit","hooks":[{"type":"command","command":"npx --no-install permiscope hook codex"}]}]}}

OpenCode (permiscope-opencode-plugin + opencode.json):
Install permiscope and permiscope-opencode-plugin in this project as pinned (exact) dev dependencies — e.g. "npm install --save-dev --save-exact permiscope permiscope-opencode-plugin". The plugin is a separate npm package and imports only the public permiscope API, so no repository checkout is needed. If the plugin is not published yet, build it with "npm run build:opencode" from a Permiscope checkout and copy plugins/opencode into .opencode/plugins/permiscope. Then write this opencode.json:
{"plugins":[{"package":"permiscope-opencode-plugin","options":{"approvalMode":"deny"}}]}
See https://github.com/shubhusion/Permiscope/blob/main/docs/hooks.md#opencode for details.
```

Manual alternative: [native hooks](./hooks.md) and the
[config examples](../examples/README.md).

## 3. Choose your path

| Your situation | Next read |
|---|---|
| You have a TypeScript agent loop | [Integrations](./integrations.md) and `PermiscopeAdapter.wrap()` |
| You use LangChain, CrewAI or another framework | [Framework examples](../examples/README.md) |
| You use Claude Code, Cursor, Codex or OpenCode | [Native hooks](./hooks.md) and the [copy-paste configs](../examples/README.md) |
| Your agent is not written in TypeScript | [HTTP sidecar](./integrations.md) |
| Your agent calls MCP tools | [MCP governor](./integrations.md) |
| You need Python | [Python SDK](../python/README.md) |
| You want to check the security claims first | [Security model](./security-model.md) and [limitations](./limitations.md) |

## 4. Add guardrails deliberately

Start from the default policy and add only what your agent needs:

```typescript
import { PermiscopeAdapter, defaultPolicy } from 'permiscope';

const gate = new PermiscopeAdapter({
  policy: {
    scopes: [
      ...defaultPolicy.scopes,
      { actionName: 'call_api', decision: 'REQUIRE_APPROVAL' },
    ],
  },
});
```

To use the same rules in native hooks, the sidecar and every adapter, put them in
`.permiscope/policy.json` instead:

```json
{
  "version": 1,
  "scopes": [
    { "id": "run_command:default", "mode": "extend", "allowedCommands": ["python --version"] }
  ]
}
```

Check the result with `permiscope policy show`. See [policy files](./policy-files.md).

A `REQUIRE_APPROVAL` scope pauses the action for a verified principal and a single-use,
TTL-bound human decision. See [approvals](./approvals-workflow.md) and
[policy engine](./policy-engine.md).

## Troubleshooting

For native hooks, run `permiscope init` in a terminal. If detection is ambiguous or
finds no host, choose Claude Code, Cursor, Codex, or OpenCode at the prompt. Review
the preview before accepting. For scripts, pass `--host=<host> --yes` to apply changes.
With a detected or explicitly chosen host, noninteractive runs without `--yes`
show the preview and leave files untouched.

1. **Setup did not write a config.** Run `permiscope doctor --host=<host>`. Check that
   it reports the intended host and project config. Rerun from the project root or
   choose the host explicitly. If the JSON is malformed, repair it before retrying.
2. **The hook is installed but not firing.** Check the host config reported by doctor.
   Claude Code uses `.claude/settings.json`, Cursor uses `.cursor/hooks.json`, Codex uses
   `.codex/hooks.json`, and OpenCode uses `opencode.json`. Review host trust settings,
   matchers, and the [host-specific instructions](./hooks.md). For OpenCode, check that
   `permiscope-opencode-plugin` is installed locally. Doctor's `hooks` check derives counts
   from the local decision log — `41 actions governed since 2026-12-01 · 3 blocked ·
   2 approval requests`, or `none yet` when no hook has fired (ADR-0044). `doctor --json` prints
   the same counts as structured data.
3. **Policy fails to load.** Run `permiscope policy validate`. Expect a valid policy
   message, then re-run the original action. Correct the reported file or override.
4. **Signing or evidence fails.** Run `permiscope doctor --host=<host>` to check signing
   and hook wiring. Supply the signing key securely and verify the destination is writable.
   Use `permiscope doctor --host=<host> --report` for shareable, redacted diagnostics.


| Symptom | Likely cause | Fix |
|---|---|---|
| `GUARDRAIL_COMMAND_NOT_ALLOWED` | Command is outside the executable allowlist | Add the command to `allowedCommands` in your own scope; see [policy engine](./policy-engine.md#command-allowlist) |
| `GUARDRAIL_PATH` | Path is outside the workspace/temp roots or resolves through a symlink | Use an in-workspace path or add explicit `allowedPaths` |
| An approval never seems to apply | Grants are single-use and expire | Request approval again for the next action |
| `PERMISCOPE_AUDIT_SECRET` warning | No signing secret is configured | Set it in production; see [security configuration](../README.md#security-configuration) |
| Dashboard returns 401 | `PERMISCOPE_DASHBOARD_TOKEN` is unset or wrong | Set the token and send `Authorization: Bearer <token>` |
| A hook does not fire | Host has not trusted the hook, or matcher excludes the tool | See [hook setup](./hooks.md) and the host's `/hooks` review |
| `EBADENGINE` on install | Node is older than 24 | Upgrade to Node 24 or 26 |

If something still does not work, open a question issue with your Node version, integration
path, expected decision and actual `reasonCode`. Do not post credentials or bearer tokens.
