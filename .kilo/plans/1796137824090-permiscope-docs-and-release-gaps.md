# Plan: Address Permiscope Documentation and Release Gaps

## Goal

Address five important gaps identified in the Permiscope project:

| Gap | Impact | Effort |
|-----|--------|--------|
| No static documentation site | GitHub markdown only; poor discoverability, no search | Medium |
| Sitemap only has root URL | Poor SEO, missing console, docs, API routes | Low |
| No demo project repository | Users can't clone a ready-to-run example | Low |
| No changelog RSS/Atom feed | Hard for users to track releases | Low |
| No release notes automation | Manual CHANGELOG.md maintenance | Low |

## Decisions (resolved)

| Question | Decision | Rationale |
|----------|----------|-----------|
| Static site generator | **VitePress** | Vite-based like existing `web/` app, Pagefind search plugin, markdown-first, no backend, no third-party analytics — consistent with site-outline.md constraints |
| Demo project location | **Separate GitHub repo** (`shubhusion/permiscope-demo`) | Gap title says "demo project repository"; cloneable standalone example |
| Sitemap URLs | Root + `/console/` + `/docs/` + `/api/` + `/llms.txt` | All major surfaces for SEO and discoverability |
| Changelog feed format | **Both RSS 2.0 and Atom 1.0** | Widest reader compatibility |
| Release notes scope | **Auto-create GitHub Release** | Reduces manual maintenance; ROADMAP.md "Next" already lists automating GitHub Release |

## Constraints from ADRs and project rules

- ADR-0001: Cooperative governance boundary (not a sandbox)
- ADR-0018: GitHub Flow branching (one issue → one branch → one PR → review → CI green → squash merge)
- ADR-0029: Web design system uses custom CSS + headless primitives, no styled UI kit
- site-outline.md constraints: static output, no backend, no third-party analytics, no-phone-home posture; search must run in the browser against a static index (Pagefind candidate); Markdown sources stay in `docs/`; generated API reference from TypeScript source; provide `/llms.txt` and markdown equivalents
- One issue → one branch → one PR per gap, never commit directly to `main`

## Context discovered

- `docs/site-outline.md` — existing outline with 8 sections (Start here, Install, Hosts, Policies, Integrations, Evidence, Operate, Reference)
- `web/public/sitemap.xml` — only root URL, no console/docs/API routes
- `web/public/robots.txt` — references sitemap.xml
- `web/src/Landing.tsx` — landing page at site root, links to Console (#/console/overview), Docs (GitHub README), API (llms.txt)
- `web/src/App.tsx` — console app at #/console/*
- `.github/workflows/pages.yml` — deploys `dist/web` to GitHub Pages on push to main; smoke tests index, demo.json, llms.txt, /api/
- `.github/workflows/release.yml` — publishes to npm on tag push (`v*`); full gate: audit, build, typecheck, tests, lint, eval, e2e, smoke; tag/version match check
- `CHANGELOG.md` — manual, Keep a Changelog format, last release 2.2.0 on 2026-12-01
- `docs/releases.md` — manual release procedure (move changelog entries, bump version, reconcile docs, tag, create GitHub Release)
- `package.json` scripts: `docs:api` (typedoc), `docs:llms` (llms generator), `build:web` (vite)
- `web/public/llms.txt` and `web/public/llms-full.txt` — generated docs index for coding agents
- `web/public/api/` — generated TypeDoc API reference
- ROADMAP.md "Next" section already lists: "Automate the GitHub Release and milestone closure (npm publishing is already automatic)"

## Plan (ordered tasks)

### Gap 1: Static documentation site (Medium) — VitePress

1.1 Create `docs-site/` directory with VitePress configuration:
- `vitepress/config.ts` — site title, description, theme, sidebar matching site-outline.md structure
- `docs-site/.vitepress/theme/` — custom CSS following ADR-0029 (custom CSS + headless primitives, no UI kit)
- Markdown pages from `docs/` linked/copied into the site structure

1.2 Add `npm run docs:site` script to build static output to `dist/docs-site/`

1.3 Add Pagefind search plugin for browser-based static search (no third-party analytics)

1.4 Add GitHub Pages deployment for docs site under `/docs/` path (separate from console demo deploy)

1.5 Add CI drift check: generated docs output must match committed state

### Gap 2: Sitemap only has root URL (Low)

2.1 Update `web/public/sitemap.xml` to include:
- `https://shubhusion.github.io/Permiscope/` (root)
- `https://shubhusion.github.io/Permiscope/console/` (governance console)
- `https://shubhusion.github.io/Permiscope/docs/` (documentation site)
- `https://shubhusion.github.io/Permiscope/api/` (TypeDoc API reference)
- `https://shubhusion.github.io/Permiscope/llms.txt`

2.2 Update `web/public/robots.txt` sitemap reference if needed

### Gap 3: No demo project repository (Low)

3.1 Create `shubhusion/permiscope-demo` GitHub repository with:
- `package.json` — minimal Node project, `permiscope` dependency
- `.permiscope/policy.json` — shared policy file
- `src/index.ts` — sample usage with `PermiscopeAdapter`
- Hook configs: `.claude/settings.json`, `.cursor/hooks.json`, `.codex/hooks.json`
- `README.md` — 60-second demo steps

3.2 Link the demo repo from this repo's README and Landing page

### Gap 4: Changelog RSS/Atom feed (Low)

4.1 Create `scripts/generate-changelog-feed.ts`:
- Parse `CHANGELOG.md` (Keep a Changelog format)
- Emit RSS 2.0 (`web/public/changelog.rss`) and Atom 1.0 (`web/public/changelog.atom`)
- Include version, date, and summary of changes per release

4.2 Add feed generation to `build:web` or a dedicated `npm run docs:feed` script

4.3 Add CI drift check: feeds must match committed state

4.4 Link feeds from site footer and `llms.txt`

### Gap 5: Release notes automation (Low)

5.1 Create `scripts/generate-release-notes.ts`:
- Read `CHANGELOG.md` latest section
- Read git log since last tag for PR numbers/titles
- Generate GitHub Release notes markdown

5.2 Integrate into `.github/workflows/release.yml`:
- After successful npm publish, generate release notes
- Create GitHub Release with `gh release create`
- Close milestone and release issue (or mark for manual completion)

5.3 Add CI drift check: changelog must be updated before tagging

## Validation

- `npm run lint` passes
- `npm run build` passes
- `npm test` passes
- CI drift checks for generated docs, sitemap, changelog feeds pass
- New GitHub Actions workflows pass on `main` and PRs

## ADR references

- ADR-0001 (cooperative governance boundary) — docs site and demo must not imply sandbox capabilities
- ADR-0018 (branching and release model) — one issue → one branch → one PR
- ADR-0029 (web design system) — docs site styling must follow custom CSS + headless primitives
- ADR-0036 (opt-in telemetry) — docs site must not include third-party analytics
