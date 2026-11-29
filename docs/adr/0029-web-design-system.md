# 29. Web design system: tokens, custom CSS and headless primitives

- Status: Accepted
- Date: 2026-11-29

## Context

The public site has two surfaces: a problem-led landing page with a dark control-room identity, and a governance console. The UI audit found that the main defects were not missing components but inconsistent spacing, a compressed type scale, a CSS collision between the two surfaces, and keyboard/focus behavior.

A styled component library (shadcn/ui, MUI, Chakra UI, Ant Design) would impose its own visual language, require Tailwind or CSS-in-JS, add bundle weight and force a rewrite of CSS that already expresses the brand. A utility framework alone (Tailwind) would speed up spacing work but still means migrating hundreds of existing rules.

## Decision

- Keep **custom CSS** for both surfaces; do not adopt a styled UI kit and do not migrate to Tailwind in this pass.
- Introduce `web/src/tokens.css` as the shared source for spacing, type, line-height, font families, container/gutter, radius and elevation. New rules use tokens; ad hoc values are legacy to be migrated.
- Use **IBM Plex Sans** for body copy, **IBM Plex Mono** for code and metadata, and **Chakra Petch** for display headings. Body paragraphs are at least 16px, card body at least 14px, labels 11–12px.
- Scope surface-specific CSS: console rules are selectors under `.console`, landing rules under `.landing`. Shared base resets and brand marks remain global.
- For interactive behavior that needs more than a few lines of local code (tabs, dialogs, menus), use **headless, unstyled primitives** from Radix UI or React Aria Components. They provide keyboard and focus management without changing the visual design. The current local tab and drawer implementations remain until replaced incrementally.
- Use a small, tree-shakeable SVG icon set (Lucide or inline SVGs) instead of unicode glyphs; keep official host logos separate from UI icons, retain the product names, and add a trademark disclaimer.
- Fonts will be self-hosted (see issue #178) so the site does not depend on Google Fonts at runtime.

## Consequences

- Spacing and typography changes are token changes, reducing one-off CSS and making the two surfaces consistent.
- The `.eyebrow` collision is removed; future shared class names must be scoped or tokenized.
- No large dependency or Tailwind migration in the v2.2.0 line; the control-room identity is preserved.
- Headless primitives add a small runtime cost but improve accessibility correctness without visual lock-in.
- Self-hosted fonts add files to the web bundle but remove a third-party request.

## Alternatives

- **Adopt shadcn/ui or another styled kit** — rejected: visual mismatch, Tailwind migration, bundle weight, generic appearance.
- **Migrate to Tailwind** — deferred: useful but a rewrite, not needed to fix consistency once tokens exist.
- **Full redesign in a new framework (Next.js/Astro)** — rejected: hash routing and static hosting already work; the gains do not justify the migration.
