# Documentation site outline

This is an outline for a future static documentation site. It is not a commitment and does not
change the current GitHub-hosted docs. GitHub Issues remain the source of truth.

## Proposed structure

1. **Start here** — what Permiscope governs, the trust boundary, 60-second demo.
2. **Install** — npm, host hooks, `permiscope init`, `permiscope doctor`.
3. **Hosts** — Claude Code, Cursor, Codex, OpenCode, Kilo Code advisory notes.
4. **Policies** — scopes, precedence, shared policy files, command allowlist, approvals.
5. **Integrations** — TypeScript adapter, HTTP sidecar, MCP governor, Python SDK.
6. **Evidence** — eval corpus, red-team gate, audit chain verification, A/B/C study.
7. **Operate** — signing keys, dashboard, limitations, troubleshooting.
8. **Reference** — generated API reference and ADR index.

## Constraints

- Static output, no backend and no third-party analytics, consistent with the project's
  no-phone-home posture.
- Search must run in the browser against a static index (Pagefind is a suitable candidate).
- Markdown sources stay in `docs/`; the site is a build target, not a second source of truth.
- Generated API reference must come from TypeScript source, not hand-maintained pages.
- Provide `/llms.txt` and markdown equivalents so coding agents can read the docs without the
  site shell.

Open an issue before starting any of this.
