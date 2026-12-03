# 39. Light-first web identity and decision-led landing page

- Status: Accepted
- Date: 2026-12-02
- Amends: [ADR-0029](./0029-web-design-system.md) for the visual direction and landing typography
- Relates to: [ADR-0001](./0001-cooperative-governance-boundary.md)

## Context

The public landing page previously prioritized a terminal aesthetic and installation controls.
Visitors need to see a concrete decision before choosing a setup path. The legacy shield
and terminal identity also differ across external assets and documentation.

## Decision

Use a light canvas, ink typography and a cobalt accent, with distinct semantic decision
colors. Use IBM Plex Sans for landing headings and body copy, and IBM Plex Mono for code.
Lead with an interactive, explicitly labeled sample and use the demo scenario as the
primary call to action. Keep the trust boundary adjacent to the example. Keep setup
details accessible from existing landing anchors.

## Consequences

Adopt the design incrementally, starting with the landing page. The console and docs
can adopt the shared palette in separate changes. Static deployment, React, VitePress
and existing deep links stay supported.

## Alternatives

- Retain the terminal identity and rearrange the hero. This would address hierarchy while
  continuing to use a visual direction the redesign is intended to replace.
- Replace the web framework during the redesign. The existing stack supports the proposed
  composition, responsive layout and deployment routes.
