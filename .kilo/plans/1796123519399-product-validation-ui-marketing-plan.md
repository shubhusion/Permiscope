# Plan: Validate, polish, and launch Permiscope (2.2.0)

## BLOCKER (do first): permanent fix for the Windows "open npm" modal

**Root cause (confirmed):** `C:\Program Files\nodejs\` contains an **extensionless** Unix
script `npm` (and `npx`) but is **missing `npm.cmd` / `npm.ps1` / `npx.cmd`**. That
extensionless file is **earlier in PATH** than
`C:\Users\shubh\AppData\Roaming\npm\`, so PowerShell resolves the literal name `npm` to it
and Windows ShellExecutes it → the "How do you want to open this file?" dialog. A
`npm.cmd` added under `C:\Users\shubh\AppData\Roaming\npm\` is shadowed by the earlier
Program Files entry, which is why the modal persists.

**Status after Node 26 install (checked via filesystem, read-only):** still broken.
`C:\Program Files\nodejs\` root now contains only extensionless `npm`, extensionless `npx`,
and `npx.ps1` — **still no `npm.cmd`, `npm.ps1`, or `npx.cmd`**. The Node 26 install did not
recreate the `.cmd` shims (they live only under
`C:\Program Files\nodejs\node_modules\npm\bin\`). So `npm` still resolves to the extensionless
script and the modal persists. `bash` is disabled in plan mode, so `npm --version` could not be
executed to confirm at runtime.

**Permanent fix (needs an elevated/Administrator shell — guaranteed):**

- **Option A (recommended, guaranteed) — Put the `.cmd` shims in Program Files.** In an
  **Administrator** PowerShell:
  ```powershell
  Copy-Item "$env:APPDATA\npm\npm.cmd" "C:\Program Files\nodejs\npm.cmd" -Force
  Copy-Item "$env:APPDATA\npm\npx.cmd" "C:\Program Files\nodejs\npx.cmd" -Force
  ```
  `npm.cmd` there resolves `node "%~dp0node_modules\npm\bin\npm-cli.js"` (that file exists in
  Program Files). A `.cmd` in the same directory wins over the extensionless `npm` via PATHEXT.
  Open a **new** terminal; `npm --version` should print a version with no dialog.
- **Option B — Clean reinstall of Node (elevated).** Uninstall Node, delete
  `C:\Program Files\nodejs` if it remains, then install Node LTS from the official installer
  (run as Administrator). A clean install recreates all six shims. A plain "Repair" over the
  current partial state has already failed once, so prefer uninstall → clean → install.
- **Option C (no-admin workaround) — Reorder PATH** so a directory with a valid `npm.cmd`
  (e.g. `%APPDATA%\npm`) is **before** `C:\Program Files\nodejs`, then open a new terminal.

**Do NOT** rely on deleting the extensionless `npm`/`npx` alone; the `.cmd` files are what make
`npm` resolvable, and deletion needs admin too.

**Implementation note:** this is a system change outside the repo and needs elevation. Switch to
an implementation-capable agent (or run Option A yourself). After it is done, re-run the
verification gates in a **new** terminal; the agent sandbox does not persist file writes, so
`npm run docs:llms` must be run by the user/CI to update `llms.txt` (the committed copy still
lacks the new `positioning.md` entry).

## Goal
Move Permiscope from "well-engineered but unvalidated" to a validated, marketable product by
running three parallel tracks: **(A) ship 2.2.0**, **(B) run the 5-developer feasibility trial**,
**(C) raise UI/UX quality**, **(D) run a focused marketing push**. Feasibility is the gate that
decides whether to keep investing; UI and marketing serve that gate, not the other way around.

## Decisions locked (from user)
- Ship **2.2.0 to npm now**, then run the trial against the live release. The
  `docs/validation/trial-plan.md` "do not publish before the decision" hold rule is removed.
- Run **all three tracks in parallel**; 2.2.0 release is the only hard prerequisite for B and D.
- Respect repo governance: one issue → branch `<type>/<issue>-<slug>` → PR → green CI → squash
  merge (ADR-0018). Name the relevant ADR in every PR. Never commit to `main`.

## Relevant ADRs / references
- ADR-0001 cooperative-governance boundary (keep "not a sandbox" honesty in all copy)
- ADR-0018 branching & release model; `docs/releases.md#normal-release`
- ADR-0024 accessibility gate (WCAG 2.2 AA axe) — do not regress
- ADR-0029 web design system (tokens + headless primitives, custom CSS)
- ADR-0030 build-time snippet highlighting
- ADR-0035 red-team gate; ADR-0036 opt-in telemetry

---

## Track A — Ship 2.2.0 (prerequisite for B + D)

1. **Release hygiene.** In one `chore/release-2.2.0` PR:
   - Move `CHANGELOG.md` `[Unreleased]` items under a dated `## [2.2.0]` heading.
   - Update `README.md` release-status block: drop the "v2.2.0 (unreleased)" qualifiers now that
     the features ship (shared policy files, signed hook records, `policy show`/`audit show`,
     OpenCode approval modes, hook-log env vars, `doctor`, eval 62/62, TypeDoc/llms).
   - Update `ROADMAP.md` status line: 2.2.0 released; move merged items out of "targets v2.2.0".
   - Confirm `package.json` version is `2.2.0` (already set).
2. **Update the trial hold rule.** In `docs/validation/trial-plan.md`, delete the "Do not publish
   a release before the decision" line and the "Run this after v2.2.0 tooling is merged"
   precondition; replace with "Run against the published `permiscope@2.2.0`."
3. **Run the full verification gate** (AGENTS.md list): `lint`, `build`, `test`, `eval`,
   `redteam`, `typecheck:web`, `typecheck:plugins`, `build:web`, `build:esm`, `build:opencode`,
   `check:package`, `e2e`, `smoke:package`, `npm audit --audit-level=moderate`,
   `test:a11y`. Fix any drift (regenerate `npm run docs:api` and `npm run docs:llms`).
4. **Publish.** Merge to `main` with green CI; the release workflow uses npm Trusted Publishing
   with provenance (do not add tokens). After publish, tag the release commit and verify
   `npm view permiscope version` returns `2.2.0`. Do not move the tag afterward.
5. **Post-release smoke.** `npx permiscope@2.2.0 --demo`, `permiscope init`, `doctor --report`,
   `permiscope eval` from a clean temp dir (mirror `scripts/trial-pack.ts`).

**Done when:** `permiscope@2.2.0` is live on npm, docs/CHANGELOG/ROADMAP reconciled, CI green.

---

## Track B — Five-developer feasibility trial (the go/no-go gate)

Owner: issue **#218** (P0). Use `docs/validation/trial-plan.md` + `trial-brief.md`.

1. **Recruit 5 external devs** (not contributors): ≥2 daily coding-agent users, ≥1 Python/MCP.
   Source via GitHub Discussions, X/LinkedIn, Reddit (r/LocalLLaMA, r/ChatGPTCoding),
   HN "Show HN" once 2.2.0 is live. Offer the 20-minute ask from #218.
2. **Run each session** per protocol: silent 20-min observation (note hesitation, what they copy,
   whether they open docs) → answer + record verbatim → run `--demo` → govern one real action →
   return next day and govern one more unaided.
3. **Record** each participant in the trial-plan table (issue comment per dev; redact creds/paths).
4. **Score go/no-go:** Go = ≥3/5 complete a governed action unaided, ≥2 return next day,
   ≥1 files an issue/PR. No-go = keep as library/portfolio, stop product framing, no further
   release-by-default.
5. **Record the decision** in `ROADMAP.md` with date + observed counts (not opinion).

**Done when:** 5 sessions run, table filled, go/no-go written to `ROADMAP.md`.

---

## Track C — UI/UX quality (serves the trial + conversion)

1. **Self-hosted terminal demo video (#217).** Record `npx permiscope --demo` + one governed
   action as a short silent MP4/GIF under `web/public/` (no third-party embed — preserves
   no-phone-home posture). Add a `DemoVideo` section to `web/src/Landing.tsx` near the hero, with
   `prefers-reduced-motion` fallback (poster image) and a caption. Keep the WCAG AA axe gate green
   (ADR-0024) and use existing tokens (ADR-0029).
2. **Trial-driven onboarding fixes.** Convert trial "hesitation points" into concrete UI fixes:
   empty-state copy, a "govern one real action" guided step, clearer copy-feedback, and
   docs-link placement. Prioritize by observed friction, not guesses.
3. **Console honesty/polish.** Keep public console fixture-labelled; improve first-run guidance
   and the mobile topbar/overflow already flagged in #173/#175. No backend.
4. **Optional (only if trial shows taste risk):** a light-theme toggle via `tokens.css`
   custom properties. Treat as stretch, not required.

**Done when:** demo video ships on the landing page, trial-friction fixes merged, a11y + layout
regression tests pass across the four existing viewports.

---

## Track D — Marketing push (2.2.0)

1. **Refresh launch post.** Replace historical `docs/launch-post.md` with a 2.2.0 announcement
   (new features, 62/62 eval, "cooperative governance, not a sandbox" honesty, 60-second demo,
   links to trial/feedback). Keep the "what it does not do" section.
2. **Positioning/comparison page.** Add `docs/positioning.md` (linked from README + landing):
   honest comparison vs native host permission modes and vs containers/VM sandboxes; state the
   wedge (one policy + signed evidence across hosts) and the boundary (ADR-0001).
3. **Wire the funnel.** `web/src/analytics.ts` events exist but need an endpoint. Document
   `VITE_ANALYTICS_URL` in `docs/hosting.md`; keep it opt-in and third-party-free by default.
   Do not add phone-home to the npm package.
4. **Distribute.** Publish "Show HN" + relevant subreddits + X/LinkedIn + GitHub Discussions once
   2.2.0 is live; link the demo video and trial ask. Update `docs/feedback.md` if channels change.
5. **SEO/metadata check.** Confirm OG/Twitter/JSON-LD in `web/index.html` reflect 2.2.0; regenerate
   banner if versioned.

**Done when:** 2.2.0 post + positioning page merged, funnel documented, launch distributed, SEO
metadata current.

---

## Sequencing & dependencies
- **A first** (everything references live 2.2.0). B and D start the day A publishes.
- **C** can start immediately in parallel (video can be recorded against a local build of 2.2.0).
- **B** gates further product investment: if no-go, freeze D expansion and C stretch items,
  keep the project as a library/portfolio artifact.

## Risks
- Native hosts (Claude Code/Cursor/Codex) shipping their own permission systems may squeeze the
  wedge — the trial + positioning page must surface this honestly.
- Solo maintainer bandwidth across 3 tracks: cap C stretch (light theme) and D to the listed items.
- Publishing 2.2.0 before trial contradicts the old rule — mitigated by user decision + doc update.
- Static GitHub Pages hosting cannot run the analytics endpoint; keep it deployer-supplied.

## Validation
- Track A: full AGENTS.md gate + post-publish smoke (`trial-pack` steps) on the live version.
- Track B: completed recording table + go/no-go entry in `ROADMAP.md`.
- Track C: `test:a11y` (axe WCAG AA), layout regression tests at 4 viewports, `build:web`.
- Track D: `npm run docs:api` / `docs:llms` drift check clean; links resolve; metadata validates.

## Out of scope (unless user asks)
- Multi-host/distributed audit, Redis/Postgres budget stores, per-principal sidecar tokens/TLS
  (ROADMAP "Next").
- A full docs site framework (`docs/site-outline.md` is explicitly not a commitment).
- Rebranding away from the dark-terminal aesthetic beyond the optional light toggle.