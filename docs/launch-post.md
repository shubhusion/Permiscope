# Announcing Permiscope 2.2.0

> This is the announcement for v2.2.0. See [CHANGELOG.md](../CHANGELOG.md) for the full list
> and [migration.md](./migration.md) if you are coming from 1.x.

## The problem

Autonomous agents take real actions: they run shell commands, edit files, call APIs and
spend credentials. Most safety advice stops at "be careful". When an agent acts through
your own code, there is no consistent place to enforce least privilege, ask a human, or
produce evidence of what happened.

Permiscope is a small layer that mediates those actions. It is **cooperative governance,
not a sandbox**: anything that bypasses the gateway is outside its boundary. For
adversarial code, use containers, VMs or gVisor.

## What 2.2.0 adds

Version 2.1.0 brought native hooks to Claude Code, Cursor and Codex. Version 2.2.0 makes
the same policy, approvals and evidence work everywhere, with less setup:

- **One shared policy file.** A single `.permiscope/policy.json` is now understood by the
  hooks, the OpenCode plugin, the HTTP sidecar, `PermiscopeAdapter` and the MCP governor,
  with `extend`/`replace` by stable scope id and `permiscope policy show`/`validate`.
  See [ADR-0027](./adr/0027-shared-policy-file.md).
- **Signed hook decision records.** Every Claude Code, Cursor, Codex and OpenCode verdict is
  hash-chained and HMAC-signed when `PERMISCOPE_AUDIT_SECRET` is set, stored per project in
  `.permiscope/logs/hooks`, with `permiscope audit show` for inspection. See
  [ADR-0026](./adr/0026-hook-decision-records.md).
- **OpenCode plugin and approval modes.** Install `permiscope-opencode-plugin` and choose
  `deny` (default), `ask` or `passthrough`. See [ADR-0028](./adr/0028-approval-modes.md).
- **One-command setup and diagnostics.** `permiscope init` detects your host and prints a
  reviewable config diff; `permiscope doctor` checks Node, package, policy, signing and host
  wiring, and `doctor --report` emits a redacted bundle for bug reports. See
  [ADR-0032](./adr/0032-cli-host-detection.md).
- **Per-principal budgets through the adapter.** `PermiscopeAdapter` now exposes `budget`,
  `budgetStore` and `budgetTracker` for call/spend caps.
- **Generated API reference and agent-readable docs.** A TypeDoc API at `/api/` plus
  `llms.txt`/`llms-full.txt`, regenerated in CI.

## How it works

```ts
import { PermiscopeAdapter } from 'permiscope';

const gate = new PermiscopeAdapter();
const result = await gate.act('run_command', { command: 'echo hello' });
```

Actions are evaluated against typed scopes, then executed through one gateway that writes
an INTENT record before any side effect and a RESULT record afterwards. Entries are
hash-linked and optionally HMAC-signed. Sensitive actions require a verified principal
and a single-use human approval.

The same policy engine is reachable through the TypeScript adapter, the HTTP sidecar, the
MCP tool wrapper and the native hooks. The default policy allows only a small set of safe
commands; everything else is denied or requires approval.

```bash
npm install permiscope@2.2.0
```

## Evidence, not claims

- A versioned [adversarial corpus](../eval/cases.json) runs in CI: **62/62 passing**
  (corpus v1.2.0). This is a regression metric over static policy decisions, not a security
  proof; see [ADR-0019](./adr/0019-default-command-allowlist.md).
- The `npm run redteam` gate reports attack success and false-positive rates over the same
  corpus. See [ADR-0035](./adr/0035-redteam-gate.md).
- The public [console](https://shubhusion.github.io/Permiscope/#/console/overview) reads its
  numbers from generated fixtures, not hard-coded values.
- npm releases use Trusted Publishing with provenance and a Sigstore attestation.

## What it does not do

- It is not a sandbox and does not intercept direct `fs` calls or processes spawned
  outside the gateway.
- It does not detect prompt injection or act as an OAuth provider.
- Hooks return decisions and write signed decision records; they do not execute actions or
  write execution results.
- By default it is single-machine; multi-host audit and distributed state are roadmap items.

See [limitations](./limitations.md) and [security model](./security-model.md).

## Get involved

This is an MIT-licensed open-source project and the first contribution path is short:

- [Good first issues](https://github.com/shubhusion/Permiscope/labels/good%20first%20issue)
- [Contributing guide](../CONTRIBUTING.md) and [docs index](./README.md)
- [Project site](https://shubhusion.github.io/Permiscope/) ·
  [GitHub](https://github.com/shubhusion/Permiscope) ·
  [npm](https://www.npmjs.com/package/permiscope)

If you build agents that take real actions, try the gate, run the eval corpus and tell us
what your policy needs. We are also running a short [five-developer trial](./validation/trial-plan.md)
to learn where setup breaks down.