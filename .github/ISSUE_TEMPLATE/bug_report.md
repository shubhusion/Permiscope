---
name: Bug report
about: Report incorrect policy decisions, crashes, docs drift, or a guardrail gap
title: '[BUG] '
labels: bug
assignees: ''
---

## Summary

Describe the incorrect behaviour in one or two sentences.

## Impact

Who is affected, and what can they do that they should not (or what can they no longer do)? Include the integration surface: library / sidecar / dashboard / MCP / Python SDK / web.

## Minimal reproduction

Give the smallest policy and action that reproduce it. For policy bugs:

```ts
const engine = new PolicyEngine({ scopes: [/* ... */] });
await engine.evaluate({
  actionName: 'run_command',
  parameters: { command: '...' },
  agentId: 'repro',
  timestamp: new Date(),
});
```

For HTTP/dashboard bugs, include the request, headers and response status. For web bugs, include viewport and browser.

## Expected vs actual

| | Result |
|---|---|
| Expected decision / response | |
| Actual decision / response | |
| `reasonCode` (if available) | |

## Environment

- Permiscope version (npm or commit):
- Node.js version: 24.x / 26.x
- OS: Windows / macOS / Linux
- Host: Claude Code / Cursor / Codex / OpenCode / none

## Security impact

If this allows an action that policy should deny, **do not post a working reproduction** — use private vulnerability reporting per `SECURITY.md` and include only a redacted description or advisory link here. State whether the failure is fail-open or fail-closed.

## Regression test required

Name the test file and the case that must be added. A bug fix without a regression test is not done.

## Architecture decision

Name the ADR this relates to. If the fix changes a material decision, a new ADR must accompany it.

## Docs and release

- Docs that must change: README / CHANGELOG / ROADMAP / docs/ / ADR index
- Release note (one line, or "no release note needed")
- Does this affect the current release? yes / no / unknown

## Additional context

Logs, screenshots or related issues. Remove credentials and bearer tokens.
