# 43. `permiscope report` turns hook decisions into a shareable artifact

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0001](./0001-cooperative-governance-boundary.md), [ADR-0007](./0007-redaction-model.md), [ADR-0026](./0026-hook-decision-records.md)

## Context

The only user-visible output of a hook install was a verdict on one action, or a raw JSONL
log in `.permiscope/logs/hooks`. There was nothing to show a teammate, a reviewer or an
auditor, and nothing that carried a project's governance story into a place other engineers
already look. The signed hook decision log already contains everything a summary needs.

## Decision

- Add `permiscope report` as a read-only command over the hook decision log
  (`PERMISCOPE_HOOK_LOG_DIR` or the default `.permiscope/logs/hooks`). It writes nothing
  except the file named by `--out`.
- Default output is a one-line terminal summary:
  `184 actions · 3 blocked · 2 approvals · chain verified ✓`.
  `--out report.html` writes a self-contained HTML file (inline styles, no scripts, no
  external requests). `--json` prints the same data as one JSON document for CI.
- **Redacted by default.** A command is summarised as `run_command (git)`, a URL as
  `call_api (example.com)`, and a path relative to the workspace. The hook log stores the
  full command string, and agents routinely run commands carrying credentials; a shareable
  artifact must not become a credential leak. `--raw` is the explicit opt-in, prints a
  warning on stderr, and is marked in the HTML.
- The chain is verified over the **whole** log, not just the reporting window. An invalid
  chain exits `2` and the report is labelled INVALID — it can never say "verified" when it
  is not. Tamper details name the segment/entry from the verifier; entry content is never
  echoed in errors.
- An empty or missing log is a valid empty report (exit `0`): nothing governed yet is not
  an error.
- `--since` accepts relative windows (`24h`, `7d`, `30d`, also `m`/`w`) and ISO dates;
  unknown values exit `2` with usage.

## Consequences

- A project can attach one self-contained HTML file to a PR or incident review and the
  reader can re-run `permiscope verify` against the same log.
- The report proves decisions, not execution (ADR-0026 boundary unchanged).
- `--raw` output must be treated as sensitive; the warning is printed on every raw run.

## Alternatives

- **Print the raw log (`audit show --json`)** — already exists; it is an inspection tool,
  not a shareable artifact, and it echoes logged command text.
- **Verify only the reporting window** — rejected: an attacker who edits an older record
  would pass a windowed report.
- **Fail without writing any output on a broken chain** — rejected for `--json`/`--out`:
  an explicitly INVALID-labelled artifact is more useful for incident review than no
  artifact, provided it can never claim verification.
