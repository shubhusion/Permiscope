# 50. Report output is sanitized at every field, errors never echo log content

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0043](./0043-permiscope-report.md), [ADR-0007](./0007-redaction-model.md), issue #342 (audit remediation)

## Context

ADR-0043 promised "redacted by default" and "entry content is never echoed in errors".
The audit found gaps: quoted env assignments leaked their second word as the command
label; the free-text `reason` (into which policy/validator error messages flow) was copied
verbatim into `--json` regardless of `--raw`; malformed URLs fell back to returning the raw
input including userinfo; verifier errors interpolated raw values (parse snippets, sequence
strings, keyIds); `report` verified one snapshot and read a second (TOCTOU);
`--since` accepted impossible dates (`2026-02-30` → March) and absurd magnitudes; missing
flag values were silently ignored by the CLI; and `redactSensitive` only matched whole
values, missing embedded `Bearer …`/`token=…` secrets and crashing on circular arrays.

## Decision

- **Summaries**: quote-aware command tokenization (env assignments skipped whole) and an
  allowlisted executable label; URL labels are host-only (parse failure → `unknown`, never
  raw input); MCP server/tool labels, `host_capability` and default summaries pass a
  safe-label check (shape + secret-shape rejection); secret-shaped path components
  (`ghp_…`, `sk-…`, `Bearer …`, very long tokens) become `unknown`.
- **Fields**: in default (non-`--raw`) output, `reason` is omitted entirely and
  host/tool/actionName are safe-labelled; `reasonCode` must match `^[A-Z0-9_]+$`.
  `--raw` remains the explicit verbatim opt-in.
- **Verifier errors**: never interpolate unparsed values — parse errors report position
  only, sequence/keyId echoes appear only when numeric or shape-valid.
- **Snapshot consistency**: report verify+read is retried until two consecutive
  verification/read pairs agree; a log that keeps changing is reported invalid rather
  than labelled with a stale verification.
- **`--since`**: relative magnitudes must produce a finite, non-negative-range date; ISO
  dates must round-trip as real calendar dates and not be in the future. CLI flag parsing
  is strict: missing values, positionals, unknown flags, and `--json`+`--out` exit 2.
- **`redactSensitive`**: free-text secret patterns (Bearer, JWT, `key=value`, token
  prefixes) redacted inside strings; broader sensitive key list; circular structures
  (including arrays) terminate as `[circular]`.

## Consequences

- Shareable default artifacts (terminal/HTML/JSON/stderr) cannot carry logged command
  text, reasons, userinfo, or verifier-echoed fragments; only `--raw` shows them, with the
  existing stderr warning.
- Some legitimate labels become `unknown` (exotic executable names, long MCP tool names);
  the underlying records remain available via `audit show --json` / `--raw`.
- Error messages lose some debugging detail (no parser snippets) by design; line/segment
  positions remain.

## Alternatives

- **Redact secrets in `reason` instead of dropping it** — rejected: free-text reasons from
  policy errors are unbounded; omission in default output is predictable, `--raw` covers
  debugging.
- **Hold the audit lock during report reads** — rejected: report is a diagnostic over a
  live append-only log; retry-until-stable achieves consistency without blocking writers.
