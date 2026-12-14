import { logDirectoryState } from './logDirectory';
import * as path from 'path';
import { AuditLogEntry } from '../core/types';
import { AuditLogger } from '../logging/AuditLogger';
import { resolveHookLogDir } from '../hooks/decisions';

/**
 * A shareable, verifiable summary of hook decisions (ADR-0043).
 *
 * Redacted by default: a command is shown as `run_command (git)`, never as the
 * logged command text, because the hook log stores the full command string and
 * agents routinely run commands carrying credentials. `--raw` is the explicit
 * opt-in and the CLI warns on stderr before printing it.
 */

export interface ReportEntry {
  timestamp: string;
  host: string;
  tool: string;
  actionName: string;
  decision: string;
  verdict?: string;
  effect?: string;
  reasonCode?: string;
  reason?: string;
  /** Redacted summary, or the logged parameters verbatim with `raw: true`. */
  summary: string;
}

export interface ReportData {
  generatedAt: string;
  /** ISO start of the reporting window. */
  since: string;
  logDir: string;
  raw: boolean;
  total: number;
  allowed: number;
  blocked: number;
  approvals: number;
  byHost: Record<string, number>;
  byReasonCode: Record<string, number>;
  /** No history has been recorded in this directory yet. */
  noHistory?: boolean;
  chainValid: boolean;
  chainErrors: string[];
  signatures: { verified: number; unsigned: number; missingKey: number; invalid: number };
  entries: ReportEntry[];
}

export interface ReportOptions {
  since?: Date;
  raw?: boolean;
  now?: Date;
  workspaceRoot?: string;
  env?: NodeJS.ProcessEnv;
}

const RELATIVE_SINCE =
  /^(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)$/i;
const UNIT_MS: Record<string, number> = {
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
  w: 604_800_000,
  week: 604_800_000,
  weeks: 604_800_000,
};

/** Parse `--since` values such as `24h`, `7d`, `30d` or an ISO date/datetime. */
export function parseSince(value: string, now: Date = new Date()): Date {
  const trimmed = value.trim();
  const invalid = () =>
    new Error(`Invalid --since value "${value}": use e.g. 24h, 7d, 30d or an ISO date`);
  const relative = RELATIVE_SINCE.exec(trimmed);
  if (relative) {
    const amount = Number(relative[1]);
    const result = new Date(now.getTime() - amount * UNIT_MS[relative[2].toLowerCase()]);
    // Reject absurd magnitudes (Invalid Date / year underflow) instead of
    // silently producing an empty report (#342).
    if (!Number.isFinite(amount) || Number.isNaN(result.getTime()) || result.getTime() < 0) {
      throw invalid();
    }
    return result;
  }
  const iso =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(
      trimmed,
    );
  if (iso) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) throw invalid();
    // Calendar round-trip: 2026-02-30 must not silently roll into March.
    const expectedUtc = Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    const check = new Date(expectedUtc);
    if (
      check.getUTCFullYear() !== Number(iso[1]) ||
      check.getUTCMonth() !== Number(iso[2]) - 1 ||
      check.getUTCDate() !== Number(iso[3])
    ) {
      throw invalid();
    }
    if (parsed.getTime() > now.getTime()) throw invalid();
    return parsed;
  }
  throw invalid();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Split a command string on unquoted whitespace (quote-aware, #342). */
function tokenizeForLabel(command: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (const ch of command) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (/\s/.test(ch)) {
      if (current) tokens.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

const SECRET_SHAPE =
  /(ghp_|gho_|github_pat_|sk-[A-Za-z0-9]|AKIA[0-9A-Z]{12}|Bearer\s|-----BEGIN|\beyJ)/i;

function looksLikeSecret(label: string): boolean {
  return SECRET_SHAPE.test(label) || label.length > 48;
}

/** A short, safe label for a free-text field in non-raw output, else 'unknown'. */
function safeLabel(value: string | undefined): string {
  if (!value) return 'unknown';
  const label = value.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(label) || looksLikeSecret(label)) {
    return 'unknown';
  }
  return label;
}

/** Executable name of a logged command, e.g. `git` for `git -C x status`. */
export function commandLabel(command: string | undefined): string {
  if (!command) return 'unknown';
  const tokens = tokenizeForLabel(command.trim());
  let index = 0;
  // Skip whole env assignments, including quoted multi-word values
  // (`TOKEN="correct horse" curl …` must not label the command "horse").
  while (index < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index])) index += 1;
  const executable = (tokens[index] ?? '').replace(/^['"]|['"]$/g, '');
  if (!executable) return 'unknown';
  const name = executable.split(/[\\/]/).pop() ?? executable;
  return safeLabel(name);
}

function relativeOrBasename(filePath: string, workspaceRoot: string): string {
  const relative = path.relative(path.resolve(workspaceRoot), path.resolve(filePath));
  const shown =
    relative &&
    relative !== '..' &&
    !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative)
      ? relative.split(path.sep).join('/')
      : path.basename(filePath);
  // Secret-shaped file/dir names are not disclosed in default output (#342);
  // ordinary names (including `.env`) stay informative.
  return shown.split('/').some(looksLikeSecret) ? 'unknown' : shown;
}

function urlLabel(url: string | undefined): string {
  if (!url) return 'unknown';
  try {
    // Host only — never userinfo, path, or query (#342).
    return safeLabel(new URL(url).host);
  } catch {
    // Malformed URLs can smuggle userinfo (`https://user:pass@host:bad/`);
    // never fall back to the raw input.
    return 'unknown';
  }
}

export function summarizeEntry(
  entry: AuditLogEntry,
  raw: boolean,
  workspaceRoot: string,
): ReportEntry {
  const actionName = entry.action?.actionName ?? 'hook_decision';
  const parameters = (entry.action?.parameters ?? {}) as Record<string, unknown>;
  let summary: string;
  switch (actionName) {
    case 'run_command': {
      const command = typeof parameters.command === 'string' ? parameters.command : undefined;
      summary = raw ? `run_command (${command ?? ''})` : `run_command (${commandLabel(command)})`;
      break;
    }
    case 'read_file':
    case 'write_file':
    case 'external_directory': {
      const target = typeof parameters.path === 'string' ? parameters.path : '';
      summary = raw
        ? `${actionName} (${target})`
        : `${actionName} (${target ? relativeOrBasename(target, workspaceRoot) : 'unknown'})`;
      break;
    }
    case 'call_api': {
      const url = typeof parameters.url === 'string' ? parameters.url : undefined;
      const serverOrTool =
        typeof parameters.serverName === 'string' && parameters.serverName
          ? parameters.serverName
          : typeof parameters.toolName === 'string'
            ? parameters.toolName
            : '';
      summary = raw
        ? `call_api (${url ?? serverOrTool})`
        : `call_api (${url ? urlLabel(url) : safeLabel(serverOrTool)})`;
      break;
    }
    case 'host_capability': {
      const target = typeof parameters.action === 'string' ? parameters.action : '';
      summary = raw
        ? `host_capability (${target || 'unknown'})`
        : `host_capability (${safeLabel(target)})`;
      break;
    }
    default: {
      const tool = entry.hook?.tool ?? actionName;
      summary = raw ? `${actionName} (${tool})` : `${safeLabel(actionName)} (${safeLabel(tool)})`;
    }
  }
  return {
    timestamp: entry.timestamp,
    host: raw ? (entry.hook?.host ?? 'unknown') : safeLabel(entry.hook?.host),
    tool: raw ? (entry.hook?.tool ?? actionName) : safeLabel(entry.hook?.tool ?? actionName),
    actionName: raw ? actionName : safeLabel(actionName),
    decision: entry.decision,
    verdict: entry.hook?.verdict,
    effect: entry.hook?.hostEffect,
    reasonCode:
      entry.hook?.reasonCode && /^[A-Z0-9_]+$/.test(entry.hook.reasonCode)
        ? entry.hook.reasonCode
        : undefined,
    // Free-text reason is dropped in default output: policy/validator error
    // messages flow into it and can carry logged content (#342). --raw only.
    reason: raw && entry.hook?.reason ? entry.hook.reason.slice(0, 200) : undefined,
    summary,
  };
}

/** Entries inside `[since, now]`, oldest first, as report rows. */
export function buildEntries(
  entries: readonly AuditLogEntry[],
  options: Required<Pick<ReportOptions, 'raw' | 'workspaceRoot'>> & { since: Date; now: Date },
): ReportEntry[] {
  return entries
    .filter((entry) => {
      const at = Date.parse(entry.timestamp);
      return !Number.isNaN(at) && at >= options.since.getTime() && at <= options.now.getTime();
    })
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .map((entry) => summarizeEntry(entry, options.raw, options.workspaceRoot));
}

function emptyVerification() {
  return {
    valid: true,
    errors: [] as string[],
    signatures: { verified: 0, unsigned: 0, missingKey: 0, invalid: 0 },
  };
}

/**
 * Build a report from a hook log directory. A missing log is an empty report,
 * not an error: nothing governed yet is a valid state. The chain is verified
 * over the whole log, not just the reporting window, so a tampered older record
 * still fails the report closed (`chainValid: false`, CLI exit 2).
 */
export function buildReportFromDir(logDir: string, options: ReportOptions = {}): ReportData {
  const now = options.now ?? new Date();
  const since = options.since ?? new Date(now.getTime() - 86_400_000);
  const raw = options.raw ?? false;
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const state = logDirectoryState(logDir);

  let rawEntries: AuditLogEntry[] = [];
  let verification = emptyVerification();
  if (state === 'unreadable') {
    verification.valid = false;
    verification.errors.push('Hook log directory could not be read');
  } else if (state === 'orphan') {
    // Segments without their manifest anchor were deleted or rolled back;
    // that is an invalid chain, not an empty log (#338).
    verification = {
      valid: false,
      errors: ['Audit log segments present but manifest is missing'],
      signatures: { verified: 0, unsigned: 0, missingKey: 0, invalid: 0 },
    };
  } else if (state === 'present') {
    try {
      const logger = new AuditLogger(logDir, false, {
        segmented: true,
        logDir,
        readOnly: true,
        env: options.env ?? process.env,
      });
      // Verify-and-read snapshot (#342): a concurrent append (or tamper swap)
      // between passes must not label T2 entries with T1 verification. Retry
      // until two consecutive verifications agree with the entries read; if the
      // log keeps changing underneath us, report it as invalid.
      let stable = false;
      for (let attempt = 0; attempt < 3 && !stable; attempt += 1) {
        const first = logger.verifyReport();
        const entries = logger.readEntries();
        const second = logger.verifyReport();
        const reread = logger.readEntries();
        verification = {
          valid: first.valid,
          errors: first.errors,
          signatures: first.signatures,
        };
        rawEntries = entries;
        stable =
          second.valid === first.valid &&
          second.entries === first.entries &&
          JSON.stringify(second.errors) === JSON.stringify(first.errors) &&
          JSON.stringify(reread) === JSON.stringify(entries);
        if (!stable && attempt === 2) {
          verification = {
            valid: false,
            errors: ['Audit log changed while reading the report'],
            signatures: first.signatures,
          };
        }
      }
    } catch {
      // Never echo parser/exception text (it can contain raw log content);
      // the CLI turns chainValid:false into exit 2 (#338).
      verification = {
        valid: false,
        errors: ['Audit log could not be read; treating the chain as invalid'],
        signatures: { verified: 0, unsigned: 0, missingKey: 0, invalid: 0 },
      };
      rawEntries = [];
    }
  }

  const decisions = rawEntries.filter(
    (entry) => entry.phase === undefined || entry.phase === 'DECISION',
  );
  const entries = buildEntries(decisions, { since, now, raw, workspaceRoot });
  const byHost: Record<string, number> = {};
  const byReasonCode: Record<string, number> = {};
  let allowed = 0;
  let blocked = 0;
  let approvals = 0;
  for (const entry of entries) {
    byHost[entry.host] = (byHost[entry.host] ?? 0) + 1;
    if (entry.reasonCode)
      byReasonCode[entry.reasonCode] = (byReasonCode[entry.reasonCode] ?? 0) + 1;
    if (entry.decision === 'ALLOW') allowed += 1;
    else if (entry.decision === 'BLOCK') blocked += 1;
    else if (entry.decision === 'REQUIRE_APPROVAL') approvals += 1;
  }

  return {
    generatedAt: now.toISOString(),
    since: since.toISOString(),
    logDir: relativeOrBasename(logDir, workspaceRoot),
    raw,
    total: entries.length,
    allowed,
    blocked,
    approvals,
    byHost,
    byReasonCode,
    noHistory: state === 'empty' || undefined,
    chainValid: verification.valid,
    chainErrors: verification.errors,
    signatures: verification.signatures,
    entries,
  };
}

/** Build a report from the configured hook log directory for a workspace. */
export function buildReport(options: ReportOptions = {}): ReportData {
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const logDir = resolveHookLogDir({ directory: workspaceRoot, env: options.env ?? process.env });
  return buildReportFromDir(logDir, { ...options, workspaceRoot });
}

export function renderTextSummary(report: ReportData): string {
  if (report.total === 0) {
    if (!report.chainValid) return 'Activity unavailable. Chain INVALID ✗';
    return report.noHistory
      ? 'No hook history recorded yet.'
      : `No hook decisions since ${report.since}.`;
  }
  const chain = report.chainValid ? 'chain verified ✓' : 'chain INVALID ✗';
  return `${report.total} actions · ${report.blocked} blocked · ${report.approvals} approval request${report.approvals === 1 ? '' : 's'} · ${chain}`;
}

/** Self-contained HTML: inline styles only, no scripts, no external requests. */
export function renderHtml(report: ReportData): string {
  const chainLine = report.chainValid
    ? 'Chain verified ✓'
    : 'Chain INVALID ✗ — do not trust this report';
  const { verified, unsigned, missingKey, invalid } = report.signatures;
  const rows = report.entries
    .map(
      (entry) =>
        `<tr><td>${escapeHtml(entry.timestamp)}</td><td>${escapeHtml(entry.host)}</td>` +
        `<td>${escapeHtml(entry.summary)}</td><td>${escapeHtml(entry.decision)}</td>` +
        `<td>${escapeHtml(entry.reasonCode ?? '')}</td></tr>`,
    )
    .join('\n');
  const errors = report.chainErrors
    .map((error) => `<li>${escapeHtml(error.slice(0, 200))}</li>`)
    .join('');
  const hosts = Object.entries(report.byHost)
    .map(([host, count]) => `<li>${escapeHtml(host)}: ${count}</li>`)
    .join('');
  const rawBanner = report.raw
    ? '<p><strong>RAW report</strong> — logged command text and paths are included verbatim. Review before sharing.</p>\n'
    : '';
  const invalidBanner = report.chainValid
    ? ''
    : `<p><strong>Chain verification failed.</strong></p><ul>${errors}</ul>\n`;
  if (!report.chainValid && report.total === 0) {
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Permiscope report</title></head>
<body><h1>Permiscope report</h1><p>${escapeHtml(renderTextSummary(report))}</p>
<p>Generated <time>${escapeHtml(report.generatedAt)}</time></p>
${invalidBanner}</body></html>`;
  }
  const emptyRow = report.entries.length
    ? rows
    : '<tr><td colspan="5">No hook decisions in this window.</td></tr>';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Permiscope report</title>
<style>
body{font-family:system-ui,sans-serif;margin:2rem;color:#111}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #ccc;padding:.35rem .5rem;text-align:left;font-size:.9rem}
th{background:#f4f4f4}
code{font-family:ui-monospace,monospace}
</style>
</head>
<body>
<h1>Permiscope report</h1>
${rawBanner}${invalidBanner}<p>${escapeHtml(renderTextSummary(report))}</p>
<p>Generated <time>${escapeHtml(report.generatedAt)}</time> · since ${escapeHtml(report.since)} · log <code>${escapeHtml(report.logDir)}</code></p>
<p>${chainLine} · signatures: ${verified} verified, ${unsigned} unsigned, ${missingKey} missing key, ${invalid} invalid · ${report.allowed} allowed · ${report.blocked} blocked · ${report.approvals} approval request${report.approvals === 1 ? '' : 's'}</p>
<h2>By host</h2>
<ul>${hosts || '<li>none</li>'}</ul>
<h2>Decisions</h2>
<table>
<thead><tr><th>Timestamp</th><th>Host</th><th>Action</th><th>Decision</th><th>Reason</th></tr></thead>
<tbody>
${emptyRow}
</tbody>
</table>
</body>
</html>
`;
}
