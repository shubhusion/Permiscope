# 42. Host hooks get their own default policy

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0001](./0001-cooperative-governance-boundary.md), [ADR-0019](./0019-default-command-allowlist.md), [ADR-0021](./0021-native-claude-hook.md), [ADR-0041](./0041-project-local-pinned-hooks.md)

## Context

The built-in `defaultPolicy` was written for library callers that choose every action
themselves. It allows `write_file` only inside the operating system's temp directory and
the repo-relative `./temp` and `./logs` folders.

Native hooks reuse that policy for the agent's `Write` and `Edit` tools. The consequence is
that a fresh `permiscope init` on a real repository denies the first source edit the agent
attempts. The install is then removed before it can produce a decision anyone sees. The same
gap made `WebFetch` ungovernable: the hook maps it to `call_api`, `defaultPolicy` has no
`call_api` scope, and the engine's default deny turned every fetch into a block.

Loosening `defaultPolicy` itself is the wrong fix. A library caller that passes untrusted
actions to the adapter should not get workspace write access because a hook integrator
needed it, and ADR-0019 records why the programmatic defaults are deliberately narrow.

## Decision

- A host hook runs a **different base policy**, `createHookPolicy(workspaceRoot)`, while the
  adapter, sidecar and MCP paths keep `defaultPolicy`.
- The hook policy allows `write_file` inside the workspace and the temp directory, asks for
  sensitive names (`.env`, `id_rsa`, `shadow`, `passwd`, `*.pem`, `*.key`), and asks for
  `call_api`.
- `run_command` is taken from `defaultPolicy` unchanged, so the ADR-0019 allowlist and its
  block patterns produce identical verdicts in both policies. A test asserts that equality.
- `Policy.protectedPaths` is a new policy-level field: absolute paths a governed action may
  never write. The engine checks it before scope matching, so no ALLOW scope and no
  declarative policy file can re-enable a write to `.permiscope/**`, `.claude/**`,
  `.cursor/**`, `.codex/**`, `.opencode/**` or `opencode.json`. The protected set travels
  through `mergePolicy` untouched.
- The protected check runs on writes only. Reading a configuration file is not a privilege
  escalation, and denying it would add friction without removing capability.
- Scope ids that are unchanged keep their `defaultPolicy` ids. The scopes that differ are
  named `write_file:hook`, `write_file:sensitive` and `call_api:hook`, so a declarative
  `extend` aimed at the library default fails with a list of known ids instead of silently
  meaning something else in a hook context.

## Consequences

- A fresh hook install governs the work the agent was asked to do, instead of refusing it.
- The governor is structurally out of reach: an agent that writes its own policy, truncates
  its hook log or removes its hook is denied with `GUARDRAIL_PROTECTED_PATH`.
- Two policies now exist and must be kept distinct in documentation. `defaultPolicy` remains
  the answer for "what does a library caller get"; `createHookPolicy` is the answer for
  "what does a coding agent get".
- A repository can still be governed by a `.permiscope/policy.json`; it merges over the hook
  policy in hook mode and over `defaultPolicy` elsewhere, and cannot remove `protectedPaths`.
- The protected set is a deny-list of known governor paths. A host that stores its
  configuration somewhere else needs a new entry, which is a code change, not a policy
  change.

## Alternatives

- **Widen `defaultPolicy` to the workspace** — rejected: it silently grants workspace write
  access to every library and sidecar caller.
- **Have `init` write a policy file** — rejected: the generated file would be the thing the
  agent can edit, and an install that depends on a generated file has the same first-run
  failure whenever the file is missing or stale.
- **Enforce protected paths through an ordinary BLOCK scope** — rejected: scope ordering and
  declarative replacement can remove or reorder scopes. A hard invariant belongs in the
  engine.
- **Deny reads of the governor too** — rejected: it removes inspection without removing an
  attack path.
