import { mkdtempSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ApprovalCache } from '../../gateway/ApprovalCache';
import { AuditLogger } from '../../logging/AuditLogger';
import { startSidecar } from '../../sidecar/server';

describe('sidecar readiness', () => {
  let directory: string;
  let auditPath: string;
  let auditLogger: AuditLogger;
  let server: Server;
  let baseUrl: string;
  const execute = jest.fn();

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'permiscope-probes-'));
    auditPath = join(directory, 'audit.log');
    auditLogger = new AuditLogger(directory, true, { secret: 'test-key' });
    server = await startSidecar({
      token: 'test-token',
      port: 0,
      customExecutors: { echo: execute },
      gatewayOptions: { auditLogger, approvalCache: new ApprovalCache(directory) },
    });
    baseUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(directory, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  test('reports storage availability without writing evidence or running an action', async () => {
    const before = readFileSync(auditPath);
    const mtime = statSync(auditPath).mtimeMs;
    const ready = await fetch(baseUrl + '/ready');
    expect(ready.status).toBe(200);
    await expect(ready.json()).resolves.toEqual({ status: 'ready' });
    expect(readFileSync(auditPath)).toEqual(before);
    expect(statSync(auditPath).mtimeMs).toBe(mtime);
    expect(execute).not.toHaveBeenCalled();

    renameSync(auditPath, auditPath + '.saved');
    const unavailable = await fetch(baseUrl + '/ready');
    expect(unavailable.status).toBe(503);
    await expect(unavailable.json()).resolves.toEqual({ status: 'not_ready' });
    expect((await fetch(baseUrl + '/health')).status).toBe(200);
    renameSync(auditPath + '.saved', auditPath);
    expect((await fetch(baseUrl + '/ready')).status).toBe(200);
  });

  test('a slow check times out and concurrent callers share the same check', async () => {
    let complete!: () => void;
    const blocked = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const check = jest.spyOn(auditLogger, 'checkReadiness').mockReturnValueOnce(blocked);
    const results = await Promise.all([
      fetch(baseUrl + '/ready', { signal: AbortSignal.timeout(3000) }),
      fetch(baseUrl + '/ready', { signal: AbortSignal.timeout(3000) }),
    ]);
    expect(results.map((response) => response.status)).toEqual([503, 503]);
    expect((await fetch(baseUrl + '/ready')).status).toBe(503);
    expect(check).toHaveBeenCalledTimes(1);
    complete();
    let status = 503;
    for (let attempt = 0; attempt < 20 && status === 503; attempt++) {
      await delay(15);
      const response = await fetch(baseUrl + '/ready');
      status = response.status;
      await response.json();
    }
    expect(status).toBe(200);
  });
});
