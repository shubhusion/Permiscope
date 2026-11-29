---
name: Feature request
about: Propose a new guardrail, integration, or developer experience change
title: '[FEATURE] '
labels: enhancement
assignees: ''
---

## Problem / user evidence

What real agent workflow is currently unsafe, awkward or impossible? Describe the use case, and say where the evidence comes from (user report, A/B study, issue, observed defect).

## Who needs it

- Integration: library / sidecar / dashboard / MCP / Python SDK / native hook
- Deployment: local development / single machine service / team deployment
- Is this a security boundary change? yes / no

## Goal and non-goals

One sentence for the outcome, followed by what this idea explicitly excludes.

## Proposed behavior

Describe the decision or API you want. For policy features, show the intended scope:

```ts
{
  actionName: 'run_command',
  decision: 'ALLOW',
  allowedCommands: ['git status'],
}
```

## Security boundary review

- Does this widen or narrow what an agent can do?
- What is the fail-closed behaviour when configuration is missing or invalid?
- Which existing ADR does it extend or supersede? If none, a new ADR will be required.
- Which eval cases or red-team cases prove the new behaviour?

## Alternatives considered

Include approaches you rejected and why, especially host-native features and third-party tools that already solve part of the problem.

## Acceptance criteria

Numbered, testable statements covering code, regression tests, docs and ADR changes.

1.
2.
3.

## Verification gates

List the gates that must be green before review.

## Release note

One line for CHANGELOG, or "no release note needed". State whether this is unreleased v2.2.0 work and confirm no tag or publish is included.
