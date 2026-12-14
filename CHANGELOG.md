# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Lead the landing page with an interactive policy example and a direct link to the demo scenario.
- Add one `npm run verify` gate shared by CI and release, a `format:check` gate, lint coverage for tests/examples/config, and a Playwright typecheck; the release workflow now layers only release-specific checks on top.
- Add `npm run release:preflight` before publishing and `npm run release:verify` after publishing. Preflight checks tag, manifest, packed-file and repository alignment for core npm, the OpenCode plugin and the Python SDK; verification checks npm provenance, PyPI distributions and the GitHub release commit with artifact-specific recovery steps (#285).
- Reconcile example and issue-template version pins, the VitePress sidebar and the roadmap with the pilot evidence gate (#303, #305, #306).
- Repeat the OpenCode A/B/C comparison with pinned versions, archived transcripts and supplementary shell-fallback and compound-command probes (#286). The repeat documents a compound-command gap in the OpenCode adapter, tracked in #318.

### Fixed

- Host hooks now govern a coding agent's normal work. `Write`/`Edit` inside the workspace is allowed instead of denied by the library default, `WebFetch` asks for approval instead of being denied by a missing scope, and sensitive files ask (ADR-0042).
- Writes to `.permiscope/`, `.claude/`, `.cursor/`, `.codex/`, `.opencode/` and `opencode.json` are refused for every governed action, so an agent cannot rewrite its own policy, audit log or hook configuration. The new policy-level `protectedPaths` is enforced before scope matching and cannot be removed by a declarative policy file.
- Block gateway execution when the audit logger reports that the required INTENT write failed.
- Return an actionable 503 from the dashboard when the built console is missing, instead of serving the unauthenticated legacy fallback page.
- Align the declarative policy JSON schema with the fields the loader actually accepts, and add schema regression tests (#302).

- Keep action names visible in the mobile audit list and reserve the live overview for operational data.
- Show approval targets and expiry in the review queue, and keep decision feedback on each request.

### Added

- Report audit-chain integrity and signature coverage separately in the CLI and dashboard.
- Add opt-in typed execution and evidence results to the TypeScript adapter.
- Export `createHookPolicy`, `protectedRoots`, `isProtectedPath` and `PROTECTED_RELATIVE_PATHS` for host integrations that build their own hook entry point.
- Add `permiscope report`: a redacted, shareable summary of hook decisions (terminal line, self-contained HTML via `--out`, or `--json`), verified over the whole log and exiting `2` when the chain does not verify (ADR-0043).
- `permiscope doctor` now shows whether the hooks have ever governed anything, deriving counts from the local decision log; `doctor --json` and the redacted `doctor --report` include them (ADR-0044).

- Dashboard liveness and bounded storage readiness probes for the dashboard and sidecar.

### Removed

- Remove generated architecture artifacts, unused scenarios, legacy dashboard assets and local Node fix-up scripts; keep generated API docs, fixtures and consumed SVG assets (#301).

## [2.2.2] - 2026-12-02

See the [GitHub release](https://github.com/shubhusion/Permiscope/releases/tag/v2.2.2)
and [published artifacts](./docs/releases.md#v222-published-artifacts).

### Fixed

- Declare the OpenCode plugin repository in the npm package so npm can verify its publishing provenance.

## [2.2.1]

### Documentation

- Document how to back up, restore, and verify segmented audit evidence.

### Changed

- Align dependency audit gates at moderate severity and report explicit decision cohorts in the red-team gate.

### Added

- Guide interactive init through host selection and show the next verification command.
- Publish searchable VitePress guides at `/docs/` and link them from the landing page.

### Fixed

- Correct the Pages smoke test and make the invalid-JWT test deterministic.
- Approval requests now have unique IDs and a stable action key, and a grant is claimed
  atomically by the gateway. One human decision can authorize at most one executor
  invocation, even with concurrent waiters; a second dashboard decision receives a
  distinct `already_decided` response. Terminal records are retained until expiry so a
  spent grant cannot be revived. See
  [ADR-0037](./docs/adr/0037-approval-claims-and-execution-outcomes.md).
- Execution responses separate `outcome` from `evidenceStatus`. An INTENT write failure
  returns HTTP 500 with `failed_before_execution` and never runs the executor; a
  successful execution whose RESULT write fails returns HTTP 200 with
  `outcome: "completed"` and `evidenceStatus: "failed"` instead of disguising the
  committed side effect as a request failure. See
  [ADR-0006](./docs/adr/0006-two-phase-audit.md) and
  [ADR-0037](./docs/adr/0037-approval-claims-and-execution-outcomes.md).
- `Idempotency-Key` retries are bound to the original action name, parameters and reason.
  Reusing a key for different contents returns HTTP 409, pending work is bounded and
  returns HTTP 503 at capacity, and matching concurrent requests still coalesce.
- `permiscope verify` and `permiscope audit show` are read-only: they no longer create
  log directories or repair a stale manifest. `permiscope audit recover` performs repair
  explicitly under the writer lock after validating the manifest and candidate chain.
- The dashboard binds `127.0.0.1` by default; any non-loopback bind requires
  `PERMISCOPE_DASHBOARD_ALLOW_REMOTE=true`. The authenticated console no longer loads a
  third-party analytics script.

## [2.2.0] - 2026-12-01

See the [published artifact source references](./docs/releases.md#v220-published-artifacts).

### Fixed

- Updated the transitive `cross-spawn` dependency to 7.1.2 to address GHSA-ghv9-86vm-4v8m, a command-injection issue on Windows (#215).
- The published package now includes `eval/cases.json`, so `permiscope eval` works from an installed tarball instead of failing with a missing-file error (#215).
- Declarative policy files can no longer silently drop the `run_command` allowlist; an explicit `allowUnrestrictedCommands: true` opt-in is required. Blocked-command regex validation now rejects nested ambiguous alternations and other unsafe constructs. See [ADR-0031](./docs/adr/0031-explicit-unrestricted-commands.md) (#193).
- Approval grants are now checked and consumed atomically, so two concurrent identical actions cannot execute on one human decision. Chain verification fails closed when the audit log is missing, and docs no longer imply that `intentHash` is independently verifiable (#192).

### Added

- Low-cost docs tooling: a generated TypeDoc API reference served at `/api/`, deterministic `llms.txt`/`llms-full.txt` at the repository root and in the web build, a Reference group in the docs index, and a CI drift check. The generator discovers every page under `docs/` and uses absolute GitHub URLs so the same file works from the repository and the site. No docs framework was adopted; ADR-0029 still governs site styling (#216).
- Trial readiness: `npm run trial:pack` builds and verifies the 2.2.0 tarball in a clean sandbox (demo, `init`, `doctor --report` and the eval corpus), then leaves `dist/trial/permiscope-2.2.0.tgz` for the five-developer trial. [The trial brief](./docs/validation/trial-brief.md) documents the tarball install; the trial plan no longer assumes the npm `latest` release (#215).
- Opt-in anonymous telemetry: no request or local ID unless `PERMISCOPE_TELEMETRY=1` and `PERMISCOPE_TELEMETRY_URL` are both set, with a fixed aggregate payload, a 2-second timeout and a public disclosure. Website claim qualified to "no phone-home by default". See [ADR-0036](./docs/adr/0036-opt-in-telemetry.md) (#210).
- Human-facing CLI failures now point to a generic issue URL and `permiscope doctor --report`; hook stdout remains machine-readable JSON (#209).
- `permiscope doctor --report` produces a redacted diagnostics bundle for bug reports: versions, detected host, check statuses and reason codes, with no commands, paths, policy contents or tokens (#208).
- Discoverable feedback channels: GitHub Discussions is enabled, issue templates link to it, `docs/feedback.md` explains what to include and redact, and README/docs/landing link to it (#207).
- Reproducible red-team gate (`npm run redteam`) reporting attack success and false-positive rates, scope-precedence eval cases (corpus v1.2.0, 62/62), archived A/B/C results with a replay procedure, a five-developer trial plan and a documentation site outline. See [ADR-0035](./docs/adr/0035-redteam-gate.md) (#197, closes #137).
- Python SDK packaging is ready for PyPI (`pip install permiscope` once published), with a checkout fallback documented. The LangChain example is runnable against the public API and the stale CrewAI snippet is corrected. See [ADR-0034](./docs/adr/0034-python-sdk-distribution.md) (#196).
- The OpenCode plugin is now packaged as `permiscope-opencode-plugin`: it imports only the public `permiscope` API, is built by `npm run build:opencode`, and no longer needs a repository checkout. Publishing is still gated on explicit approval. See [ADR-0033](./docs/adr/0033-publishable-opencode-plugin.md) (#195).
- `permiscope init` detects the agent host, prints a reviewable config diff and preserves existing hooks; `permiscope doctor` checks Node, package, policy, signing and host wiring. See [ADR-0032](./docs/adr/0032-cli-host-detection.md) (#194).
- Project-task issues now default to the `enhancement` label, with guidance in `CONTRIBUTING.md` for adding security, correctness, docs, release, test and priority labels (#198).
- Detailed GitHub templates: a project-task issue template, expanded bug/feature templates with ADR, security and release sections, and a PR template that records actual verification results and docs reconciliation. `CONTRIBUTING.md` now points to them (#189).
- Host-specific agent prompts with accessible host tabs, quickstart examples for TypeScript/Python/HTTP/MCP, build-time syntax highlighting and a visible clipboard-failure state. Package-manager choice now persists and is shared by both install blocks. See [ADR-0030](./docs/adr/0030-build-time-snippet-highlighting.md) (#187).

### Changed

- Documentation now distinguishes shipped 2.1.0 behaviour from unreleased v2.2.0 features, removes stale eval counts and approval-cache claims, qualifies tampering and ReDoS claims, and adds a docs/package alignment checklist to the release procedure (#191).
- Landing visual correctness: host cards fill every row at all breakpoints, brand marks are mask-tinted and hoverable, Codex no longer has a duplicate label, internal path cards use an arrow instead of an external-link icon, new-tab links announce their behaviour, and decision examples use repo-relative paths (#185).
- Landing redesign: two-column hero with the policy card above the fold, one primary CTA, host logos with names and a trademark note, a flow diagram, a two-path integration chooser, a compact mobile prompt and SVG external-link icons (#177).
- Web architecture: the console is a lazy chunk, fonts are self-hosted, lint now covers web/plugin/script TypeScript and TSX, the OpenCode plugin has its own typecheck, and social/SEO metadata includes JSON-LD, sitemap, robots and a 1200×630 banner. Funnel events are opt-in through `VITE_ANALYTICS_URL` (#178).
- Web design system: shared spacing/type/container tokens in `web/src/tokens.css`, readable body typography, scoped console styles that no longer inherit landing rules, and ADR-0029 documenting custom CSS plus headless primitives instead of a styled UI kit (#176).
- Console accessibility: the audit drawer now traps focus, makes the background inert and restores focus on close; log rows are real buttons with accessible names, decision filters expose `aria-pressed`, and each console page has a single h1 (#175).
- Live console mode now uses the API chain instead of overwriting it with demo fixture data; eval and scenario panels are explicitly labelled as fixture corpora (#175).
- Landing content now reflects all four native integrations: OpenCode is listed in the host section and included in the agent setup prompt with repo-local plugin instructions; copyable steps use `@latest`, the console CTA says "demo", and the integration link points to the real guide. Signing claims are qualified and the demo fixture no longer approves deleting `/etc/passwd` (#174).
- Landing and console layout: hosts/agent sections now have consistent padding, the mobile header is a compact menu with correct anchor offsets, feature cards use an equal-width grid, and the console topbar no longer overflows on small screens. Layout regression tests check four viewports (#173).
- OpenCode approval behavior is now configurable with `approvalMode` (`deny`, `ask`, `passthrough`) or `PERMISCOPE_APPROVAL_MODE`; `deny` remains the fail-closed default. See [ADR-0028](./docs/adr/0028-approval-modes.md) (#170).
- OpenCode plugin now allows harmless host capabilities (skills, glob, grep, subagents, web search) explicitly, removing a false-positive denial found in post-fix validation (#165).
- OpenCode plugin now maps `external_directory` explicitly and fails closed on approval-required actions under `--auto`, preventing sensitive-file reads and external writes that were previously auto-approved (#162).
- Copyable install, demo and agent-prompt commands now use `@latest` so the live site never goes stale after a release; pinned versions remain documented for reproducible CI (#151).
- The agent setup prompt is self-contained: it embeds valid Claude Code, Cursor and Codex hook configs so an offline agent can complete setup without fetching examples (#152).

### Added

- One declarative `.permiscope/policy.json` shared by hooks, the OpenCode plugin, the sidecar, `PermiscopeAdapter` and `McpGovernor`, with `extend`/`replace` by stable scope id, strict validation, fail-closed errors and `permiscope policy show`/`validate`. See [ADR-0027](./docs/adr/0027-shared-policy-file.md) (#169).
- Signed hook decision records: every Claude Code, Cursor, Codex and OpenCode verdict is hash-chained and HMAC-signed when `PERMISCOPE_AUDIT_SECRET` is set, stored per project in `.permiscope/logs/hooks`, with `permiscope audit show` for inspection and fail-closed behavior on write failure. See [ADR-0026](./docs/adr/0026-hook-decision-records.md) (#167).
- OpenCode A/B/C validation results with baseline, native-permission and Permiscope arms, plus an honest verdict and follow-up gaps (#161).
- OpenCode V2 plugin using `permission.evaluate` and the shared hook evaluator, plus advisory Kilo Code `AGENTS.md` setup and a live agent smoke-test guide. See [ADR-0025](./docs/adr/0025-opencode-and-kilo-code.md) (#158).
- `PermiscopeAdapter` now exposes `budget`, `budgetStore` and `budgetTracker` so per-principal call/spend limits work through the primary public API (#157).
- Hero install block offers all four package managers, a direct npm link and live-region copy announcements (#153).
- Conversion-first hero with copyable install and demo commands, agent-prompt copy action and a post-demo star ask; favicon, canonical URL, Open Graph/Twitter image, aligned GitHub/npm metadata and README npm badge (#149).
- One-click onboarding: copy buttons, package-manager tabs and a copyable agent setup prompt on the landing page, mirrored in README and Getting Started (#147).
- User-first README and `docs/getting-started.md`: 60-second demo, first governed action, integration chooser and troubleshooting; landing CTA and 3-step strip point to the same path (#145).
- Centered, problem-led landing composition: real agent risks paired with their governed outcomes, with desktop and mobile layouts verified (#143).
- WCAG 2.2 AA gate: skip link, visible focus, sticky-header focus margins, larger targets and a Playwright+axe scan of both web routes in CI and Release workflows. See [ADR-0024](./docs/adr/0024-accessibility-gate.md) (#141).
- Landing page refresh: sharper hero copy, native Claude Code/Cursor/Codex hook section, community CTA and fresh SEO metadata (#138).
- Documentation index, v2.1.0 launch post and copy-pasteable hook examples for Claude Code, Cursor and Codex; curated good-first issues for newcomers (#135).

## [2.1.0] - 2026-11-28

### Added

- `permiscope hook codex` maps Codex `PreToolUse`/`PermissionRequest` calls to the shared hook evaluator, leaving approval decisions to Codex's native prompt. See [ADR-0023](./docs/adr/0023-shared-hook-evaluator.md) and [hooks docs](./docs/hooks.md) (#131).
- `permiscope hook cursor` maps Cursor's shell, file and MCP hooks to the shared hook evaluator, with fail-closed verdicts and Cursor-specific `ask` handling. See [ADR-0023](./docs/adr/0023-shared-hook-evaluator.md) and [hooks docs](./docs/hooks.md) (#129).

## [2.0.0] - 2026-11-28

### Breaking Changes

- The default `run_command` policy now uses an executable allowlist instead of a denylist. Commands such as `rm -r -f /`, `node -e`, `curl` uploads and `python -m http.server` were previously allowed; they now block unless a caller opts in. Add `allowedCommands` to a custom scope to widen it. See [ADR-0019](./docs/adr/0019-default-command-allowlist.md) (#111).
- Dashboard API requests are rejected with 401 when no bearer token is configured; the dashboard and sidecar now require a signed, strict audit log and offer explicit development opt-outs. See [ADR-0020](./docs/adr/0020-fail-closed-host-defaults.md) (#115).
- Approval grants are single-use, pending requests expire, and a governed action consumes its grant once (dry runs do not). See [ADR-0022](./docs/adr/0022-single-use-approvals.md) (#125).
- The public site root is now a landing page; the governance console lives at `#/console/*`. Older `#/logs`-style hashes still open the console (#119).

See the [migration guide](./docs/migration.md#1x--20) for upgrade steps.

### Added

- `permiscope hook` maps Claude Code PreToolUse calls to the existing policy engine, returning `allow`/`deny`/`ask` with fail-closed behavior for unknown tools and malformed input. See [ADR-0021](./docs/adr/0021-native-claude-hook.md) and [hooks docs](./docs/hooks.md) (#123).
- Tailored bug/feature issue templates, an issue-template config, and a first-contribution path in `CONTRIBUTING.md`; refreshed PR checklist, security policy and README contributor links (#121).

### Fixed

- Segmented audit recovery reconciles a head that is ahead of the manifest after a crash; migration writes atomically, refuses partial targets and honors the environment key ring; `permiscope verify` is read-only and rejects flag-like targets (#117).
- The public demo no longer fabricates results: per-category eval counts come from real failures and the audit chain is verified before the fixture is generated. `eval:fixture` and `fixture:web` now run in CI with a drift gate; host-level shadow mode is used for the rogue-agent scenario (#113).

### Changed

- Hero install block now offers all four package managers and a direct npm link; copy buttons announce success through a live region (#153).
- Hardened the Playwright runner (bounded workers, 60s timeouts, one CI retry) and suppressed expected fail-closed log noise in unit tests without hiding real errors.
- Split `ExecutionGateway.run` into focused helpers; no behavior change (#93).
- Made the approval TTL regression test deterministic on loaded CI runners (#93).
- Split JWT verification into decode/signature/claims/principal helpers; no behavior change (#95).
- Cleared all npm advisories with patched minimatch/glob overrides; CI and workflows now use Actions v6 (#97).
- File-backed shared budget store with atomic compare-and-set and fail-closed corruption handling (#99).
- Architecture decision records and `AGENTS.md` working rules, including the requirement to cite the relevant ADR (#101).
- Audit chain verification now streams the log in bounded chunks instead of loading it all (#103).
- Opt-in segmented audit logs with signed segment heads, atomic rotation and a migration CLI (#105).
- Roadmap reconciled with v1.1.0/v1.2.0 releases and pending v1.3.0 work (#107).
- ADR-0018 and explicit branching, tagging and release procedures (#109).

## [1.2.0] - 2026-11-27

This release fixes five security defects found in a self-audit before publishing:
a bearer-token leak into audit logs, strict logging that failed after the side effect,
a `/v1/decide` governance bypass, fail-open validator semantics and fail-open regex
filtering. It also publishes the first registry release that actually contains the
v1.1.0 fixes (the registry was still serving the vulnerable 1.0.2).

### Added

- Structured denial reasons via `evaluateDetailed()` and gateway result fields (#30).
- Python SDK packaging metadata (`pyproject.toml`) (#28).
- Automated Python SDK and built-web-asset tests (#33).
- First-class MCP tool-call adapter with wildcard action scopes (#42).
- Per-principal budgets with call/spend caps and `BUDGET_EXCEEDED` reason code (#43).
- Post-condition checks with `POSTCONDITION_FAILED` audit outcomes (#44).
- Verified JWT principals with role-gated policy scopes and sidecar token forwarding (#45).
- Dual CommonJS/ESM package build with `check:package` and `prepublishOnly` (#46).
- Composable typed policy builder with wildcards, roles and postconditions (#47).
- Migration guide and explicit compatibility/deprecation policy (#49).
- Deterministic fuzz tests and a repeatable benchmark script with recorded numbers (#48).
- Real-process end-to-end harness (`npm run e2e`) and manual validation checklist (#58).
- Real MCP SDK client/server integration tests via `InMemoryTransport` (#58).
- Browser/pages smoke check in the deploy workflow (#24).
- Release workflow with npm Trusted Publishing (OIDC), provenance and a tarball install/quick-start smoke test (#67).

### Changed

- Dashboard API requires a bearer token on every route and redacts log parameters by default (#26).
- Coverage thresholds raised to 70/65/72/72 (#31).
- `npm audit --audit-level=high` added to CI (#29).
- `engines.node` is now `>=24`, matching the tested matrix (#32).
- Documentation updated for v1.1.0 behavior (#28).

### Fixed

- Bearer tokens no longer enter the audit log: credentials move to `AsyncLocalStorage` request context, with recursive redaction as defence in depth (#62).
- Strict logging blocks before execution: a signed INTENT record is written first and a linked RESULT record is appended afterwards (#63).
- `ExecutionGateway.decide()` and `/v1/decide` now share principal verification, roles and budgets with execution (#64).
- Explicit `when` (skip) and `guard` (deny) scope predicates replace fail-open validator misuse (#65).
- Unsafe or invalid command regexes now fail closed at policy construction instead of being skipped (#66).
- Shadow mode moved to host-only `GatewayOptions`; action-level `shadowMode` is ignored (#68).
- File paths are re-resolved and canonicalized immediately before I/O, closing the symlink-swap TOCTOU gap (#69).
- Postconditions are documented as detection-only; results report `sideEffects` and support optional compensation (#70).
- Budgets separate attempts from executions, reserve atomically before side effects and accept an optional shared store (#71).
- `Idempotency-Key` support on `/v1/execute` with a bounded, TTL'd replay cache and concurrent deduplication (#72).
- Audit output and errors are redacted by default; raw dashboard views still scrub credential-shaped fields (#73).
- Dashboard CORS follows `PERMISCOPE_DASHBOARD_PORT`; the ignored `_agentId` adapter parameter is removed (#74).
- Sidecar bind failures reject cleanly; roadmap, Node-version and limitations docs reconciled with shipped code (#75).
- Audit head record is HMAC-signed and verified with the key ring (#27).
- GitHub Pages demo blank page caused by a case-mismatched asset base path (#24).
- High-severity dependency advisories patched (#29).
- README and docs no longer claim Node 20 support or stale dashboard behavior (#28, #32).

## [1.1.0] - 2026-11-27

### Added

- **MCP-ready governance sidecar**: loopback HTTP API (`/v1/decide`, `/v1/execute`)
  with bearer-token auth, zod validation and a 64 KB body cap. Exposed as
  `createSidecar`/`startSidecar` and `permiscope serve`. (#20)
- **Python SDK**: stdlib-only client with `decide`, `allowed` and `execute`. (#20)
- **Adversarial eval corpus**: 36 versioned cases, `permiscope eval`, a published
  **36/36 (100%)** pass rate, and a deterministic rogue-agent fixture. (#21)
- **Audit CLI**: `permiscope verify [path]` and `npm run audit:verify`. (#19)
- **Audit key rotation**: entries carry `keyId`; a key ring lets old entries stay
  verifiable after rotation. (#19)
- **React governance console** with approvals, audit stream, chain panel, eval
  scoreboard and scenario timeline, plus a read-only static demo. (#22–#24)
- `SECURITY.md`, `ROADMAP.md` and this changelog.

### Changed

- **Fail-closed path guardrails**: an `ALLOW`/`REQUIRE_APPROVAL` scope without
  `allowedPaths` now denies access. Configure explicit roots when upgrading. (#17)
- **Approval identity**: approvals are keyed to an authenticated principal supplied
  by the host via `principalProvider`; caller-provided `agentId` is no longer trusted. (#18)
- **Strict logging**: audit writes are awaited, so strict-mode failures propagate. (#18)
- Node 24+ is required for both development and the published library; earlier drafts of these notes mentioned Node 20, which was never supported by `engines.node`. (#13, corrected in #28, #32)
- Switched to TypeScript 7 native compiler with a TS 6 compatibility API for
  ts-jest and typescript-eslint. (#13)
- Added an `exports` map and coverage thresholds.

### Fixed

- Shell-injection bypasses: commands are tokenized with `shell-quote`, operators and
  nested shells are rejected, and execution uses argv without a shell. (#16)
- `wrap()` bypassing the gateway and executing twice. (#15)
- Rejections never expiring, silent pre-approval, corrupt approval cache files, and
  approval waits hanging forever without a TTY. (#18)
- Audit tail truncation being undetectable; sequence numbers and a head anchor now
  catch it. (#19)
- GitHub Pages demo blank page caused by a case-mismatched asset base path. (#24)

[Unreleased]: https://github.com/shubhusion/Permiscope/compare/v2.2.0...HEAD
[2.2.0]: https://github.com/shubhusion/Permiscope/releases/tag/v2.2.0
[2.1.0]: https://github.com/shubhusion/Permiscope/releases/tag/v2.1.0
[2.0.0]: https://github.com/shubhusion/Permiscope/releases/tag/v2.0.0
[1.2.0]: https://github.com/shubhusion/Permiscope/releases/tag/v1.2.0
[1.1.0]: https://github.com/shubhusion/Permiscope/releases/tag/v1.1.0
