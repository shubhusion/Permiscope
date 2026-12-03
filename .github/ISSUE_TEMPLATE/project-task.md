---
name: Project task / planned work
about: Plan a scoped change with evidence, ADR, security impact, release status and verification gates
title: ''
labels: enhancement
assignees: ''
---

<!-- Use this template for planned work and discovery tasks, not for bug reports or feature ideas from users. -->

## Problem / user evidence

What real workflow is unsafe, awkward or impossible? Cite the observation: an issue, an A/B study, a user quote, a failing gate, or a measured defect. "It would be nice to" is not enough.

## Goal

One sentence describing the outcome. This is what the PR must deliver.

## Non-goals

What this issue explicitly does **not** do. Include "no release" when the work is part of an unreleased version.

## Proposed change

Describe the change at the level of behaviour and files. Reference exact paths where known.

## Files / surfaces affected

- Library core / gateway / engine
- Hooks / sidecar / dashboard / MCP / Python SDK
- Web: landing / console
- Docs / ADRs / templates / CI

## Architecture decision

Name the ADR this follows (for example ADR-0001, ADR-0018, ADR-0029). If the decision is material and no ADR exists, add one in the same PR with Status, Context, Decision, Consequences and Alternatives.

## Security boundary impact

- Does this widen or narrow what an agent can do?
- What is the fail-closed behaviour when configuration is missing or invalid?
- If a guardrail bypass is involved, **do not post a working reproduction**; follow `SECURITY.md` and link only a redacted description or private advisory.

## Rollout / release

Current npm version: check `npm view permiscope version`. State whether this is part of unreleased work and confirm no tag or publish is part of the change.

## Acceptance criteria

Numbered, testable statements. Each bug fix needs a regression test. Each behaviour or API change needs docs reconciliation in the same PR.

1.
2.
3.

## Verification gates

Record the result next to each gate you actually run. Do not claim a check that was not run.

- [ ] `npm run lint` —
- [ ] `npm run build` —
- [ ] `npm test` —
- [ ] `npm run eval` —
- [ ] `npm run typecheck:web` / `npm run build:web` —
- [ ] `npm run typecheck:plugins` —
- [ ] `npm run test:a11y` —
- [ ] `npm run build:esm` / `npm run check:package` —
- [ ] `npm run e2e` / `npm run smoke:package` —
- [ ] Python SDK tests —
- [ ] `npm audit --audit-level=moderate` —
- [ ] Manual verification (describe how to repeat) —
