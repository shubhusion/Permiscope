import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  applyInit,
  buildReport,
  detectHost,
  mergeConfig,
  planInit,
  runDoctor,
  runInit,
  type Host,
} from '../../cli/setup';

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-setup-'));
}

describe('CLI host setup', () => {
  let dir: string;

  beforeEach(() => {
    dir = tempDir();
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('detects exactly one host, or requires an explicit override', () => {
    expect(detectHost(dir)).toBeNull();
    fs.mkdirSync(path.join(dir, '.claude'));
    expect(detectHost(dir)).toBe('claude');
    fs.mkdirSync(path.join(dir, '.cursor'));
    expect(detectHost(dir)).toBeNull();
    expect(detectHost(dir, 'cursor')).toBe('cursor');
    expect(detectHost(dir, 'unknown')).toBeNull();
  });

  test('guides ambiguous host selection, previews and verifies after one write', async () => {
    fs.mkdirSync(path.join(dir, '.claude'));
    fs.mkdirSync(path.join(dir, '.cursor'));
    // ADR-0041: init fails closed without a local permiscope install.
    fs.mkdirSync(path.join(dir, 'node_modules', 'permiscope'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', 'permiscope', 'package.json'), '{}');
    const ask = jest.fn().mockResolvedValueOnce('cursor').mockResolvedValueOnce('yes');
    const writeLine = jest.fn();
    await runInit(dir, { yes: false, ask, writeLine });
    const file = path.join(dir, '.cursor', 'hooks.json');
    const before = fs.readFileSync(file, 'utf8');
    expect(ask).toHaveBeenCalledTimes(2);
    expect(writeLine).toHaveBeenCalledWith('--- proposed ---');
    expect(writeLine).toHaveBeenCalledWith('Verify with: permiscope doctor --host=cursor');
    expect(fs.existsSync(path.join(dir, '.claude', 'settings.json'))).toBe(false);
    await runInit(dir, { yes: true, hostFlag: 'cursor', writeLine });
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });

  test('an empty host selection and a declined write leave files untouched', async () => {
    const writeLine = jest.fn();
    await runInit(dir, { yes: false, ask: async () => undefined, writeLine });
    expect(fs.readdirSync(dir)).toEqual([]);
    const ask = jest.fn().mockResolvedValueOnce('codex').mockResolvedValueOnce('no');
    await runInit(dir, { yes: false, ask, writeLine });
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  test('noninteractive init previews without writing unless explicitly approved', async () => {
    const writeLine = jest.fn();
    await runInit(dir, { yes: false, hostFlag: 'claude', writeLine });
    expect(fs.readdirSync(dir)).toEqual([]);
    await expect(runInit(dir, { yes: true, hostFlag: 'constructor', writeLine })).rejects.toThrow(
      /supported host/,
    );
    fs.mkdirSync(path.join(dir, 'node_modules', 'permiscope'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', 'permiscope', 'package.json'), '{}');
    await runInit(dir, { yes: true, hostFlag: 'claude', writeLine });
    expect(fs.existsSync(path.join(dir, '.claude', 'settings.json'))).toBe(true);
  });

  test('merges config without removing existing hooks', () => {
    fs.mkdirSync(path.join(dir, '.claude'));
    fs.writeFileSync(
      path.join(dir, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Other', hooks: [] }] }, theme: 'dark' }),
    );
    const plan = planInit(dir, 'claude');
    applyInit(plan);
    const written = JSON.parse(fs.readFileSync(plan.file, 'utf-8'));
    expect(written.theme).toBe('dark');
    expect(written.hooks.PreToolUse).toHaveLength(2);
    expect(JSON.stringify(written.hooks.PreToolUse)).toContain('--no-install');
    expect(JSON.stringify(written.hooks.PreToolUse)).not.toContain('@latest');
  });

  test('writes a valid config for every host', () => {
    for (const host of ['claude', 'cursor', 'codex', 'opencode'] as Host[]) {
      const root = tempDir();
      if (host === 'opencode')
        fs.mkdirSync(path.join(root, '.opencode', 'plugins', 'permiscope'), { recursive: true });
      const plan = planInit(root, host);
      applyInit(plan);
      const parsed = JSON.parse(fs.readFileSync(plan.file, 'utf-8'));
      expect(JSON.stringify(parsed)).toContain('permiscope');
      if (host === 'opencode') expect(plan.warning).toBeUndefined();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('refuses to overwrite an unparseable config', () => {
    fs.mkdirSync(path.join(dir, '.cursor'));
    fs.writeFileSync(path.join(dir, '.cursor', 'hooks.json'), '{not json');
    expect(() => planInit(dir, 'cursor')).toThrow(/Cannot parse/);
  });

  test('merge keeps unique array entries only', () => {
    const merged = mergeConfig({ list: [{ a: 1 }] }, { list: [{ a: 1 }, { a: 2 }] });
    expect(merged).toEqual({ list: [{ a: 1 }, { a: 2 }] });
  });

  test('doctor report is redacted and contains only safe fields', () => {
    fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { PreToolUse: [{ command: 'SUPER_SECRET_TOKEN /etc/passwd' }] } }),
    );
    fs.mkdirSync(path.join(dir, '.permiscope', 'logs', 'hooks'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, '.permiscope', 'logs', 'hooks', 'hooks.jsonl'),
      `${JSON.stringify({ reasonCode: 'GUARDRAIL_COMMAND', path: '/etc/passwd' })}\n`,
    );

    const report = buildReport(dir, 'claude');
    expect(report).toContain('## Permiscope diagnostics');
    expect(report).toContain('- version:');
    expect(report).toContain('- host: claude');
    expect(report).toContain('GUARDRAIL_COMMAND');
    expect(report).not.toContain('SUPER_SECRET_TOKEN');
    expect(report).not.toContain('/etc/passwd');
  });

  test('doctor fails without an audit secret and passes with one', () => {
    const original = process.env.PERMISCOPE_AUDIT_SECRET;
    try {
      delete process.env.PERMISCOPE_AUDIT_SECRET;
      expect(runDoctor(dir, null).find((check) => check.name === 'audit secret')?.status).toBe(
        'fail',
      );
      process.env.PERMISCOPE_AUDIT_SECRET = 'test-secret';
      expect(runDoctor(dir, null).find((check) => check.name === 'audit secret')?.status).toBe(
        'ok',
      );
    } finally {
      if (original === undefined) delete process.env.PERMISCOPE_AUDIT_SECRET;
      else process.env.PERMISCOPE_AUDIT_SECRET = original;
    }
  });
});
