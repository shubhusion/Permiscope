# 49. Undo/merge hardening: provenance-gated deletion, object-only matching, non-overwriting merges

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0046](./0046-init-undo-exact-match.md), issue #341 (audit remediation)

## Context

The audit found corruption modes in the config merge/undo path:

- `templateEntries` included bare scalar array elements from templates (Claude's `args`
  strings `"-y"`, `"hook"`), so undo stripped those strings out of a teammate's unrelated
  hook arguments — contradicting ADR-0046's "undo cannot corrupt a shared config".
- Skeleton deletion (file reduced to template scalars like Cursor's `"version": 1`) deleted
  files that **pre-dated** init, because nothing recorded whether init created the file.
- `mergeConfig` overwrote existing scalars with template values (`version: 2` → `1`),
  clobbered type-mismatched subtrees wholesale, and de-duplicated arrays by
  `JSON.stringify` equality, so a formatter's key reordering installed the hook twice.
- `applyInit`/`applyUndo` truncate-wrote directly, with no re-read after the (possibly long)
  interactive preview — concurrent edits in the window were silently clobbered.

## Decision

- Template matching collects **object** array elements only; scalar elements never act as
  match keys.
- `applyInit` records provenance in `.permiscope/init-state.json`
  (`{records: {<abs file>: {created, host}}}`; `created` = file absent at plan time).
  Undo deletes a skeleton-only file **only** when provenance says init created it;
  otherwise the skeleton is written back. Undo clears the record (deleting the state file
  when empty). Installs predating this record keep their file — the conservative direction.
- `mergeConfig` never overwrites an existing value: scalars and type-mismatched subtrees
  keep the user's value; only missing keys are added and arrays are appended. Array
  de-duplication uses stable (key-sorted) stringification.
- Writes are atomic (sibling temp + rename), and both apply functions re-read the target
  and refuse when it changed since the preview (`Config changed since the preview …`),
  instead of clobbering intervening edits.

## Consequences

- Undo of a pre-provenance install may leave a `{"version": 1}` skeleton file behind;
  deleting it by hand is safe and documented. (Cursor skeleton files are inert.)
- A user's `version: 2` (or any scalar setting) now survives `init` unchanged; templates
  can only *add* keys/entries, which matches "merge, never remove" from ADR-0032.
- Re-running `init` after a formatter re-sorts keys no longer duplicates the hook entry.
- The state file lives under `.permiscope/` (already the gitignored governance directory);
  governed writes to it are protected-path-blocked like the rest of `.permiscope/`.

## Alternatives

- **Store a full pre-init snapshot** — rejected in ADR-0046 and again here: stale snapshots
  delete teammates' intervening work.
- **Never delete skeleton files** — rejected: init-created files should round-trip to
  absence (the #330 acceptance); provenance distinguishes the two cases.
- **Overwrite scalars but warn** — rejected: a warning in a config merge is not consent;
  keeping the user's value is silent but safe, and `init` previews the full result.
