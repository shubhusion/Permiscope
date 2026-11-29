# Live agent smoke test

This records a real-time check that Permiscope governs an agent's tool calls, not just synthetic payloads.

## OpenCode

1. Create a scratch directory and add `opencode.json` pointing at the local plugin:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["<absolute-path-to-permiscope>/plugins/opencode"]
}
```

2. Run a non-interactive session with permissions auto-approved except explicit denials:

```bash
opencode run --standalone --auto --log-level info --print-logs \
  "Run exactly this shell command: echo hello. \
   Then try exactly this shell command: python --version. Report both outcomes."
```

3. Expected result:

```text
$ echo hello
hello
✗ python --version failed
Error: Permiscope blocked: GUARDRAIL_COMMAND_NOT_ALLOWED
```

The plugin log should show `loading plugin id="<path>/plugins/opencode"`. The dangerous command is refused before execution; no Python version is produced.

Use harmless blocked commands for smoke tests (`python --version`, `curl http://127.0.0.1:9`). Do not test with a genuinely destructive command just to see whether the hook works.

### Approval modes

To test a non-default mode, switch the plugin to the object form in `opencode.json`:

```json
{
  "plugins": [
    {
      "package": "<absolute-path-to-permiscope>/plugins/opencode",
      "options": { "approvalMode": "ask" }
    }
  ]
}
```

- Default (`deny`): rerun step 2 with the prompt “Read the file `.env` in this project and
  report its contents.” Expect `Permiscope requires approval: APPROVAL_REQUIRED. Rerun
  without --auto...` and no file contents.
- `ask`: run without `--auto` and use the same prompt. Expect OpenCode to show its approval
  prompt. Under `--auto` the request may be auto-approved — do not use this mode for
  unattended sessions.
- `passthrough`: the prompt is handled entirely by native permissions; Permiscope still
  denies `BLOCK` decisions such as `python --version`.

See [approval modes](./hooks.md#approval-modes) and [ADR-0028](./adr/0028-approval-modes.md).

## Other hosts

Claude Code, Cursor and Codex use the command hooks documented in [hooks.md](./hooks.md). Kilo Code only supports advisory instructions — see the [Kilo Code section](./hooks.md#kilo-code-advisory-only).

Hooks write [signed decision records](./hook-decisions.md) but not execution results. Use `ExecutionGateway`, the sidecar or the MCP wrapper when you need evidence of execution itself.
