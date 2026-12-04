# Dashboard

The dashboard is the human-in-the-loop control plane for Permiscope. Since v1.1.0 the
UI is a React console in `web/`; `src/dashboard/server.ts` provides its API and serves
the built assets. See [hosting](./hosting.md) for local development and deployment.

## Starting locally

```bash
npm run dev:dashboard   # API and built UI at http://127.0.0.1:3000
npm run dev:web         # Vite dev server with /api proxy (optional)
```

The server binds `127.0.0.1` by default. Set `PERMISCOPE_DASHBOARD_HOST` to choose a
different address. Any non-loopback address also requires
`PERMISCOPE_DASHBOARD_ALLOW_REMOTE=true`; there is no implicit public bind. The
authenticated console loads no third-party JavaScript, even when the public marketing
site has an analytics endpoint configured. `PERMISCOPE_DASHBOARD_DATA_DIR` overrides the
directory used for `approvals.json` (default `./data`). `PERMISCOPE_DASHBOARD_WEB_DIR`
overrides the built console directory (default `dist/web`).

Build the console with `npm run build:web` before starting the dashboard. Without a built
console, `/health`, `/ready` and `/api/*` still work, but non-API GET routes return a
503 explaining how to build it. The legacy `src/dashboard/public` fallback page was
removed so an unauthenticated, hardcoded-API page can never be served.

## Authentication

Every `/api/*` route requires a bearer token. Set it before starting the server:

```bash
export PERMISCOPE_DASHBOARD_TOKEN=your-secret-token
```

Requests must include `Authorization: Bearer <token>`. Without a token every API
request returns 401 and the server warns that it refuses requests. For local-only
development, `PERMISCOPE_DASHBOARD_ALLOW_ANONYMOUS=true` restores the old behavior
explicitly. CORS restricts browser origins but is not authentication.

The dashboard also requires `PERMISCOPE_AUDIT_SECRET` and refuses to start without it
([ADR-0020](./adr/0020-fail-closed-host-defaults.md)).

The React console asks for the token in the header and keeps it in memory only; it
is never written to local storage or bundled into the static demo.

## API endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/api/logs` | GET | Audit entries, newest first. Parameter values are redacted unless `?raw=1`. |
| `/api/approvals` | GET | Approval requests, pending first. |
| `/api/chain` | GET | Chain validity, entry count and performed checks. |
| `/api/approvals/:id` | POST | Atomically approve or reject a pending request (`{ "status": "APPROVED" \| "REJECTED" }`). |

All four require the bearer token. `/api/logs?raw=1` is intended for administrators
who need the original parameters; treat its output as sensitive.

Approval decisions return one distinct outcome per state:

| Outcome | HTTP | Meaning |
|---|---|---|
| `applied` | `200` | The pending request was transitioned. |
| `missing` | `404` | No request with that ID exists. |
| `expired` | `410` | The request expired before the decision. |
| `already_decided` | `409` | Another reviewer already decided it, or the grant was consumed. |

## Console views

- **Overview** — eval pass rate, chain status, pending approvals.
- **Approvals** — pending requests with TTL; Approve/Reject require the token.
- **Audit stream** — searchable, filterable entries with a detail drawer.
- **Chain** — verification checks and the `npm run audit:verify` command.
- **Eval** — adversarial corpus results by category.
- **Scenario** — recorded rogue-agent timeline.

The public demo at https://shubhusion.github.io/Permiscope/ is read-only and uses
committed fixture data; Approve/Reject are disabled there.

## Security notes

- No HTTPS or user management in the bundled server — put it behind a reverse proxy
  for anything beyond localhost.
- The token grants full approval authority; use a long random value and rotate it.
- Log parameters may contain secrets; the default redaction protects casual readers.
- The console is a control plane, not a sandbox: see [limitations](./limitations.md).
