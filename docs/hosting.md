# Hosting the demo console

The web app in `web/` is a static React app with two routes: the landing page at the
site root and the governance console at `#/console/*`. Legacy `#/logs`-style hashes
still open the console.

The console has two data modes:

- **Demo mode** (default): reads `web/public/fixtures/demo.json`, generated from the
  eval corpus and rogue-agent scenario. Approve/Reject are disabled and no backend is
  required. This is what is deployed publicly.
- **Live mode**: set `VITE_DEMO_MODE=false` and point `VITE_API_BASE` at the local
  Express dashboard (`http://localhost:3000/api`). A bearer token entered in the
  header is held in memory only and is required before decisions can be made. The live
  overview shows operational data. The Eval and Scenario views identify their bundled
  sample data separately. In the approval queue, the nearest known expiry appears
  first. Expand **Request parameters** for the full request and read the decision
  outcome on the same card, including expiry or a reviewer conflict.

The landing page reads the same fixture for its eval and chain figures, so the public
claims are generated from the code rather than maintained by hand.

## Local development

```bash
export PERMISCOPE_DASHBOARD_TOKEN=local-token
export PERMISCOPE_AUDIT_SECRET=local-audit-key
npm run dev:dashboard   # terminal 1: API at localhost:3000
npm run dev:web         # terminal 2: Vite proxy for /api
npm run fixture:web     # regenerate the demo fixture
npm run build:web       # output: dist/web
```

Both variables are required by the dashboard host; see
[ADR-0020](./adr/0020-fail-closed-host-defaults.md) for the explicit local-only opt-outs.

## Service probes

The dashboard defaults to `127.0.0.1:3000`. Non-loopback dashboard binds require
`PERMISCOPE_DASHBOARD_ALLOW_REMOTE=true`. The sidecar CLI (`permiscope serve`)
defaults to `127.0.0.1:8787` and requires `PERMISCOPE_SIDECAR_TOKEN`. An embedded
sidecar needs an explicit `allowRemote: true` for a non-loopback bind. Both hosts
require audit signing at startup unless explicitly opted out for local development.
A dashboard started without a token serves liveness while readiness is unavailable,
unless anonymous local development was explicitly enabled.

| Request | Success | Unavailable |
|---|---|---|
| `GET /health` | HTTP 200, `{"status":"ok"}` | Connection or HTTP failure if the process cannot answer |
| `GET /ready` | HTTP 200, `{"status":"ready"}` | HTTP 503, `{"status":"not_ready"}` |

Both routes are unauthenticated and send `Cache-Control: no-store`. Readiness
checks read/write access to the approval file and audit log (or segment manifest)
and their containing directories. It returns 503 on failure or when a check
takes longer than 500 ms. It reads no evidence or approvals, checks no chain
integrity, runs no actions, and makes no writes. Use the authenticated audit
interface or `permiscope verify` for chain verification. Other API routes retain
their bearer-token requirements. Embedded sidecars with custom stores use those
stores' `checkReadiness()` implementations.

For an orchestrator running probes inside the service container, use a loopback
exec check such as `curl --fail --silent --max-time 2 http://127.0.0.1:3000/health`
for liveness and the same command with `/ready` for readiness. Use port `8787`
for the sidecar. With a private network listener already configured, the
orchestrator can send HTTP GET probes directly to those paths.

## Static deployment

GitHub Pages is configured in `.github/workflows/pages.yml` and deploys on every push
to `main`. Enable Pages with "GitHub Actions" as the source in repository settings.
The workflow builds with `VITE_BASE=./` and `VITE_DEMO_MODE=true`. Relative asset
paths are deliberate: GitHub Pages serves this repository at `/Permiscope/` (capital
P), and an absolute lowercase base would 404 the JS, CSS and fixture.

The Pages workflow builds VitePress after the React app so the landing link opens
`/Permiscope/docs/`. The Markdown in `docs/` is the source. VitePress checks links at
build time, indexes the docs for local search, and emits a sitemap listed in
`robots.txt`. Run `npm run dev:docs` to edit the docs locally. To preview both sites
together, run `npm run build:web && npm run docs:site && npx vite preview`.

Cloudflare Pages is also supported manually:

- Build command: `npm ci && npm run fixture:web && npm run docs:api && npm run build:web && npm run docs:site`
- Output directory: `dist/web`
- Environment variables: `VITE_DEMO_MODE=true`, `VITE_BASE=/`

Never deploy live mode publicly: it would expose approval parameters without TLS and
requires a token plus authenticated access.

## Optional funnel analytics

The landing page can emit opt-in funnel events (install/demo/prompt copy, console open,
GitHub click) through `web/src/analytics.ts`. Nothing is sent unless a deployment sets
`VITE_ANALYTICS_URL` to a POST endpoint you control; the npm package itself never phones
home and no third-party analytics is bundled. The payload is a fixed
`{ event, page }` object with no identifiers. Because the public site is static
(GitHub Pages), the endpoint must be supplied by the deployer — leave `VITE_ANALYTICS_URL`
unset to keep the site fully passive. See [ADR-0036](./adr/0036-opt-in-telemetry.md) for the
separate, opt-in CLI telemetry.
