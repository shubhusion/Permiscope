<div align="center">
  <img src="assets/banner.png" alt="Permiscope Banner" width="600" height="auto">
  <h1>Permiscope</h1>
  <p><b>Governed side effects for cooperative agents</b></p>
  <p>
    <a href="https://www.npmjs.com/package/permiscope"><img src="https://img.shields.io/npm/v/permiscope.svg?style=for-the-badge" alt="npm version"></a>
    <img src="https://img.shields.io/badge/license-MIT-blue.svg?style=for-the-badge" alt="License">
    <img src="https://img.shields.io/badge/status-alpha-orange.svg?style=for-the-badge" alt="Status">
    <img src="https://img.shields.io/badge/node-24%2B-green.svg?style=for-the-badge" alt="Node 24+">
  </p>
</div>

**Permiscope** is a small layer between your agent and the real world. It checks every
command, file write and API call against policy, pauses sensitive actions for a human, and
records signed evidence of what happened. It is **cooperative governance, not a sandbox** —
see the [trust boundary](#trust-boundary) below.

> **Release status:** npm `latest` is **2.1.0**. Items marked **v2.2.0 (unreleased)** are on
> `main` only and are not in the published package: shared policy files, signed hook decision
> records, `permiscope policy show`, `permiscope audit show`, OpenCode approval modes and the
> hook-log environment variables. Do not rely on them with `permiscope@latest`; see
> [release procedure](./docs/releases.md#normal-release) before publishing.

## Try it in 60 seconds

```bash
npm install permiscope@latest
npx permiscope@latest --demo
```

The demo shows one allowed command and one blocked command:

```text
✔ ALLOWED: echo "Hello World"  -> "Hello World"
🛡️ BLOCKED BY POLICY: rm -rf /
```

That is the whole model: actions flow through a gateway; the default policy allows a small
set of safe commands and denies everything else. Need a human? The scope decides.

For reproducible CI, pin a version instead of `@latest`, for example
`npm install permiscope@2.1.0`.

> Requires Node.js 24+ and npm 10+. The package ships CommonJS and ESM builds.
> Upgrading from 1.x? Read the [migration guide](./docs/migration.md#1x--20) first.

## Add it to your agent

```typescript
import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();

const result = await gate.act('run_command', {
  command: 'echo hello',
});
// -> "hello"
```

The default policy allows `echo`, `pwd`, `git status`, `git diff`, `git log`, `git show`,
`git rev-parse` and `npm test`; file actions stay inside the workspace and temp directory.
Anything else is blocked or requires approval. See the [policy engine](./docs/policy-engine.md)
to extend it.

Add per-principal limits when you need them (**v2.2.0, unreleased**):

```typescript
const gate = new PermiscopeAdapter({
  defaultAgentId: 'agent-1',
  budget: { maxCalls: 50, costPerCall: 0.01, maxSpend: 1 },
});
```

New here? Follow the [Getting Started guide](./docs/getting-started.md) for a decision tree
and a first governed action.

### Let your agent set it up

Copy this prompt into Claude Code, Cursor, Codex or OpenCode. It installs the package, detects the
host, writes the matching hook config, runs the demo and leaves the diff for you to review:

```text
Install permiscope@latest in this project. Detect which coding agent host this workspace uses by checking for .claude/, .cursor/, .codex/, .opencode/ or opencode.json. Write the matching config below into that host's config file. If the file exists, merge the Permiscope entry and keep every other hook. Do not commit anything. Then run "npx permiscope@latest --demo" and summarize the allowed and blocked actions. Ask before changing files outside the host config directory or package.json.

Claude Code (.claude/settings.json):
{"hooks":{"PreToolUse":[{"matcher":"Bash|PowerShell|Write|Edit|Read|WebFetch","hooks":[{"type":"command","command":"npx","args":["-y","permiscope@latest","hook"],"timeout":30}]}]}}

Cursor (.cursor/hooks.json):
{"version":1,"hooks":{"beforeShellExecution":[{"command":"npx -y permiscope@latest hook cursor","matcher":"curl|wget|rm|npm|git|node|python","timeout":30,"failClosed":true}],"beforeReadFile":[{"command":"npx -y permiscope@latest hook cursor","failClosed":true}],"preToolUse":[{"command":"npx -y permiscope@latest hook cursor","matcher":"Shell|Read|Write|Edit|Delete|Grep|MCP:","failClosed":true}]}}

Codex (.codex/hooks.json):
{"hooks":{"PreToolUse":[{"matcher":"Bash|apply_patch|Write|Edit|mcp__.*","hooks":[{"type":"command","command":"npx -y permiscope@latest hook codex","timeout":30,"statusMessage":"Checking Permiscope policy"}]}],"PermissionRequest":[{"matcher":"Bash|apply_patch|Write|Edit","hooks":[{"type":"command","command":"npx -y permiscope@latest hook codex"}]}]}}

OpenCode (permiscope-opencode-plugin + opencode.json):
Install permiscope@latest and permiscope-opencode-plugin@latest in this project. The plugin is a separate npm package and imports only the public permiscope API, so no repository checkout is needed. If the plugin is not published yet, build it with "npm run build:opencode" from a Permiscope checkout and copy plugins/opencode into .opencode/plugins/permiscope. Then write this opencode.json:
{"plugins":[{"package":"permiscope-opencode-plugin","options":{"approvalMode":"deny"}}]}
See https://github.com/shubhusion/Permiscope/blob/main/docs/hooks.md#opencode for details.
```

Prefer doing it yourself? `permiscope init` detects the host, prints the config it would write
and keeps every existing hook. `permiscope doctor` checks Node, policy, signing and host wiring
(**v2.2.0, unreleased**).
See [ADR-0032](./docs/adr/0032-cli-host-detection.md) for why detection lives in the CLI.
The guide also includes [manual hook setup](./docs/hooks.md) and
[copy-paste configs](./examples/README.md).

## Choose your integration

| You want to… | Use | Start here |
|---|---|---|
| Govern calls in a Node/TS agent loop | `PermiscopeAdapter` / `withPermiscope` | [Integration guide](./docs/integrations.md) |
| Guard Claude Code, Cursor, Codex or OpenCode tools | Native hooks/plugins | [Hook setup](./docs/hooks.md) · [config examples](./examples/README.md) |
| Guide Kilo Code without deterministic hooks | Advisory instructions | [Kilo Code setup](./docs/hooks.md#kilo-code-advisory-only) |
| Govern from any language | HTTP sidecar | [Integrations](./docs/integrations.md) |
| Mediate MCP tool calls | MCP governor | [Integrations](./docs/integrations.md) |
| Use Python | Stdlib SDK | [Python README](./python/README.md) |
| Evaluate the security claims | Adversarial corpus | [62/62 eval](#verify-the-claims) (**v2.2.0, unreleased**) |

Permiscope does not create agents. It wraps frameworks such as LangChain / LangGraph,
CrewAI, custom loops, scripts and automations.

## What you get

- **Policy as code** — typed scopes for `ALLOW`, `BLOCK` and `REQUIRE_APPROVAL`, canonical
  path containment and an executable allowlist. Patterns are validated at construction;
  see [limitations](./docs/limitations.md) for residual ReDoS risk.
- **Single-use approvals** — sensitive actions pause for a principal supplied by a configured
  provider. Each grant authorizes one action and expires. Without a provider, identity is a
  static default rather than a verified caller.
- **Signed evidence** — hash-chained INTENT and RESULT records. HMAC signatures are optional
  and must be configured with a signing secret; the unkeyed chain detects changes but does
  not prevent them.
- **One gate, many runtimes** — the same engine powers the adapter, sidecar, MCP wrapper
  and native hooks.
- **Shadow mode and dry runs** — observe what an agent would do without executing it.

## Security configuration

Hosts fail closed without credentials. Set these before deploying:

| Variable | Importance | Description |
|---|---|---|
| `PERMISCOPE_AUDIT_SECRET` | **Critical** | HMAC-SHA256 signing secret; dashboard and sidecar refuse to start without it. |
| `PERMISCOPE_AUDIT_KEY_ID` | Medium | Key ID written into entries; change it to rotate keys. |
| `PERMISCOPE_AUDIT_KEY_RING` | Medium | JSON map of key ID → secret so old entries stay verifiable after rotation. |
| `PERMISCOPE_DASHBOARD_TOKEN` | **High** | Bearer token for every dashboard API route; requests are rejected without it. |
| `PERMISCOPE_SIDECAR_TOKEN` | **High** | Bearer token required by the HTTP sidecar. |
| `PERMISCOPE_STRICT_LOGGING` | Medium | Set `true` to block actions when the audit log cannot be written. Hosts enable this. |
| `PERMISCOPE_POLICY_FILE` | Medium | Override `.permiscope/policy.json` with a shared declarative policy file. **v2.2.0 (unreleased)** |
| `PERMISCOPE_APPROVAL_MODE` | Medium | OpenCode approval mode: `deny` (default), `ask` or `passthrough`. **v2.2.0 (unreleased)** |
| `PERMISCOPE_HOOK_LOG_DIR` | Medium | Override the per-project hook decision log directory. **v2.2.0 (unreleased)** |
| `PERMISCOPE_HOOK_LOG` | Medium | Set `off` to disable hook decision records entirely. **v2.2.0 (unreleased)** |
| `PERMISCOPE_HOOK_REQUIRE_SIGNATURE` | Medium | Set `true` to require a signing key for hook decision records. **v2.2.0 (unreleased)** |
| `PERMISCOPE_DASHBOARD_ALLOW_ANONYMOUS` | Dev only | Explicit opt-out of dashboard authentication. |
| `PERMISCOPE_ALLOW_UNSIGNED_AUDIT` | Dev only | Opt out of the host signing requirement; strict logging stays on. |

## Verify the claims

A versioned corpus of adversarial decisions runs on every CI job:
**62/62 passing (100%)** for corpus v1.2.0 (**v2.2.0, unreleased**). This is a regression metric over static policy
decisions, **not** a security proof; it does not execute actions, exercise approvals or
simulate host bypasses. ADR-0019 records a period when a green corpus missed real bypasses.
The `npm run redteam` gate reports attack success and false-positive rates over the same
corpus; see [ADR-0035](./docs/adr/0035-redteam-gate.md).

```bash
npm run eval
```

See [eval/cases.json](./eval/cases.json) and the recorded
[rogue-agent scenario](./eval/fixtures/rogue-agent.json). The public
[console](https://shubhusion.github.io/Permiscope/#/console/overview) reads its numbers from
generated fixtures, not hard-coded text.

## Command line and console

```bash
permiscope run_command "echo hello"   # ALLOW
permiscope run_command "rm -rf /"     # BLOCK
permiscope hook cursor                # reads Cursor hook JSON on stdin
permiscope verify ./logs/audit.log    # read-only chain verification
permiscope audit show .permiscope/logs/hooks  # v2.2.0 (unreleased): inspect hook decisions
permiscope policy show                 # v2.2.0 (unreleased): inspect the effective policy
```

Run the local console with `npm run dev:dashboard` and `npm run dev:web`, then open
`http://localhost:3000` for approvals and `http://localhost:5173` for the React console.
The [project site](https://shubhusion.github.io/Permiscope/) is deployed on every push to
`main`; see [hosting](./docs/hosting.md) for local and Cloudflare Pages setup.

Worked framework examples live in [`examples/integrations`](./examples/integrations):

| Framework | Pattern | Example |
|---|---|---|
| LangChain | Wrap tool executors | [langchain.ts](./examples/integrations/langchain.ts) |
| CrewAI | Multi-agent governance | [crewai.ts](./examples/integrations/crewai.ts) |
| Custom loops | Mediated `act()` calls | [custom-loop.ts](./examples/integrations/custom-loop.ts) |
| Workflows | Functional `wrap()` | [workflow-runner.ts](./examples/integrations/workflow-runner.ts) |

## Trust boundary

Permiscope is cooperative governance, not a sandbox ([ADR-0001](./docs/adr/0001-cooperative-governance-boundary.md)).

- It governs actions routed through its API; it cannot stop direct `fs` calls or processes
  spawned outside the gateway.
- It does not detect prompt injection and is not an OAuth provider.
- It is single-machine and file-backed by default; multi-host audit and distributed state
  are roadmap items.
- Hooks write signed [decision records](./docs/hook-decisions.md) but do not execute actions
  or write execution results.
- For adversarial code, use containers, VMs or gVisor and short-lived credentials.

See [limitations](./docs/limitations.md) and the [security model](./docs/security-model.md).

## Documentation

Start with the [documentation index](./docs/README.md).

- [Getting started](./docs/getting-started.md) — first governed action and troubleshooting
- [Native hooks](./docs/hooks.md) — Claude Code, Cursor, Codex and OpenCode; advisory Kilo Code setup and OpenCode approval modes (**v2.2.0 unreleased**)
- [Policy engine](./docs/policy-engine.md), [shared policy files](./docs/policy-files.md) (**v2.2.0 unreleased**) and [approvals](./docs/approvals-workflow.md)
- [Audit logging](./docs/audit-logging.md), [hook decision records](./docs/hook-decisions.md) (**v2.2.0 unreleased**) and [security model](./docs/security-model.md)
- [Architecture](./docs/architecture.md) and [architecture decisions](./docs/adr/README.md)
- [API reference](https://shubhusion.github.io/Permiscope/api/) - generated TypeDoc reference for the public API (**v2.2.0 unreleased**)
- [llms.txt](./llms.txt) and [llms-full.txt](./llms-full.txt) - agent-readable docs index (v2.1 convention, not a standard) (**v2.2.0 unreleased**)
- [Migration guide](./docs/migration.md) and [release procedure](./docs/releases.md)
- [Feedback and support](./docs/feedback.md) — bug reports, questions and what to redact
- [Telemetry](./docs/telemetry.md) — optional, anonymous and disabled by default
- [Roadmap](./ROADMAP.md) and [security policy](./SECURITY.md)

## Contributing

We welcome community contributions. Start with a
[good first issue](https://github.com/shubhusion/Permiscope/labels/good%20first%20issue)
or the [first-contribution path](CONTRIBUTING.md#finding-a-first-issue).

1. Open or claim an issue before starting work.
2. Fork and branch as `<type>/<issue>-<slug>` from current `main`.
3. Run the [verification gates](CONTRIBUTING.md#development-setup), including the
   WCAG 2.2 AA axe scan.
4. Open a PR with our template, name the ADR it follows (or say none applies), and use
   `Closes #N`.

Report security flaws privately through
[GitHub vulnerability reporting](https://github.com/shubhusion/Permiscope/security/advisories/new),
not in a public issue. Everyone participating follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

## License

MIT License. See `LICENSE` for details.
