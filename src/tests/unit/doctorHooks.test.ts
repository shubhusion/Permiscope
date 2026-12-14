import { buildReportFromDir } from '../../cli/report';
import nativeFs from 'fs';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildReport, formatHookActivity, readHookActivity, runDoctor } from '../../cli/setup';
import { createHookDecisionRecorder } from '../../hooks/decisions';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const SECRET = 'doctor-secret-token-456';

describe('doctor hook activity', () => {
  let root: string;
  let saved: Record<string, string | undefined>;
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-doctor-'));
    saved = {
      PERMISCOPE_HOOK_LOG: process.env.PERMISCOPE_HOOK_LOG,
      PERMISCOPE_HOOK_LOG_DIR: process.env.PERMISCOPE_HOOK_LOG_DIR,
      PERMISCOPE_TELEMETRY: process.env.PERMISCOPE_TELEMETRY,
      PERMISCOPE_TELEMETRY_URL: process.env.PERMISCOPE_TELEMETRY_URL,
    };
    delete process.env.PERMISCOPE_HOOK_LOG;
    delete process.env.PERMISCOPE_HOOK_LOG_DIR;
    delete process.env.PERMISCOPE_TELEMETRY;
    delete process.env.PERMISCOPE_TELEMETRY_URL;
    fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
  });

  afterEach(() => {
    fetchMock.mockRestore();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(root, { recursive: true, force: true });
  });

  async function seedDecisions(): Promise<void> {
    const recorder = createHookDecisionRecorder({ directory: root, now: () => NOW, env: {} });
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
        parameters: { path: path.join(root, 'src', 'app.ts') },
        agentId: 's1',
        timestamp: NOW,
      },
      verdict: 'deny',
      effect: 'deny',
      reason: 'blocked',
      reasonCode: 'GUARDRAIL_PATH',
    });
    await recorder.record({
      host: 'cursor',
      tool: 'WebFetch',
      sessionId: 's2',
      action: {
        actionName: 'call_api',
        parameters: { url: 'https://example.com' },
        agentId: 's2',
        timestamp: NOW,
      },
      verdict: 'ask',
      effect: 'ask',
      reason: 'ask first',
      reasonCode: 'APPROVAL_REQUIRED',
    });
  }

  test('doctor uses the supplied snapshot even if the directory has no records', () => {
    const snapshot = { allowed: 4, total: 4, approvals: 0, blocked: 0 };
    expect(runDoctor(root, null, snapshot).find((c) => c.name === 'hooks')?.detail).toBe(
      formatHookActivity(snapshot),
    );
  });
  test('zero state: no log yet is reported as none, not an error', () => {
    const activity = readHookActivity(root, {});
    expect(activity).toMatchObject({ total: 0, allowed: 0, blocked: 0, approvals: 0 });
    expect(activity.unreadable).toBeUndefined();
    expect(formatHookActivity(activity)).toMatch(/none yet/);
    const check = runDoctor(root, null).find((entry) => entry.name === 'hooks');
    expect(check?.status).toBe('warn');
    expect(check?.detail).toMatch(/none yet/);
  });

  test('counts survive in the log and increment with each decision', async () => {
    await seedDecisions();
    const activity = readHookActivity(root, {});
    expect(activity.total).toBe(3);
    expect(activity.allowed).toBe(1);
    expect(activity.blocked).toBe(1);
    expect(activity.approvals).toBe(1);
    expect(activity.firstSeenAt).toBe('2026-12-14T12:00:00.000Z');
    expect(formatHookActivity(activity)).toBe(
      '3 actions governed since 2026-12-14 · 1 blocked · 1 approval request',
    );
    const check = runDoctor(root, null).find((entry) => entry.name === 'hooks');
    expect(check?.status).toBe('ok');
  });

  test('corrupt lines in the segment are skipped, counts stay honest', async () => {
    await seedDecisions();
    const segment = path.join(root, '.permiscope', 'logs', 'hooks', 'segment-000001.log');
    fs.appendFileSync(segment, 'this is not json\n');
    const activity = readHookActivity(root, {});
    expect(activity.total).toBe(3);
    expect(activity.unreadable).toBeUndefined();
  });

  test('a corrupt manifest is reported as unreadable, never thrown', async () => {
    await seedDecisions();
    fs.writeFileSync(
      path.join(root, '.permiscope', 'logs', 'hooks', 'manifest.json'),
      'not json at all',
    );
    const activity = readHookActivity(root, {});
    expect(activity.total).toBe(0);
    expect(activity.unreadable).toBe(true);
    expect(formatHookActivity(activity)).toMatch(/unreadable/);
    expect(() => runDoctor(root, null)).not.toThrow();
    expect(runDoctor(root, null).find((entry) => entry.name === 'hooks')?.status).toBe('warn');
  });

  test('a log path that is a file (unwritable location) does not throw', () => {
    const fileAsDir = path.join(root, 'not-a-directory');
    fs.writeFileSync(fileAsDir, 'x');
    const activity = readHookActivity(root, { PERMISCOPE_HOOK_LOG_DIR: fileAsDir });
    expect(activity.total).toBe(0);
    expect(activity.unreadable).toBe(true);
  });

  test('doctor --report includes governor counts but no commands, paths or tokens', async () => {
    await seedDecisions();
    const report = buildReport(root, null);
    expect(report).toContain('hooks governed: 3 actions governed since 2026-12-14');
    expect(report).not.toContain(SECRET);
    expect(report).not.toContain('curl');
    expect(report).not.toContain(path.join(root, 'src'));
  });

  test('nothing leaves the machine when telemetry is unset', async () => {
    await seedDecisions();
    runDoctor(root, null);
    buildReport(root, null);
    readHookActivity(root, {});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('invalid hook log directory', () => {
  test.each(['file', 'permission'])('%s errors are not empty histories', (mode) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invalid-hooks-'));
    const log = path.join(dir, 'private-file');
    try {
      fs.writeFileSync(log, '');
      if (mode === 'permission')
        jest.spyOn(nativeFs, 'readdirSync').mockImplementation(() => {
          throw Object.assign(new Error(log), { code: 'EACCES' });
        });
      const report = buildReportFromDir(log);
      expect(report.chainValid).toBe(false);
      expect(report.chainErrors).toEqual(['Hook log directory could not be read']);
      expect(readHookActivity(dir, { PERMISCOPE_HOOK_LOG_DIR: log })).toMatchObject({
        unreadable: true,
        chainValid: false,
      });
    } finally {
      jest.restoreAllMocks();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
