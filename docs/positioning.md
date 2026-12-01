# Positioning

Where Permiscope fits, and where it deliberately does not. This page is the honest version
of the pitch: it names the alternatives, the wedge and the boundary.

## What Permiscope is

A small governance layer between an agent and the real world. It checks every command, file
write and API call against one policy, pauses sensitive actions for a human, and records
hash-linked, optionally signed evidence of what happened. One policy engine powers the
TypeScript adapter, the HTTP sidecar, the MCP wrapper and the native hooks for Claude Code,
Cursor, Codex and OpenCode.

It is **cooperative governance, not a sandbox** ([ADR-0001](./adr/0001-cooperative-governance-boundary.md)).
It governs actions routed through its API; it cannot stop direct `fs` calls or processes
spawned outside the gateway.

## The wedge

- **One policy, every host.** The same `.permiscope/policy.json` and the same evaluator run
  in the adapter, sidecar, MCP wrapper and native hooks. No per-host policy logic.
- **Evidence, not a screenshot.** Intent and result records are hash-linked and HMAC-signed
  when a key is configured, with segment heads that make tail truncation visible.
- **Single-use, identity-bound approvals.** A grant authorizes one action and expires, so
  consent cannot be replayed across a thousand calls.
- **Fail closed by default.** A skipped rule, missing key or unwritable audit log is a deny,
  not an allow.

## How it compares

### vs native host permission modes

Claude Code, Cursor, Codex and OpenCode ship their own permission prompts. Those are
per-host and focused on the tool call in front of them. Permiscope is host-agnostic: one
policy and one signed evidence trail across all of them, plus budgets and postconditions.
Use native prompts for the in-the-moment "allow this?" and Permiscope when you need the
same rule and the same audit record everywhere.

### vs containers, VMs and gVisor

Sandboxes contain adversarial code. Permiscope does not: it mediates cooperative agents that
route actions through a gateway. The two are complementary — run untrusted code in a
sandbox and govern the actions your own agent takes through Permiscope. If your threat model
is "the agent itself is hostile and will bypass me", use a sandbox; Permiscope is not that.

### vs "just be careful" / prompt-only guardrails

Prompt instructions are advisory and non-deterministic. Permiscope is a deterministic gate
with a deny-by-default policy and a verifiable record. It does not detect prompt injection
and is not an OAuth provider; it enforces the policy you configure.

## When to choose Permiscope

- You run coding agents (Claude Code, Cursor, Codex, OpenCode) and want one policy and one
  audit trail across all of them.
- You build agent loops or automations and need least privilege, human approval and signed
  evidence in the same place.
- You need to prove what an agent did, not just assert it.

## When not to

- You need to contain actively hostile code — use containers, VMs or gVisor.
- You need prompt-injection detection or an identity/OAuth provider — Permiscope is neither.
- You need multi-host distributed audit today — it is single-machine by default and
  multi-host collection is a roadmap item.

See [limitations](./limitations.md) and [security model](./security-model.md) for the full
boundary.