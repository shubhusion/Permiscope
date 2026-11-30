import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildPayload, enabled, flush, record, recordError } from '../../telemetry';

describe('opt-in telemetry', () => {
  let dir: string;
  const original = {
    flag: process.env.PERMISCOPE_TELEMETRY,
    url: process.env.PERMISCOPE_TELEMETRY_URL,
    xdg: process.env.XDG_CONFIG_HOME,
  };
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-telemetry-'));
    process.env.XDG_CONFIG_HOME = dir;
    delete process.env.PERMISCOPE_TELEMETRY;
    delete process.env.PERMISCOPE_TELEMETRY_URL;
    fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
  });

  afterEach(() => {
    fetchMock.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
    if (original.flag === undefined) delete process.env.PERMISCOPE_TELEMETRY;
    else process.env.PERMISCOPE_TELEMETRY = original.flag;
    if (original.url === undefined) delete process.env.PERMISCOPE_TELEMETRY_URL;
    else process.env.PERMISCOPE_TELEMETRY_URL = original.url;
    if (original.xdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = original.xdg;
  });

  test('disabled by default: no network request and no local identity', () => {
    expect(enabled()).toBe(false);
    record('ALLOW');
    recordError();
    flush('claude');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(dir, 'permiscope', 'telemetry.json'))).toBe(false);
  });

  test('an endpoint alone is not enough to opt in', () => {
    process.env.PERMISCOPE_TELEMETRY_URL = 'https://example.invalid/collect';
    expect(enabled()).toBe(false);
    record('ALLOW');
    flush('claude');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('opt-in sends one aggregate payload per day with fixed fields', async () => {
    process.env.PERMISCOPE_TELEMETRY = '1';
    process.env.PERMISCOPE_TELEMETRY_URL = 'https://example.invalid/collect';
    expect(enabled()).toBe(true);

    record('ALLOW');
    record('BLOCK');
    record('REQUIRE_APPROVAL');
    recordError();
    flush('cursor');

    await new Promise((resolve) => setImmediate(resolve));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      ['day', 'decisions', 'errors', 'host', 'installId', 'version'].sort(),
    );
    expect(body.decisions).toEqual({ ALLOW: 1, BLOCK: 1, REQUIRE_APPROVAL: 1 });
    expect(body.host).toBe('cursor');
    expect(JSON.stringify(body)).not.toContain('rm -rf');
    expect(JSON.stringify(body)).not.toContain('token');

    flush('cursor');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('a failing endpoint never throws', () => {
    process.env.PERMISCOPE_TELEMETRY = '1';
    process.env.PERMISCOPE_TELEMETRY_URL = 'not a url';
    expect(() => {
      record('ALLOW');
      flush('claude');
    }).not.toThrow();
  });

  test('payload builder exposes no raw action fields', () => {
    const state = { installId: 'id', lastSentDay: '', decisions: { ALLOW: 2 }, errors: 0 };
    const payload = buildPayload(state, 'codex', '2026-11-30');
    expect(Object.keys(payload).sort()).toEqual(
      ['day', 'decisions', 'errors', 'host', 'installId', 'version'].sort(),
    );
    expect(payload.installId).toBe('id');
  });
});
