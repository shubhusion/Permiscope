# Trial brief

This brief uses the published `permiscope@2.2.2` release so all five participants run
the same version. See the [trial plan](./trial-plan.md) for recruitment and recording.
## Before you start

Tell participants:

- This is alpha software and you are testing the product, not them.
- Nothing is sent automatically. Telemetry is opt-in and disabled by default.
- Do not use real credentials, production repositories or sensitive policy files.

## Install

Use a fresh project directory and Node.js 24 or newer:

```bash
npm init -y
npm install --save-exact permiscope@2.2.2
```

Claude Code users can also copy the [starter](../../examples/starter/README.md) as their
test project. Keep the pinned version for the duration of the trial. Use the 2.2.2 configuration examples for this trial.


## Three tasks

1. Run `npx permiscope --demo` and describe what was allowed and blocked.
2. Run `npx --no-install permiscope init` for your host, review the diff and accept it.
   If the generated hook command uses `permiscope@latest`, change it to
   `permiscope@2.2.2` for the trial. For OpenCode, install
   `permiscope-opencode-plugin@2.2.2` alongside the pinned core.
   Python or MCP participants can use their [integration path](../integrations.md)
   for the same governed-action task.
3. Govern one real but harmless action; if it is blocked, use `permiscope doctor --report` and
   [feedback.md](../feedback.md) to say what was unexpected.

For the internal-agent pilot, follow the [approval-to-evidence starter](../approval-starter.md).
Record the time to first verified action and whether you found the request, output,
and evidence without help.

## What to record

Use the recording sheet in [trial-plan.md](./trial-plan.md#recording-sheet):

- time to first governed action,
- docs opened,
- returned the next day,
- verbatim feedback.

After 20 minutes of silent observation, answer questions and record them. Ask the participant to
return the next day and govern one more action without help.

## Decision

Apply the go/no-go rule in [trial-plan.md](./trial-plan.md#gono-go-rule) exactly. Do not cut a
release before the decision. If the trial passes, follow the normal
[release procedure](../releases.md); if it fails, keep the project as a library and stop product
framing.
