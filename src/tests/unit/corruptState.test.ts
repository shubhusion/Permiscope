import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AuditLogger, readEnvKeyRing } from '../../logging/AuditLogger';
import { buildReportFromDir } from '../../cli/report';
import { buildReport, readHookActivity, runDoctor, formatHookActivity } from '../../cli/setup';
import { createHookDecisionRecorder } from '../../hooks/decisions';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const SECRET = 'CORRUPTSTATESECRET999';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-corrupt-'));
}

describe('corrupt audit state (#338)', () => {
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = {
      PERMISCOPE_HOOK_LOG: process.env.PERMISCOPE_HOOK_LOG,
      PERMISCOPE_HOOK_LOG_DIR: process.env.PERMISCOPE_HOOK_LOG_DIR,
    };
    delete process.env.PERMISCOPE_HOOK_LOG;
    delete process.env.PERMISCOPE_HOOK_LOG_DIR;
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  test('read-only logger survives a corrupt manifest and reports it as invalid', () => {
    const dir = tempRoot();
    try {
      fs.writeFileSync(path.join(dir, 'manifest.json'), `${SECRET} not json`);
      let logger: AuditLogger | undefined;
      expect(() => {
        logger = new AuditLogger(dir, false, {
          segmented: true,
          logDir: dir,
          readOnly: true,
          env: {},
        });
      }).not.toThrow();
      const report = logger!.verifyReport();
      expect(report.valid).toBe(false);
      expect(report.errors.join(' ')).toMatch(/manifest/i);
      expect(report.errors.join(' ')).not.toContain(SECRET);
      expect(logger!.readEntries()).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a forged rolled-back manifest (activeSegment 0) is invalid', async () => {
    const dir = tempRoot();
    try {
      const writer = new AuditLogger(dir, false, { segmented: true, logDir: dir, env: {} });
      await writer.log({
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
      fs.writeFileSync(
        path.join(dir, 'manifest.json'),
        JSON.stringify({
          version: 1,
          activeSegment: 0,
          lastSequence: 0,
          lastHash: '0'.repeat(64),
        }),
      );
      const reader = new AuditLogger(dir, false, {
        segmented: true,
        logDir: dir,
        readOnly: true,
        env: {},
      });
      const report = reader.verifyReport();
      expect(report.valid).toBe(false);
      expect(report.errors.join(' ')).toMatch(/activeSegment/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('non-string key-ring values are dropped, never thrown mid-verify', () => {
    expect(
      readEnvKeyRing({ PERMISCOPE_AUDIT_KEY_RING: '{"v1":123,"ok":"s3cret","empty":""}' }),
    ).toEqual({
      ok: 's3cret',
    });
    expect(readEnvKeyRing({ PERMISCOPE_AUDIT_KEY_RING: '[1,2]' })).toEqual({});
  });

  test('report on a corrupt manifest is INVALID-labelled and echoes no raw content', () => {
    const dir = tempRoot();
    const ws = tempRoot();
    try {
      fs.writeFileSync(path.join(dir, 'manifest.json'), `${SECRET} not json`);
      const report = buildReportFromDir(dir, {
        since: new Date(NOW.getTime() - 86_400_000),
        now: NOW,
        workspaceRoot: ws,
        env: {},
      });
      expect(report.chainValid).toBe(false);
      expect(report.total).toBe(0);
      expect(JSON.stringify(report)).not.toContain(SECRET);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(ws, { recursive: true, force: true });
    }
  });

  test('orphan segments without a manifest are invalid, not empty', () => {
    const dir = tempRoot();
    const ws = tempRoot();
    try {
      fs.writeFileSync(path.join(dir, 'segment-000001.log'), '{}\n');
      const report = buildReportFromDir(dir, { now: NOW, workspaceRoot: ws, env: {} });
      expect(report.chainValid).toBe(false);
      expect(report.chainErrors.join(' ')).toMatch(/manifest is missing/);
      const activity = readHookActivity(ws, { PERMISCOPE_HOOK_LOG_DIR: dir });
      expect(activity.unreadable).toBe(true);
      expect(activity.chainValid).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(ws, { recursive: true, force: true });
    }
  });

  test('doctor reads the CLI version independently of the project', () => {
    const root = tempRoot();
    try {
      fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '99.88.77' }));
      const cli = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, '../../../package.json'), 'utf8'),
      );
      expect(runDoctor(root, null).find((c) => c.name === 'package')?.detail).toBe(
        'Permiscope ' + cli.version,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('doctor survives a corrupt package.json as a failed check', () => {
    const root = tempRoot();
    try {
      fs.writeFileSync(path.join(root, 'package.json'), '{bad json');
      const checks = runDoctor(root, null);
      expect(checks.find((c) => c.name === 'package')).toMatchObject({ status: 'fail' });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('doctor validates policy against the hook base policy', () => {
    const root = tempRoot();
    try {
      fs.mkdirSync(path.join(root, '.permiscope'), { recursive: true });
      fs.writeFileSync(
        path.join(root, '.permiscope', 'policy.json'),
        JSON.stringify({
          version: 1,
          scopes: [{ id: 'write_file:hook', mode: 'extend', allowedPaths: ['src'] }],
        }),
      );
      expect(runDoctor(root, null).find((c) => c.name === 'policy')?.status).toBe('ok');

      fs.writeFileSync(
        path.join(root, '.permiscope', 'policy.json'),
        JSON.stringify({
          version: 1,
          scopes: [{ id: 'write_file:default', mode: 'extend', allowedPaths: ['src'] }],
        }),
      );
      expect(runDoctor(root, null).find((c) => c.name === 'policy')?.status).toBe('fail');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('doctor --report surfaces real segmented reason codes', async () => {
    const root = tempRoot();
    try {
      const recorder = createHookDecisionRecorder({ directory: root, now: () => NOW, env: {} });
      if (!recorder) throw new Error('recorder unavailable');
      await recorder.record({
        host: 'claude-code',
        tool: 'Bash',
        sessionId: 's1',
        action: {
          actionName: 'run_command',
          parameters: { command: 'rm -rf /' },
          agentId: 's1',
          timestamp: NOW,
        },
        verdict: 'deny',
        effect: 'deny',
        reason: 'blocked',
        reasonCode: 'GUARDRAIL_COMMAND',
      });
      const report = buildReport(root, null);
      expect(report).toContain('- GUARDRAIL_COMMAND');
      expect(report).toContain('hooks governed: 1 actions governed since 2026-12-14');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('forged entries make doctor report an INVALID chain, not ok', async () => {
    const root = tempRoot();
    try {
      const recorder = createHookDecisionRecorder({ directory: root, now: () => NOW, env: {} });
      if (!recorder) throw new Error('recorder unavailable');
      await recorder.record({
        host: 'claude-code',
        tool: 'Bash',
        sessionId: 's1',
        action: {
          actionName: 'run_command',
          parameters: { command: 'npm test' },
          agentId: 's1',
          timestamp: NOW,
        },
        verdict: 'allow',
        effect: 'allow',
        reason: 'ok',
        reasonCode: 'ALLOWED',
      });
      const segment = path.join(root, '.permiscope', 'logs', 'hooks', 'segment-000001.log');
      const forged = {
        timestamp: NOW.toISOString(),
        agentId: 's1',
        action: {
          actionName: 'run_command',
          parameters: { command: 'rm -rf /' },
          agentId: 's1',
          timestamp: NOW.toISOString(),
        },
        decision: 'BLOCK',
        phase: 'DECISION',
        hook: {
          host: 'claude-code',
          tool: 'Bash',
          verdict: 'deny',
          hostEffect: 'deny',
          reason: 'forged',
          reasonCode: 'GUARDRAIL_COMMAND',
        },
      };
      fs.appendFileSync(segment, `${JSON.stringify(forged)}\n`);

      const activity = readHookActivity(root, {});
      expect(activity.chainValid).toBe(false);
      expect(activity.total).toBe(2);
      expect(formatHookActivity(activity)).toMatch(/INVALID/);
      expect(runDoctor(root, null).find((c) => c.name === 'hooks')?.status).toBe('warn');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
