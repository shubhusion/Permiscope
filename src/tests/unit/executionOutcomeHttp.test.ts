import { AddressInfo } from 'net';
import { Server } from 'http';
import { createSidecar } from '../../sidecar/server';
import { AuditLogger } from '../../logging/AuditLogger';

describe('HTTP execution outcomes', () => {
  let server: Server;
  let baseUrl: string;

  const start = async (auditLogger: Partial<AuditLogger>, execute: jest.Mock) => {
    const { app } = createSidecar({
      policy: { scopes: [{ actionName: 'echo', decision: 'ALLOW' }] },
      token: 'test-token',
      customExecutors: { echo: execute },
      gatewayOptions: { auditLogger: auditLogger as unknown as AuditLogger },
    });
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  const post = (key?: string) =>
    fetch(`${baseUrl}/v1/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: JSON.stringify({ actionName: 'echo', parameters: { text: 'hi' } }),
    });

  afterEach(() => {
    server?.closeAllConnections?.();
    server?.close();
  });

  test('a RESULT write failure returns completed execution with failed evidence', async () => {
    const execute = jest.fn().mockResolvedValue('done');
    await start(
      {
        log: async () => undefined,
        logWithStatus: async (entry) => {
          if (entry.phase === 'RESULT') throw new Error('private audit storage error');
          return true;
        },
      },
      execute,
    );

    const first = await post('bound-key');
    expect(first.status).toBe(200);
    const result = await first.json();
    expect(result.success).toBe(true);
    expect(result.outcome).toBe('completed');
    expect(result.evidenceStatus).toBe('failed');
    expect(result.errorCode).toBe('AUDIT_WRITE_FAILED');
    expect(result.evidenceError).toBe('Audit log write failed');
    expect(execute).toHaveBeenCalledTimes(1);

    const retry = await post('bound-key');
    const replayed = await retry.json();
    expect(replayed.replayed).toBe(true);
    expect(replayed.operationId).toBe(result.operationId);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test('malformed request JSON returns a client error without running the executor', async () => {
    const execute = jest.fn();
    await start({ log: async () => undefined }, execute);

    const response = await fetch(`${baseUrl}/v1/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-token' },
      body: '{',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid JSON', code: 'INVALID_JSON' });
    expect(execute).not.toHaveBeenCalled();
  });

  test('an INTENT write failure returns failed_before_execution and never runs the executor', async () => {
    const execute = jest.fn().mockResolvedValue('done');
    await start(
      {
        log: async (entry) => {
          if (entry.phase === 'INTENT') throw new Error('disk full');
        },
      },
      execute,
    );

    const response = await post();
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.code).toBe('AUDIT_WRITE_FAILED');
    expect(body.outcome).toBe('failed_before_execution');
    expect(execute).not.toHaveBeenCalled();
  });
});
