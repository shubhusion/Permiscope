# 28. Explicit approval modes for auto-approval hosts

- Status: Accepted
- Date: 2026-11-29

## Context

ADR-0025 made the OpenCode plugin convert `REQUIRE_APPROVAL` into a deny because
`opencode run --auto` approves `ask`. That is the right fail-closed default, but it is
hard-coded. Hosts with a real approval prompt cannot use it, and teams cannot express a
deliberate choice to trust native permissions.

OpenCode V2 plugins can read options from `ctx.options` in `opencode.json(c)`, so a mode can
be configured explicitly without a new adapter.

## Decision

- Add three approval modes for the OpenCode plugin:
  - `deny` (default): an approval requirement becomes a deny with remediation. Behavior is
    unchanged from ADR-0025.
  - `ask`: the plugin sets `effect: "ask"` so the host runs its normal approval flow.
  - `passthrough`: the plugin leaves the host's decision unchanged for approval requirements;
    `BLOCK` is still enforced.
- Configure with `ctx.options.approvalMode` or `PERMISCOPE_APPROVAL_MODE`. Plugin options win.
  Unknown values fall back to `deny` and log a warning once at setup.
- Keep these invariants in every mode: `BLOCK` always denies, a host deny is never overridden,
  a host `ask` is never downgraded to `allow`, and unmapped tools deny when the host would
  allow.
- Warn at setup when `ask` or `passthrough` is combined with `--auto`, because OpenCode may
  auto-approve the resulting prompt. Detection is advisory, not enforcement.
- Record the effective host effect in the decision record from ADR-0026 for every mode.

## Consequences

- The safe default remains safe; opting into `ask` or `passthrough` is an explicit decision.
- Mode changes require a host reload because the plugin reads options during `setup`.
- `ask` under `--auto` is not a security boundary. Documentation must say this plainly.
- `passthrough` can weaken governance when native rules are permissive; it is intended for
  hosts that already have a trusted approval workflow.
- Keeping the hard-coded conversion as the default avoids a breaking change.

## Alternatives

- **Keep the hard-coded conversion** — rejected: it forces one policy on hosts with different
  approval capabilities.
- **Detect `--auto` and deny only then** — rejected: the plugin runs in the host process and
  argv detection is unreliable. A warning plus an explicit mode is clearer.
- **Always return `ask`** — rejected: under `--auto` that silently approves sensitive reads.
- **Make the mode configurable per action** — deferred: adds policy surface without evidence
  of demand; a single host-level mode is enough to start.
