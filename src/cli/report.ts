import * as fs from 'fs';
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
  const relative = RELATIVE_SINCE.exec(trimmed);
  if (relative) {
    return new Date(now.getTime() - Number(relative[1]) * UNIT_MS[relative[2].toLowerCase()]);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  throw new Error(`Invalid --since value "${value}": use e.g. 24h, 7d, 30d or an ISO date`);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Executable name of a logged command, e.g. `git` for `git -C x status`. */
export function commandLabel(command: string | undefined): string {
  if (!command) return 'unknown';
  const tokens = command.trim().split(/\s+/).filter(Boolean);
  let index = 0;
  while (index < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index])) index += 1;
  const executable = (tokens[index] ?? '').replace(/^['"]|['"]$/g, '');
  if (!executable) return 'unknown';
  return executable.split(/[\\/]/).pop() ?? executable;
}

function relativeOrBasename(filePath: string, workspaceRoot: string): string {
  const relative = path.relative(path.resolve(workspaceRoot), path.resolve(filePath));
  if (
    relative &&
    relative !== '..' &&
    !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative)
  ) {
    return relative.split(path.sep).join('/');
  }
  return path.basename(filePath);
}

function urlLabel(url: string | undefined): string {
  if (!url) return 'unknown';
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0] || 'unknown';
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
      const target =
        typeof parameters.url === 'string'
          ? parameters.url
          : typeof parameters.serverName === 'string'
            ? parameters.serverName
            : typeof parameters.toolName === 'string'
              ? parameters.toolName
              : '';
      summary = raw
        ? `call_api (${target})`
        : `call_api (${target ? urlLabel(target) : 'unknown'})`;
      break;
    }
    case 'host_capability': {
      const target = typeof parameters.action === 'string' ? parameters.action : '';
      summary = `host_capability (${target || 'unknown'})`;
      break;
    }
    default: {
      const tool = entry.hook?.tool ?? actionName;
      summary = `${actionName} (${tool})`;
    }
  }
  return {
    timestamp: entry.timestamp,
    host: entry.hook?.host ?? 'unknown',
    tool: entry.hook?.tool ?? actionName,
    actionName,
    decision: entry.decision,
    verdict: entry.hook?.verdict,
    effect: entry.hook?.hostEffect,
    reasonCode: entry.hook?.reasonCode,
    reason: entry.hook?.reason ? entry.hook.reason.slice(0, 200) : undefined,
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
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .map((entry) => summarizeEntry(entry, options.raw, options.workspaceRoot));
}

function emptyVerification() {
  return {
    valid: true,
    errors: [] as string[],
    signatures: { verified: 0, unsigned: 0, missingKey: 0, invalid: 0 },
  };
}

/** Segment files exist but their manifest anchor does not. */
export function hasOrphanSegments(logDir: string): boolean {
  try {
    return fs.readdirSync(logDir).some((name) => /^segment-\d+\.(log|head)$/.test(name));
  } catch {
    return false;
  }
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
  const manifest = path.join(logDir, 'manifest.json');

  let rawEntries: AuditLogEntry[] = [];
  let verification = emptyVerification();
  const manifestExists = fs.existsSync(manifest);
  if (!manifestExists && hasOrphanSegments(logDir)) {
    // Segments without their manifest anchor were deleted or rolled back;
    // that is an invalid chain, not an empty log (#338).
    verification = {
      valid: false,
      errors: ['Audit log segments present but manifest is missing'],
      signatures: { verified: 0, unsigned: 0, missingKey: 0, invalid: 0 },
    };
  } else if (manifestExists) {
    try {
      const logger = new AuditLogger(logDir, false, {
        segmented: true,
        logDir,
        readOnly: true,
        env: options.env ?? process.env,
      });
      const report = logger.verifyReport();
      verification = {
        valid: report.valid,
        errors: report.errors,
        signatures: report.signatures,
      };
      rawEntries = logger.readEntries();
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
    return `No hook decisions since ${report.since} — nothing governed yet.`;
  }
  const chain = report.chainValid ? 'chain verified ✓' : 'chain INVALID ✗';
  return `${report.total} actions · ${report.blocked} blocked · ${report.approvals} approvals · ${chain}`;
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
<p>${chainLine} · signatures: ${verified} verified, ${unsigned} unsigned, ${missingKey} missing key, ${invalid} invalid · ${report.allowed} allowed · ${report.blocked} blocked · ${report.approvals} approvals</p>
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
