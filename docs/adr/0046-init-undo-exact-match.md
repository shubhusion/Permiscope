# 46. `init --undo` removes only byte-identical entries

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0032](./0032-cli-host-detection.md), [ADR-0045](./0045-cursor-shell-matcher.md)

## Context

`permiscope init` merges a Permiscope entry into a host config file shared with the user's
and teammates' own hooks, and there was no way to take it back. A security tool that edits
agent configuration needs a one-command, exact undo — and must never guess at an entry a
human may have edited since.

## Decision

- Add `permiscope init --undo [--host=<host>] [--yes]`, mirroring `init`'s interaction
  model (preview, confirm unless `--yes`, host detection/`--host`).
- Undo is **exact-match removal**: an array entry is removed only when its parsed JSON is
  identical to an entry the host templates write (`HOST_CONFIGS`). Everything else is kept
  and reported (`kept:` lines name the arrays that retained entries).
- If an entry carries a Permiscope marker (`permiscope@latest`, `permiscope hook`,
  `permiscope-opencode-plugin`) but is not identical to a template entry, undo **refuses**,
  names the file line where the marker appears, and changes nothing. Hand-edited entries are
  a human decision, not a merge conflict to resolve silently.
- Containers emptied by removal are pruned. When only template scaffolding remains (e.g.
  Cursor's `"version": 1`), the file `init` created is deleted again, so a clean
  init→undo round-trip restores the original bytes (for files `init` itself formatted) or
  removes the created file.
- Missing file is a no-op with a clear message; malformed JSON refuses rather than guessing.
- Publish `docs/hook-coverage.md` as the canonical host × capability matrix, with
  unverified claims marked unverified, linked from README, `docs/hooks.md`, the docs index
  and the VitePress sidebar. `docs/hooks.md` keeps only a summary to avoid two matrices
  drifting apart.

## Consequences

- Undo cannot corrupt a shared config: worst case it refuses and explains why.
- Reordering keys in a Permiscope entry by hand makes it "hand-edited" and blocks undo
  until a human removes or restores it — fail-closed by design.
- Template changes (ADR-0045 removed Cursor's matcher) mean undo only recognises entries
  written by the current templates; entries written by older versions hit the refusal path
  and name their line. That is intentional: after ADR-0045 the known fix for an old Cursor
  entry is deleting its matcher line, which a human should do consciously.

## Alternatives

- **Rewrite the file from a stored pre-init snapshot** — rejected: snapshots go stale,
  break when teammates edit meanwhile, and delete their work.
- **Remove anything containing "permiscope"** — rejected: a teammate's hook that mentions
  Permiscope, or a hand-tuned timeout, would be silently deleted or mangled.
- **Store a manifest of written entries at init time** — rejected for now: another state
  file to keep in sync; exact template matching needs no state and works for installs that
  predate undo.
