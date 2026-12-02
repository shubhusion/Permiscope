# 38. Searchable documentation site on GitHub Pages

- Status: Accepted
- Date: 2026-12-02
- Relates to [ADR-0015](./0015-fixture-backed-demo.md) and [ADR-0024](./0024-accessibility-gate.md)

## Context

The React landing page linked to Markdown on GitHub. The project needs searchable
guides under the same Pages project path while keeping the Markdown as the source
and preserving the separately generated API reference.

## Decision

Build the guides from `docs/` with VitePress. Use the built-in local search index
and publish the output beneath `/Permiscope/docs/` in the existing Pages artifact.
The guide index doubles as the site root. The sidebar follows the eight sections
in [the documentation outline](../site-outline.md). Links to repository files
outside the rendered guides point to their source on GitHub.

Pin VitePress as a development dependency. At adoption, the stable 1.6 line brings
an older Vite toolchain with unresolved audit findings. The pinned VitePress 2
prerelease uses the same Vite version as the landing page and passes the moderate
dependency audit. CI checks the guide build, and Pages checks the deployed routes.

## Consequences

Guide authors edit the same Markdown for GitHub and the hosted site. Search
runs entirely in the browser. The extra static build must finish after the landing
page build, which cleans its output directory. Prerelease upgrades require review
of the lockfile, guide links, search, and project-path deployment.

## Alternatives

- Keep the GitHub Markdown index and TypeDoc only. This preserves the smallest build,
  but users lack first-party full-text guide search.
- Use a separate generator and search service. This adds another build integration
  and service when VitePress already provides static rendering and local search.
