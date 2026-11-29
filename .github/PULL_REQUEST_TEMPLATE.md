## Summary

Describe the problem and the user-visible outcome. Keep implementation detail for the Changes section.

Closes #

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Documentation / templates
- [ ] Refactor / technical debt
- [ ] Security hardening

## Architecture decision

Name the ADR this follows, for example "This follows ADR-0001 (cooperative governance boundary)". If no ADR applies, say so. If the PR makes a material decision, add a new ADR in `docs/adr/` with Status, Context, Decision, Consequences and Alternatives.

## Security boundary impact

- [ ] No change to what an agent can do
- [ ] Narrows or hardens the boundary (explain, and name the fail-closed behaviour)
- [ ] Widens the boundary (explain why, and name the ADR that permits it)

If this fixes a guardrail bypass, do not include a working exploit in the PR body. Reference the private advisory or a redacted description.

## Changes

List the behavioural changes with file paths. Group by surface if the PR touches several.

- `path/to/file` — what changed and why

## Regression tests

Name the new or updated tests and what they prove. Every bug fix needs a regression test.

- `path/to/test` — case and expected result

## Verification gates

Report the result you actually observed. Separate automated checks from manual inspection; do not claim a check that was not run.

| Gate | Result |
|---|---|
| `npm run lint` | |
| `npm run build` | |
| `npm test` | |
| `npm run eval` | |
| `npm run typecheck:web` / `npm run build:web` | |
| `npm run typecheck:plugins` | |
| `npm run test:a11y` | |
| `npm run build:esm` / `npm run check:package` | |
| `npm run e2e` / `npm run smoke:package` | |
| Python SDK tests | |
| `npm audit --audit-level=moderate` | |
| Manual verification (how to repeat) | |

CI: link the passing run, or state that CI has not finished.

## Documentation reconciled

- [ ] `README.md`
- [ ] `CHANGELOG.md` (Unreleased entry)
- [ ] `ROADMAP.md`
- [ ] `docs/` pages affected by the behaviour change
- [ ] `docs/adr/README.md` if an ADR was added
- [ ] No docs change needed (explain why)

## Release note

Paste the one-line CHANGELOG entry. Confirm: no tag, no npm publish, no version bump in this PR.

## Checklist

- [ ] One issue, one branch, one PR; squash merge after green CI (ADR-0018)
- [ ] Self-review completed
- [ ] Changes are small, logical and consistent with surrounding code
- [ ] No credentials or bearer tokens in code, tests, logs or this PR body
- [ ] New and existing gates pass on Ubuntu and Windows in CI
