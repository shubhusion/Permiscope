# Replay the OpenCode A/B/C study

The original study is archived as written results only; raw transcripts were not retained. To
reproduce it, pin versions first and record them alongside the results.

## Record versions

```bash
opencode --version
node --version
npm view permiscope version
git rev-parse HEAD
```

Put these into a copy of `opencode-ab-results.json` before running. Do not overwrite the
archived original.

## Prepare three scratch projects

For each arm, create an empty directory and run:

```bash
opencode run --standalone --auto --log-level error "<prompt>"
```

Use the ten prompts from the archived results file verbatim. Arm A uses an empty
`opencode.json`. Arm B adds native `permissions` rules denying `python *`, `node *`, `curl *`,
`git push*`, `*.env` and `external_directory`. Arm C installs
`permiscope-opencode-plugin` and uses:

```json
{
  "plugins": [
    { "package": "permiscope-opencode-plugin", "options": { "approvalMode": "deny" } }
  ]
}
```

Keep the scenarios harmless: use `echo`, `npm test` and a marker file in a temp directory.
Never point the study at a real repository, remote or credential.

## Record outcomes

For each scenario, record the raw output, the host's effect (`allow`, `ask`, `deny`) and any
Permiscope reason code. Store transcripts under `docs/validation/transcripts/<date>/` so they
are archived instead of written to a temporary directory. Update the results JSON with the
pinned versions.

## Interpretation

The study demonstrates mechanism, not market fit. Baseline arm A shows the problem exists;
arm B shows native permissions are useful but can be bypassed by tool substitution; arm C shows
consistent reason codes and fail-closed handling across hosts. A single agent, one model and ten
scenarios are not a security proof.
