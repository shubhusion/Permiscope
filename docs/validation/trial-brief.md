# Trial brief

This brief is for the five-developer trial described in [trial-plan.md](./trial-plan.md). It uses
a locally packed **2.2.0 tarball**, not the npm registry, because npm `latest` is still 2.1.0
until the go/no-go decision is made.

## Before you start

Tell participants:

- This is alpha software and you are testing the product, not them.
- Nothing is sent automatically. Telemetry is opt-in and disabled by default.
- Do not use real credentials, production repositories or sensitive policy files.

## Install

From a Permiscope checkout on `main`:

```bash
npm run trial:pack
```

The script builds the package, writes `dist/trial/permiscope-2.2.0.tgz`, installs it in a clean
temporary directory, and runs the demo, `init`, `doctor --report` and the eval corpus. If it
fails, stop the trial and report the failure.

Send each participant that tarball. They install it in a fresh project directory:

```bash
npm install /path/to/permiscope-2.2.0.tgz
```

Do not use `npm install permiscope@latest` for the trial; npm `latest` is still 2.1.0.

## Three tasks

1. Run `npx permiscope --demo` and describe what was allowed and blocked.
2. Run `permiscope init` for the host they use, review the diff and accept it.
3. Govern one real but harmless action; if it is blocked, use `permiscope doctor --report` and
   [feedback.md](../feedback.md) to say what was unexpected.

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
