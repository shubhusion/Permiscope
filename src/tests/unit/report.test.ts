import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AuditLogEntry } from '../../core/types';
import {
  buildEntries,
  buildReportFromDir,
  parseSince,
  renderHtml,
  renderTextSummary,
  ReportData,
} from '../../cli/report';
import { createHookDecisionRecorder } from '../../hooks/decisions';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const SECRET = 'super-secret-token-123';

function fabricated(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    timestamp: '2026-12-14T11:00:00.000Z',
    agentId: 's1',
    action: {
      actionName: 'run_command',
      parameters: { command: `curl -H "Authorization: Bearer ${SECRET}" https://example.com` },
      agentId: 's1',
      timestamp: new Date('2026-12-14T11:00:00.000Z'),
    },
    decision: 'ALLOW',
    phase: 'DECISION',
    hook: {
      host: 'claude-code',
      tool: 'Bash',
      verdict: 'allow',
      hostEffect: 'allow',
      reason: 'Permiscope allowed',
      reasonCode: 'ALLOWED',
    },
    ...overrides,
  };
}

describe('parseSince', () => {
  test('accepts relative windows', () => {
    expect(parseSince('24h', NOW).toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(parseSince('7d', NOW).toISOString()).toBe('2026-12-07T12:00:00.000Z');
    expect(parseSince('30d', NOW).toISOString()).toBe('2026-11-14T12:00:00.000Z');
  });

  test('accepts an ISO date and rejects unknown forms', () => {
    expect(parseSince('2026-12-01', NOW).toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(parseSince('2026-12-01T06:00:00Z', NOW).toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(() => parseSince('last-week-ish', NOW)).toThrow(/Invalid --since/);
    expect(() => parseSince('', NOW)).toThrow(/Invalid --since/);
  });
});

describe('report redaction', () => {
  test('a logged bearer token never appears without --raw', () => {
    const entries = buildEntries([fabricated()], {
      since: new Date('2026-12-13T00:00:00Z'),
      now: NOW,
      raw: false,
      workspaceRoot: process.cwd(),
    });
    expect(entries[0].summary).toBe('run_command (curl)');
    expect(JSON.stringify(entries)).not.toContain(SECRET);
    expect(JSON.stringify(entries)).not.toContain('Authorization');
  });

  test('--raw includes the logged command verbatim', () => {
    const entries = buildEntries([fabricated()], {
      since: new Date('2026-12-13T00:00:00Z'),
      now: NOW,
      raw: true,
      workspaceRoot: process.cwd(),
    });
    expect(entries[0].summary).toContain(SECRET);
  });

  test('a network call is summarised by host only, with no scheme', () => {
    const entry = fabricated({
      action: {
        actionName: 'call_api',
        parameters: { url: 'https://example.com/path?token=abc' },
        agentId: 's1',
        timestamp: NOW,
      },
    });
    const [row] = buildEntries([entry], {
      since: new Date('2026-12-13T00:00:00Z'),
      now: NOW,
      raw: false,
      workspaceRoot: process.cwd(),
    });
    expect(row.summary).toBe('call_api (example.com)');
  });

  test('entries outside the window are excluded', () => {
    const inside = fabricated();
    const outside = fabricated({ timestamp: '2026-11-01T00:00:00.000Z' });
    const entries = buildEntries([outside, inside], {
      since: parseSince('7d', NOW),
      now: NOW,
      raw: false,
      workspaceRoot: process.cwd(),
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].timestamp).toBe(inside.timestamp);
  });
});

describe('report HTML', () => {
  const report: ReportData = {
    generatedAt: NOW.toISOString(),
    since: '2026-12-13T12:00:00.000Z',
    logDir: '.permiscope/logs/hooks',
    raw: false,
    total: 1,
    allowed: 1,
    blocked: 0,
    approvals: 0,
    byHost: { 'claude-code': 1 },
    byReasonCode: { ALLOWED: 1 },
    chainValid: true,
    chainErrors: [],
    signatures: { verified: 0, unsigned: 1, missingKey: 0, invalid: 0 },
    entries: [
      {
        timestamp: '2026-12-14T11:00:00.000Z',
        host: '<script>alert(1)</script>',
        tool: 'Bash',
        actionName: 'run_command',
        decision: 'ALLOW',
        summary: 'run_command (curl)',
      },
    ],
  };

  test('is self-contained: no scripts, links or external URLs', () => {
    const html = renderHtml(report);
    expect(html).not.toContain('<script src');
    expect(html).not.toContain('<link');
    expect(html).not.toContain('http');
    expect(html).toContain('chain verified');
  });

  test('escapes entry content', () => {
    const html = renderHtml(report);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  test('an invalid chain is labelled INVALID, never verified', () => {
    const html = renderHtml({
      ...report,
      chainValid: false,
      chainErrors: ['Segment 1: hash mismatch'],
    });
    expect(html).toContain('INVALID');
    expect(html).not.toContain('chain verified');
    expect(renderTextSummary({ ...report, chainValid: false })).toContain('INVALID');
  });
});

describe('buildReportFromDir', () => {
  let workspace: string;
  let logDir: string;

  beforeEach(async () => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-report-'));
    logDir = path.join(workspace, '.permiscope', 'logs', 'hooks');
    const recorder = createHookDecisionRecorder({ directory: workspace, now: () => NOW, env: {} });
    if (!recorder) throw new Error('recorder unavailable');
    await recorder.record({
      host: 'claude-code',
      tool: 'Bash',
      sessionId: 's1',
      action: {
        actionName: 'run_command',
        parameters: { command: `curl -H "Authorization: Bearer ${SECRET}" https://example.com` },
        agentId: 's1',
        timestamp: NOW,
      },
      verdict: 'allow',
      effect: 'allow',
      reason: 'ok',
      reasonCode: 'ALLOWED',
    });
    await recorder.record({
      host: 'claude-code',
      tool: 'Write',
      sessionId: 's1',
      action: {
        actionName: 'write_file',
        parameters: { path: path.join(workspace, '.permiscope', 'policy.json') },
        agentId: 's1',
        timestamp: NOW,
      },
      verdict: 'deny',
      effect: 'deny',
      reason: 'blocked',
      reasonCode: 'GUARDRAIL_PROTECTED_PATH',
    });
    await recorder.record({
      host: 'claude-code',
      tool: 'WebFetch',
      sessionId: 's1',
      action: {
        actionName: 'call_api',
        parameters: { url: 'https://example.com' },
        agentId: 's1',
        timestamp: NOW,
      },
      verdict: 'ask',
      effect: 'ask',
      reason: 'ask first',
      reasonCode: 'APPROVAL_REQUIRED',
    });
  });

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  test('counts decisions and verifies the chain', () => {
    const report = buildReportFromDir(logDir, {
      since: parseSince('24h', NOW),
      now: NOW,
      workspaceRoot: workspace,
    });
    expect(report.total).toBe(3);
    expect(report.allowed).toBe(1);
    expect(report.blocked).toBe(1);
    expect(report.approvals).toBe(1);
    expect(report.chainValid).toBe(true);
    expect(report.byReasonCode.GUARDRAIL_PROTECTED_PATH).toBe(1);
    expect(renderTextSummary(report)).toBe(
      '3 actions · 1 blocked · 1 approval request · chain verified ✓',
    );
    expect(renderHtml(report)).toContain('1 approval request<');
    expect(renderTextSummary({ ...report, approvals: 2 })).toContain('2 approval requests');
    expect(JSON.stringify(report)).not.toContain(SECRET);
    expect(renderHtml(report)).not.toContain(SECRET);
    expect(renderHtml(report)).not.toContain('http');
  });

  test('a tampered record fails the chain and names the segment, without raw content', () => {
    const segment = path.join(logDir, 'segment-000001.log');
    const lines = fs.readFileSync(segment, 'utf-8').split('\n');
    lines[0] = lines[0].replace('ALLOW', 'BLOCK');
    fs.writeFileSync(segment, lines.join('\n'));

    const report = buildReportFromDir(logDir, {
      since: parseSince('24h', NOW),
      now: NOW,
      workspaceRoot: workspace,
    });
    expect(report.chainValid).toBe(false);
    expect(report.chainErrors.length).toBeGreaterThan(0);
    expect(renderTextSummary(report)).toContain('INVALID');
    expect(JSON.stringify(report)).not.toContain(SECRET);
    expect(report.chainErrors.join(' ')).not.toContain(SECRET);
  });

  test('a missing log is an empty report, exit-0 territory', () => {
    const report = buildReportFromDir(path.join(workspace, 'no-such-dir'), {
      since: parseSince('24h', NOW),
      now: NOW,
      workspaceRoot: workspace,
    });
    expect(report.total).toBe(0);
    expect(report.chainValid).toBe(true);
    expect(renderTextSummary(report)).toMatch(/No hook history/);
    expect(renderTextSummary({ ...report, noHistory: false })).toContain('No hook decisions since');
    const invalid = { ...report, chainValid: false };
    for (const output of [renderTextSummary(invalid), renderHtml(invalid)]) {
      expect(output).toContain('Activity unavailable');
      expect(output).toContain('INVALID');
      expect(output).not.toMatch(/No hook decisions|nothing governed|0 allowed/);
    }
  });
});
