import { Server } from 'http';
import { AddressInfo } from 'net';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ApprovalCache } from '../../gateway/ApprovalCache';

process.env.PERMISCOPE_DASHBOARD_TOKEN = 'dashboard-test-token';
process.env.PERMISCOPE_AUDIT_SECRET = 'dashboard-test-key';

describe('dashboard API authentication', () => {
  let server: Server;
  let baseUrl: string;
  let dataDir: string;
  let webDir: string;
  const headers = { Authorization: 'Bearer dashboard-test-token' };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-dashboard-'));
    webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-dashboard-web-'));
    process.env.PERMISCOPE_DASHBOARD_DATA_DIR = dataDir;
    process.env.PERMISCOPE_DASHBOARD_WEB_DIR = webDir;
    const { app } = await import('../../dashboard/server');
    const { AuditLogger } = await import('../../logging/AuditLogger');
    const logger = new AuditLogger('./logs', false, { secret: 'test-key', keyId: 'v1' });
    await logger.log({
      timestamp: new Date().toISOString(),
      agentId: 'dashboard-test',
      action: {
        actionName: 'read_file',
        parameters: { path: '/tmp/secret.txt' },
        agentId: 'dashboard-test',
        timestamp: new Date(),
      },
      decision: 'ALLOW',
      result: { success: true, output: 'API_KEY=hunter2\n' },
    });
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server.closeAllConnections?.();
    server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(webDir, { recursive: true, force: true });
    delete process.env.PERMISCOPE_DASHBOARD_DATA_DIR;
    delete process.env.PERMISCOPE_DASHBOARD_WEB_DIR;
  });

  test('returns an actionable 503 when the console is not built', async () => {
    const response = await fetch(baseUrl + '/');
    expect(response.status).toBe(503);
    expect(response.headers.get('content-type')).toContain('text/plain');
    await expect(response.text()).resolves.toContain('npm run build:web');
  });

  test('serves the built console and its assets', async () => {
    const index = path.join(webDir, 'index.html');
    const asset = path.join(webDir, 'assets', 'app.js');
    fs.mkdirSync(path.dirname(asset), { recursive: true });
    fs.writeFileSync(index, '<!doctype html><title>Permiscope console</title>');
    fs.writeFileSync(asset, 'console.log("permiscope");');
    try {
      const page = await fetch(baseUrl + '/');
      expect(page.status).toBe(200);
      await expect(page.text()).resolves.toContain('Permiscope console');

      const script = await fetch(baseUrl + '/assets/app.js');
      expect(script.status).toBe(200);
      await expect(script.text()).resolves.toContain('permiscope');
    } finally {
      fs.rmSync(index, { force: true });
      fs.rmSync(path.dirname(asset), { recursive: true, force: true });
    }
  });

  test('probes are public and readiness does not modify stored approvals', async () => {
    const file = path.join(dataDir, 'approvals.json');
    const before = fs.readFileSync(file);
    const mtime = fs.statSync(file).mtimeMs;
    for (const [route, status] of [
      ['/health', 'ok'],
      ['/ready', 'ready'],
    ]) {
      const response = await fetch(baseUrl + route);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      await expect(response.json()).resolves.toEqual({ status });
    }
    expect(fs.readFileSync(file)).toEqual(before);
    expect(fs.statSync(file).mtimeMs).toBe(mtime);
  });

  test('stays live when the approval store is unavailable', async () => {
    const file = path.join(dataDir, 'approvals.json');
    fs.renameSync(file, file + '.saved');
    try {
      const ready = await fetch(baseUrl + '/ready');
      expect(ready.status).toBe(503);
      await expect(ready.json()).resolves.toEqual({ status: 'not_ready' });
      expect((await fetch(baseUrl + '/health')).status).toBe(200);
      expect(fs.existsSync(file)).toBe(false);
    } finally {
      fs.renameSync(file + '.saved', file);
    }
    expect((await fetch(baseUrl + '/ready')).status).toBe(200);
  });

  test('rejects unauthenticated reads', async () => {
    for (const path of ['/api/logs', '/api/approvals', '/api/chain']) {
      const response = await fetch(`${baseUrl}${path}`);
      expect(response.status).toBe(401);
    }
  });

  test('redacts parameter values by default', async () => {
    const response = await fetch(`${baseUrl}/api/logs`, { headers });
    expect(response.status).toBe(200);
    const logs = await response.json();
    const entry = logs.find((item: any) => item.agentId === 'dashboard-test');
    expect(entry.action.parameters.path).toBe('[redacted]');
  });

  test('allows raw parameter values with an explicit flag', async () => {
    const response = await fetch(`${baseUrl}/api/logs?raw=1`, { headers });
    const logs = await response.json();
    const entry = logs.find((item: any) => item.agentId === 'dashboard-test');
    expect(entry.action.parameters.path).toBe('/tmp/secret.txt');
  });

  test('redacts execution output in both default and raw views', async () => {
    for (const path of ['/api/logs', '/api/logs?raw=1']) {
      const response = await fetch(`${baseUrl}${path}`, { headers });
      const logs = await response.json();
      const entry = logs.find((item: any) => item.agentId === 'dashboard-test');
      expect(entry.result.output).toBe('[redacted]');
      expect(JSON.stringify(logs)).not.toContain('hunter2');
    }
  });

  test('returns distinct outcomes for approval decisions', async () => {
    const cache = new ApprovalCache(dataDir);
    const id = await cache.requestApproval('alice', 'sensitive', { file: 'a.txt' });
    const decide = (approvalId: string, status: string) =>
      fetch(`${baseUrl}/api/approvals/${encodeURIComponent(approvalId)}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });

    const applied = await decide(id, 'APPROVED');
    expect(applied.status).toBe(200);
    expect((await applied.json()).outcome).toBe('applied');

    const conflicting = await decide(id, 'REJECTED');
    expect(conflicting.status).toBe(409);
    expect((await conflicting.json()).outcome).toBe('already_decided');

    const missing = await decide('no-such-approval', 'APPROVED');
    expect(missing.status).toBe(404);
    expect((await missing.json()).outcome).toBe('missing');

    const expiredId = await cache.requestApproval('alice', 'sensitive', { file: 'b.txt' });
    const file = path.join(dataDir, 'approvals.json');
    const records = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const expired = records.find((item: any) => item.id === expiredId);
    expired.expiresAt = new Date(Date.now() - 1000).toISOString();
    fs.writeFileSync(file, JSON.stringify(records, null, 2));

    const expiredResponse = await decide(expiredId, 'APPROVED');
    expect(expiredResponse.status).toBe(410);
    expect((await expiredResponse.json()).outcome).toBe('expired');
  });
});
