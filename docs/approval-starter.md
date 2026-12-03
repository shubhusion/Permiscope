# Approve a report export and verify its evidence

Preview a fictional operations report, request permission to write it, and
verify the resulting audit records. This example uses the published
`permiscope@2.2.2` gateway and the private console built from the checkout.

## Setup

Use Node.js 24 or newer. From the repository root:

```bash
npm ci
npm run build
VITE_DEMO_MODE=false npm run build:web
cd examples/approval-to-evidence
npm ci
```

Keep both terminals in `examples/approval-to-evidence`. Set the same temporary
signing secret in both terminals, and set a dashboard token in the first.
Use unique local values for the exercise.

```bash
export PERMISCOPE_AUDIT_SECRET='replace-with-your-local-signing-secret'
export PERMISCOPE_DASHBOARD_TOKEN='replace-with-your-local-dashboard-token'
npm run dashboard
```

In PowerShell, set `$env:VITE_DEMO_MODE = 'false'` before the web build and use
`$env:PERMISCOPE_AUDIT_SECRET = '…'` and `$env:PERMISCOPE_DASHBOARD_TOKEN = '…'`
to set the credentials. Keep the dashboard on loopback and use its default data
directory. See [hosting](./hosting.md) and the
[private deployment tracker](https://github.com/shubhusion/Permiscope/issues/250).

## Preview, approve, and reject

1. Open the console at **http://127.0.0.1:3000/#/console/approvals** and enter the
   dashboard token.
2. In the second terminal run `node report.ts preview`. The preview prints the
   fictional report without creating a file.
3. Run `node report.ts publish < /dev/null`. In PowerShell run
   `'' | node report.ts publish`. Providing non-interactive stdin routes review
   to the dashboard. Use **Reload** if the request has yet to appear. Check the
   proposed target under `reports/`, then choose **Approve** within two minutes.
   The terminal prints `outcome: "completed"` and an operation ID. The file now exists.
4. Run publish again and choose **Reject**. The terminal prints
   `decision: "BLOCK"` and exits with status 1. No file is written for that request.

The sample policy and executor are in
[`report.ts`](../examples/approval-to-evidence/report.ts). Requests use
`data/approvals.json`. Audit evidence is stored in `logs/audit.log` and its head
file. The only write in this exercise is a new generated local sample report.
See the [trust boundary](./limitations.md) for where mediation applies.

## Verify the evidence

Run these commands with the same signing key set:

```bash
npx --no-install permiscope verify ./logs/audit.log
npx --no-install permiscope audit show ./logs/audit.log --json
```

Match the operation ID printed by the terminal to `intentHash` in the associated
INTENT and RESULT records. The console's **Logs** view shows result events. The
CLI exposes both phases.

To check the workflow automatically, run `npm run smoke` from the example
directory after building the repository. It uses temporary storage and an
ephemeral loopback port. It verifies the dashboard decision, the presence or
absence of the report, and the linked signed evidence using the published CLI.

If you joined the [developer trial](./validation/trial-brief.md), record how long
it took to verify your first action and where you got stuck. Share the feedback
in [#218](https://github.com/shubhusion/Permiscope/issues/218). Keep credentials
and audit contents local.
