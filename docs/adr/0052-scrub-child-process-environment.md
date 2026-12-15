# 52. Governed child processes do not inherit PERMISCOPE_* environment

- Status: Accepted
- Date: 2026-12-15
- Relates to: [ADR-0001](./0001-cooperative-governance-boundary.md), issue #374 (deep-audit high fixes)

## Context

The built-in `run_command` executor spawned children with Node's default environment.
A child therefore inherited the host's `PERMISCOPE_AUDIT_SECRET`,
`PERMISCOPE_AUDIT_KEY_RING`, `PERMISCOPE_SIDECAR_TOKEN` and
`PERMISCOPE_DASHBOARD_TOKEN`. An allowed script that printed its environment exposed
control-plane signing keys and bearer tokens to the governed agent, enabling audit
forgery or host access.

## Decision

- Build an explicit environment for every governed `run_command` child: copy
  `process.env` and remove any variable whose name starts with `PERMISCOPE_`
  case-insensitively (covering Windows and POSIX casing).
- Preserve all other host environment variables so ordinary tools keep working.
- Document that this is a cooperative boundary, not an OS sandbox.

## Consequences

- `run_command` children cannot read Permiscope control-plane secrets from the
  environment; subprocesses they spawn inherit the same scrubbed environment.
- `PERMISCOPE_*` configuration flags are also absent from governed children.
- A custom executor that spawns its own processes must apply the same discipline; the
  host should still isolate truly adversarial agents at the OS level (ADR-0001).

## Alternatives

- **Allowlist a few secret names** — rejected: new `PERMISCOPE_*` variables would leak
  until the list is updated; prefix scrubbing fails closed.
- **Pass an empty environment** — rejected: breaks ordinary commands that need `PATH`,
  `HOME` and platform variables.
