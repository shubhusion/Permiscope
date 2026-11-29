# 27. Declarative shared policy file

- Status: Accepted
- Date: 2026-11-29

## Context

ADR-0023 unified decision logic across native hooks, but each host still had its own setup
config, and the sidecar, adapter and MCP governor had separate `policy` options. Teams that
wanted the same guardrails in Claude Code, Cursor, Codex and OpenCode had to duplicate them,
and there was no reviewable policy artifact to check into a repository.

The evaluator already supports `when`/`guard`/`validator`/postconditions, but those are
functions. A JSON file can only express declarative fields: action names, decisions,
allowlists, block patterns, paths and roles.

## Decision

- Add `.permiscope/policy.json`, overridable with `PERMISCOPE_POLICY_FILE`, validated with a
  strict, versioned Zod schema (version 1; unknown keys and predicate keys are rejected;
  files over 1 MiB are refused).
- Give built-in scopes stable ids so a file can target them exactly. Add `id` to
  `PermissionScope` and `withId()` to the policy builder.
- Support `extend` and `replace`:
  - `extend` appends guardrail arrays to a base scope while preserving its decision and code
    predicates. It cannot change `decision` or `actionName`.
  - `replace` substitutes a declarative scope and requires a `decision`. It is rejected for
    predicate-based scopes so a typo cannot remove the `.env` approval rule.
  - Scopes without an id are appended and cannot loosen an existing scope, because the
    engine's most-restrictive-wins rule still applies.
- Resolve relative `allowedPaths` from the project root, not the file's directory, and
  convert them to absolute paths at load time.
- Load the shared policy in the hook CLIs, the OpenCode plugin, `permiscope serve`,
  `PermiscopeAdapter` and `McpGovernor`. Invalid files fail closed: host-shaped hook denials,
  an OpenCode hook that denies allow/ask, a sidecar that refuses to start, and throwing
  library constructors.
- Add `permiscope policy show` and `permiscope policy validate` so the effective policy is
  inspectable.

## Consequences

- One checked-in file governs every surface, which is the practical differentiator over
  host-native permission rules.
- Scope ids become a public contract. They are documented in `docs/policy-files.md` and must
  remain stable.
- Predicates and postconditions still require code. The loader reports this explicitly
  rather than silently ignoring unsupported keys.
- Adding `policyFile` options is backward compatible: existing `policy` objects keep their
  precedence.
- Extending a scope widens a guardrail list (for example adding a command). Replacing a
  scope can change its decision and drop guardrails; warnings make that visible in
  `policy show`.

## Alternatives

- **One file per host** — rejected: the original problem is duplication and drift.
- **Replace all scopes matching an actionName** — rejected: the default policy has two
  `read_file` scopes; a blanket replace would remove the sensitive-file approval rule.
- **Allow predicates in JSON as strings** — rejected: evaluating code from config is unsafe
  and hard to review.
- **Resolve paths relative to the policy file** — rejected: with the default file in
  `.permiscope/`, `"."` would mean the config directory instead of the project root.
- **Fall back to the default policy on invalid files** — rejected by the fail-closed posture:
  an author who believes a stricter policy is active must not get a looser one.
