import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AuditLogEntry } from '../../core/types';
import {
  buildEntries,
  commandLabel,
  parseSince,
  renderTextSummary,
  ReportData,
} from '../../cli/report';
import { AuditLogger, redactSensitive } from '../../logging/AuditLogger';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const SECRET = 'SECRET999xyz';

function fabricated(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    timestamp: '2026-12-14T11:00:00.000Z',
    agentId: 's1',
    action: {
      actionName: 'run_command',
      parameters: { command: 'npm test' },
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
      reason: 'ok',
      reasonCode: 'ALLOWED',
    },
    ...overrides,
  };
}

const window = { since: new Date('2026-12-13T00:00:00Z'), now: NOW, workspaceRoot: process.cwd() };

describe('report hardening (#342)', () => {
  test('commandLabel respects quoted env assignments', () => {
    expect(commandLabel(`TOKEN="correct horse battery" curl https://example.com`)).toBe('curl');
    expect(commandLabel(`NAME="John Smith" git status`)).toBe('git');
    expect(commandLabel('AWS_SECRET_ACCESS_KEY=abc123 aws sts')).toBe('aws');
    expect(commandLabel('git status')).toBe('git');
  });

  test('non-raw report never carries the free-text reason', () => {
    const entry = fabricated({
      hook: {
        host: 'claude-code',
        tool: 'Bash',
        verdict: 'deny',
        hostEffect: 'deny',
        reason: `Permiscope blocked: Bearer ${SECRET} in reason`,
        reasonCode: 'BLOCKED',
      },
    });
    const [row] = buildEntries([entry], { ...window, raw: false });
    expect(JSON.stringify(row)).not.toContain(SECRET);
    expect(row.reason).toBeUndefined();
    const [rawRow] = buildEntries([entry], { ...window, raw: true });
    expect(rawRow.reason).toContain(SECRET);
  });

  test('malformed URL userinfo is not disclosed', () => {
    const entry = fabricated({
      action: {
        actionName: 'call_api',
        parameters: { url: `https://user:${SECRET}@host:badport/` },
        agentId: 's1',
        timestamp: NOW,
      },
    });
    const [row] = buildEntries([entry], { ...window, raw: false });
    expect(row.summary).toBe('call_api (unknown)');
    expect(row.summary).not.toContain(SECRET);
  });

  test('host_capability and default summaries are sanitized when not raw', () => {
    const cap = fabricated({
      action: {
        actionName: 'host_capability',
        parameters: { action: `Bearer ${SECRET}` },
        agentId: 's1',
        timestamp: NOW,
      },
    });
    const [row] = buildEntries([cap], { ...window, raw: false });
    expect(row.summary).toBe('host_capability (unknown)');
    expect(row.summary).not.toContain(SECRET);
  });

  test('entries sort by instant, not string form', () => {
    const offset = fabricated({ timestamp: '2026-12-14T12:00:00+02:00' }); // 10:00Z
    const utc = fabricated({ timestamp: '2026-12-14T11:00:00.000Z' }); // 11:00Z
    const rows = buildEntries([utc, offset], { ...window, raw: false });
    expect(rows.map((r) => r.timestamp)).toEqual([offset.timestamp, utc.timestamp]);
  });

  test('empty window still surfaces an INVALID chain', () => {
    const report: ReportData = {
      generatedAt: NOW.toISOString(),
      since: '2026-12-13T12:00:00.000Z',
      logDir: '.permiscope/logs/hooks',
      raw: false,
      total: 0,
      allowed: 0,
      blocked: 0,
      approvals: 0,
      byHost: {},
      byReasonCode: {},
      chainValid: false,
      chainErrors: ['broken'],
      signatures: { verified: 0, unsigned: 0, missingKey: 0, invalid: 0 },
      entries: [],
    };
    expect(renderTextSummary(report)).toMatch(/INVALID/);
  });
});

describe('parseSince hardening (#342)', () => {
  test('rejects impossible calendar dates', () => {
    expect(() => parseSince('2026-02-30', NOW)).toThrow(/Invalid --since/);
    expect(() => parseSince('2026-13-01', NOW)).toThrow(/Invalid --since/);
  });

  test('rejects absurd relative magnitudes and future dates', () => {
    expect(() => parseSince('999999999999999d', NOW)).toThrow(/Invalid --since/);
    expect(() => parseSince('2999-01-01', NOW)).toThrow(/Invalid --since/);
  });

  test('still accepts the documented forms', () => {
    expect(parseSince('24h', NOW).toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(parseSince('2026-12-01', NOW).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('redactSensitive embedded secrets (#342)', () => {
  test('redacts bearer tokens and key=value secrets inside free text', () => {
    const out = redactSensitive(`curl -H "Authorization: Bearer abc123token" --token=xyz`);
    expect(out).not.toContain('abc123token');
    expect(out).not.toContain('xyz');
  });

  test('circular arrays do not crash', () => {
    const arr: unknown[] = [1];
    arr.push(arr);
    const out = redactSensitive(arr);
    expect(Array.isArray(out)).toBe(true);
  });
});

describe('verifier error sanitization (#342)', () => {
  async function seededLog(): Promise<string> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-sanitize-'));
    const logger = new AuditLogger(dir, false, { segmented: true, logDir: dir, env: {} });
    await logger.log({
      timestamp: NOW.toISOString(),
      agentId: 'test',
      action: {
        actionName: 'run_command',
        parameters: { command: 'npm test' },
        agentId: 'test',
        timestamp: NOW,
      },
      decision: 'ALLOW',
      phase: 'DECISION',
    });
    return dir;
  }

  test('parse errors do not echo raw log content', async () => {
    const dir = await seededLog();
    try {
      fs.appendFileSync(path.join(dir, 'segment-000001.log'), `${SECRET} trailing garbage\n`);
      const reader = new AuditLogger(dir, false, {
        segmented: true,
        logDir: dir,
        readOnly: true,
        env: {},
      });
      const report = reader.verifyReport();
      expect(report.valid).toBe(false);
      expect(report.errors.join(' ')).toMatch(/parse error/);
      expect(report.errors.join(' ')).not.toContain(SECRET);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('sequence values are echoed only when numeric', async () => {
    const dir = await seededLog();
    try {
      const forged = {
        timestamp: NOW.toISOString(),
        agentId: 'test',
        action: {
          actionName: 'run_command',
          parameters: { command: 'x' },
          agentId: 'test',
          timestamp: NOW.toISOString(),
        },
        decision: 'ALLOW',
        phase: 'DECISION',
        sequence: SECRET,
      };
      fs.appendFileSync(path.join(dir, 'segment-000001.log'), `${JSON.stringify(forged)}\n`);
      const reader = new AuditLogger(dir, false, {
        segmented: true,
        logDir: dir,
        readOnly: true,
        env: {},
      });
      const report = reader.verifyReport();
      expect(report.errors.join(' ')).not.toContain(SECRET);
      expect(report.errors.join(' ')).toMatch(/sequence invalid expected/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
