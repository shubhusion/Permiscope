import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AddressInfo } from 'net';
import { Server } from 'http';
import { setTimeout as delay } from 'timers/promises';
import { IdempotencyCache } from '../../gateway/IdempotencyCache';
import { createSidecar } from '../../sidecar/server';
import { ApprovalCache } from '../../gateway/ApprovalCache';
import { AuditLogger } from '../../logging/AuditLogger';
import { GatewayResult } from '../../gateway/ExecutionGateway';

const result = (): GatewayResult => ({
  decision: 'ALLOW',
  success: true,
  sideEffects: 'committed',
});

const preExecutionBlock = (): GatewayResult => ({
  decision: 'BLOCK',
  success: false,
  sideEffects: 'none',
  outcome: 'failed_before_execution',
});

describe('idempotency cache', () => {
  test('replays a cached result with a replay marker', async () => {
    const cache = new IdempotencyCache();
    await cache.set('principal', 'key-1', result());
    const replayed = await cache.get('principal', 'key-1');
    expect(replayed?.replayed).toBe(true);
    expect(replayed?.success).toBe(true);
    expect(await cache.get('principal', 'other')).toBeUndefined();
  });

  test('evicts the oldest entry when full', async () => {
    const cache = new IdempotencyCache(2);
    await cache.set('p', 'a', result());
    await cache.set('p', 'b', result());
    await cache.set('p', 'c', result());
    expect(cache.size).toBe(2);
    expect(await cache.get('p', 'a')).toBeUndefined();
    expect(await cache.get('p', 'c')).toBeDefined();
  });

  test('expires entries after the TTL', async () => {
    const cache = new IdempotencyCache(10, 20);
    await cache.set('p', 'a', result());
    await delay(30);
    expect(cache.size).toBe(0);
    expect(await cache.get('p', 'a')).toBeUndefined();
  });

  test('concurrent duplicates share one computation', async () => {
    const cache = new IdempotencyCache();
    let calls = 0;
    const compute = async () => {
      calls += 1;
      await delay(10);
      return result();
    };
    const [first, second] = await Promise.all([
      cache.getOrCompute('p', 'same', compute),
      cache.getOrCompute('p', 'same', compute),
    ]);
    expect(calls).toBe(1);
    expect(first.replayed).toBeUndefined();
    expect(second.replayed).toBe(true);
    expect((await cache.getOrCompute('p', 'same', compute)).replayed).toBe(true);
    expect(calls).toBe(1);
  });

  test('does not cache pre-execution outcomes', async () => {
    const cache = new IdempotencyCache();
    await cache.set('p', 'blocked', preExecutionBlock());
    expect(await cache.get('p', 'blocked')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  test('a pre-execution result does not poison a later retry', async () => {
    const cache = new IdempotencyCache();
    let calls = 0;
    const blocked = await cache.getOrCompute('p', 'key', 'fingerprint', async () => {
      calls += 1;
      return preExecutionBlock();
    });
    expect(blocked.replayed).toBeUndefined();
    expect(cache.size).toBe(0);

    const completed = await cache.getOrCompute('p', 'key', 'fingerprint', async () => {
      calls += 1;
      return result();
    });
    expect(completed.replayed).toBeUndefined();
    expect(calls).toBe(2);

    const replayed = await cache.getOrCompute('p', 'key', 'fingerprint', async () => {
      calls += 1;
      return result();
    });
    expect(replayed.replayed).toBe(true);
    expect(calls).toBe(2);
  });

  test('committed results replay even when RESULT evidence failed', async () => {
    const cache = new IdempotencyCache();
    const committedWithEvidenceFailure: GatewayResult = {
      ...result(),
      evidenceStatus: 'failed',
      errorCode: 'AUDIT_WRITE_FAILED',
    };
    await cache.set('p', 'key', committedWithEvidenceFailure);
    expect(await cache.get('p', 'key')).toMatchObject({
      replayed: true,
      evidenceStatus: 'failed',
      sideEffects: 'committed',
    });
  });

  test('coalesced pre-execution results are shared but not cached', async () => {
    const cache = new IdempotencyCache();
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const compute = async () => {
      calls += 1;
      await gate;
      return preExecutionBlock();
    };
    const first = cache.getOrCompute('p', 'same', compute);
    const second = cache.getOrCompute('p', 'same', compute);
    await delay(0);
    release();
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(calls).toBe(1);
    expect(firstResult.replayed).toBeUndefined();
    expect(secondResult.replayed).toBeUndefined();
    expect(cache.size).toBe(0);
    const retry = await cache.getOrCompute('p', 'same', async () => {
      calls += 1;
      return result();
    });
    expect(calls).toBe(2);
    expect(retry.replayed).toBeUndefined();
  });

  test('rejects a different fingerprint for a completed key', async () => {
    const cache = new IdempotencyCache();
    await cache.set('p', 'key', result(), 'fingerprint-a');
    await expect(cache.get('p', 'key', 'fingerprint-b')).rejects.toThrow('different request');
  });

  test('rejects a different fingerprint while the first request is in flight', async () => {
    const cache = new IdempotencyCache();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const compute = async () => {
      await gate;
      return result();
    };
    const first = cache.getOrCompute('p', 'key', 'fingerprint-a', compute);
    await expect(cache.getOrCompute('p', 'key', 'fingerprint-b', compute)).rejects.toThrow(
      'different request',
    );
    release();
    await first;
  });

  test('bounds pending work while still coalescing matching requests', async () => {
    const cache = new IdempotencyCache(10, 60_000, 1);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const compute = async () => {
      await gate;
      return result();
    };
    const first = cache.getOrCompute('p', 'a', compute);
    await delay(0);
    expect(cache.pendingCount).toBe(1);
    await expect(cache.getOrCompute('p', 'b', compute)).rejects.toThrow('pending');
    const coalesced = cache.getOrCompute('p', 'a', compute);
    release();
    await first;
    expect((await coalesced).replayed).toBe(true);
  });
});

describe('sidecar idempotency', () => {
  let server: Server;
  let baseUrl: string;
  let execute: jest.Mock;

  beforeEach(async () => {
    execute = jest.fn().mockResolvedValue('done');
    const { app } = createSidecar({
      policy: { scopes: [{ actionName: 'echo', decision: 'ALLOW' }] },
      token: 'test-token',
      customExecutors: { echo: execute },
      gatewayOptions: {
        auditLogger: { log: async () => undefined } as unknown as AuditLogger,
        approvalCache: {
          isApproved: async () => false,
          takeApproval: async () => false,
        } as unknown as ApprovalCache,
      },
    });
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(() => {
    server.closeAllConnections?.();
    server.close();
  });

  const post = (key?: string, parameters: Record<string, unknown> = { text: 'hi' }) =>
    fetch(`${baseUrl}/v1/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: JSON.stringify({ actionName: 'echo', parameters }),
    });

  test('retries with the same key replay the first result', async () => {
    const first = await (await post('stable-key')).json();
    const second = await (await post('stable-key')).json();
    expect(first.replayed).toBeUndefined();
    expect(second.replayed).toBe(true);
    expect(second.output).toBe('done');
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test('a different key executes again', async () => {
    await post('key-a');
    await post('key-b');
    expect(execute).toHaveBeenCalledTimes(2);
  });

  test('reusing a key for different parameters returns 409', async () => {
    await post('bound-key', { text: 'first' });
    const conflict = await post('bound-key', { text: 'second' });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe('IDEMPOTENCY_KEY_REUSE');
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test('requests without a key always execute', async () => {
    await post();
    await post();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  test('a pre-execution approval block can be retried with the same key after approval', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-idempotency-approval-'));
    const executeApproved = jest.fn().mockResolvedValue('approved-done');
    const approver = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { app } = createSidecar({
      policy: { scopes: [{ actionName: 'needs_approval', decision: 'REQUIRE_APPROVAL' }] },
      token: 'test-token',
      customExecutors: { needs_approval: executeApproved },
      gatewayOptions: {
        auditLogger: { log: async () => undefined } as unknown as AuditLogger,
        approvalCache: new ApprovalCache(dir, 60_000),
        approver,
      },
    });
    const approvalServer = app.listen(0);
    await new Promise<void>((resolve) => approvalServer.once('listening', resolve));
    const url = `http://127.0.0.1:${(approvalServer.address() as AddressInfo).port}/v1/execute`;
    const send = () =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-token',
          'Idempotency-Key': 'approval-key',
        },
        body: JSON.stringify({ actionName: 'needs_approval', parameters: { ticket: 7 } }),
      });

    try {
      const first = await (await send()).json();
      expect(first).toMatchObject({
        decision: 'BLOCK',
        success: false,
        reasonCode: 'APPROVAL_NOT_GRANTED',
        sideEffects: 'none',
        outcome: 'failed_before_execution',
      });
      expect(first.replayed).toBeUndefined();
      expect(executeApproved).not.toHaveBeenCalled();

      const second = await (await send()).json();
      expect(second).toMatchObject({
        decision: 'ALLOW',
        success: true,
        output: 'approved-done',
        sideEffects: 'committed',
        outcome: 'completed',
      });
      expect(second.replayed).toBeUndefined();
      expect(executeApproved).toHaveBeenCalledTimes(1);

      const third = await (await send()).json();
      expect(third).toMatchObject({ replayed: true, output: 'approved-done' });
      expect(executeApproved).toHaveBeenCalledTimes(1);
    } finally {
      approvalServer.closeAllConnections?.();
      approvalServer.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
