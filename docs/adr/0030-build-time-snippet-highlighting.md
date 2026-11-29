# 30. Build-time snippet highlighting and host-specific onboarding prompts

- Status: Accepted
- Date: 2026-11-29

## Context

The landing page teaches three things at once: how to install Permiscope, how to let an agent install the host hooks, and how to call the adapter from application code. The original page used one long prompt containing four different host configurations and plain `<pre>` blocks with no highlighting. That made the most important onboarding artifact hard to scan and forced every developer to copy configuration they did not need.

Highlighting in the browser was also considered. Shiki's prebuilt web bundle is roughly 695 KB gzipped; even a fine-grained runtime highlighter would add JavaScript to a page whose content is entirely static. A styled code-block component would conflict with ADR-0029.

## Decision

- Define onboarding snippets as plain constants in `web/src/snippets.ts`: one short, host-specific agent prompt per host, plus TypeScript, Python, HTTP and MCP quickstart examples.
- Highlight those constants **at build time** with Shiki's fine-grained core (`shiki/core`, four language grammars, one theme). A small Vite plugin exposes the generated HTML through a virtual module; Shiki remains a devDependency and no highlighter code ships in `dist/web/assets/*.js`.
- Inject the generated HTML only from our own constants. It is never derived from user or network input.
- Use one local, headless `Tabs` component for the package-manager, host and language pickers. Keep the hand-rolled implementation from ADR-0029 rather than adding a UI kit.
- Generate each agent prompt from structured config objects with `JSON.stringify(config, null, 2)` so the displayed JSON and the copied prompt cannot drift.

## Consequences

- The landing bundle stays small; syntax colouring costs build time instead of visitor bandwidth.
- Changing a snippet requires editing one constant file; generated markup is rebuilt and covered by an assertion that Shiki does not leak into client chunks.
- Each host gets a short, focused prompt. Copying sends only the selected host's config.
- The local tabs remain the single keyboard/focus pattern on the page; no additional runtime dependency is needed.
- Highlighted output carries Shiki's inline styles, which the landing CSS overrides for background so panels keep the shared design tokens.

## Alternatives

- **Runtime Shiki or `react-shiki`** — rejected: hundreds of KB gzipped for static text.
- **`prism-react-renderer` at runtime** — rejected: smaller, but still ships a highlighter for content that never changes.
- **Plain `<pre>` blocks** — rejected: the original problem; JSON structure and signatures were hard to scan.
- **A styled code-block component library** — rejected by ADR-0029: visual mismatch and unnecessary dependency.
