import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ApprovalCache } from '../../gateway/ApprovalCache';
import { ExecutionGateway } from '../../gateway/ExecutionGateway';
import { PolicyEngine } from '../../engine/PolicyEngine';
import { Action, AuditLogEntry, Policy } from '../../core/types';
import { AuditLogger } from '../../logging/AuditLogger';

const policy: Policy = {
  scopes: [{ actionName: 'sensitive', decision: 'REQUIRE_APPROVAL' }],
};

function action(): Action {
  return {
    actionName: 'sensitive',
    parameters: { file: 'config.json' },
    agentId: 'alice',
    timestamp: new Date(),
  };
}

describe('approval lifecycle', () => {
  let dir: string;
  let cache: ApprovalCache;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-approvals-'));
    cache = new ApprovalCache(dir, 60_000);
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('pending requests expire and cannot be approved afterwards', async () => {
    await cache.requestApproval('alice', 'sensitive', { x: 1 });
    expect(await cache.getAll()).toHaveLength(1);

    const file = path.join(dir, 'approvals.json');
    const records = JSON.parse(fs.readFileSync(file, 'utf-8'));
    records[0].expiresAt = new Date(Date.now() - 1000).toISOString();
    fs.writeFileSync(file, JSON.stringify(records, null, 2));

    expect(await cache.getAll()).toHaveLength(0);
    expect(await cache.approve('alice', 'sensitive', { x: 1 })).toBe(false);
  });

  test('approvals are single use', async () => {
    await cache.requestApproval('alice', 'sensitive', { x: 1 });
    expect(await cache.approve('alice', 'sensitive', { x: 1 })).toBe(true);
    expect(await cache.isApproved('alice', 'sensitive', { x: 1 })).toBe(true);
    expect(await cache.consumeApproval('alice', 'sensitive', { x: 1 })).toBe(true);
    expect(await cache.isApproved('alice', 'sensitive', { x: 1 })).toBe(false);
    expect(await cache.consumeApproval('alice', 'sensitive', { x: 1 })).toBe(false);
  });

  test('two concurrent governed calls cannot both use one grant', async () => {
    const auditLogger = {
      log: async (_entry: AuditLogEntry) => undefined,
      verifyChain: () => ({ valid: true, errors: [] }),
    } as unknown as AuditLogger;
    const gateway = new ExecutionGateway(
      new PolicyEngine(policy),
      {},
      {
        approvalCache: cache,
        auditLogger,
        defaultPrincipalId: 'alice',
        approver: async () => false,
      },
    );

    await cache.requestApproval('alice', 'sensitive', { file: 'config.json' });
    await cache.approve('alice', 'sensitive', { file: 'config.json' });

    const [first, second] = await Promise.all([gateway.run(action()), gateway.run(action())]);
    expect(
      [first.decision, second.decision].filter((decision) => decision === 'ALLOW'),
    ).toHaveLength(1);
    expect(await cache.isApproved('alice', 'sensitive', { file: 'config.json' })).toBe(false);
  });

  test('a governed action consumes its approval but a dry run does not', async () => {
    const auditLogger = {
      log: async (_entry: AuditLogEntry) => undefined,
      verifyChain: () => ({ valid: true, errors: [] }),
    } as unknown as AuditLogger;
    const gateway = new ExecutionGateway(
      new PolicyEngine(policy),
      {},
      {
        approvalCache: cache,
        auditLogger,
        defaultPrincipalId: 'alice',
        approver: async () => false,
      },
    );

    await cache.requestApproval('alice', 'sensitive', { file: 'config.json' });
    await cache.approve('alice', 'sensitive', { file: 'config.json' });

    const dryRun = await gateway.run(action(), true);
    expect(dryRun.decision).toBe('ALLOW');
    expect(await cache.isApproved('alice', 'sensitive', { file: 'config.json' })).toBe(true);

    const executed = await gateway.run(action());
    expect(executed.decision).toBe('ALLOW');
    expect(executed.reasonCode).toBe('APPROVAL_GRANTED');
    expect(await cache.isApproved('alice', 'sensitive', { file: 'config.json' })).toBe(false);
  });

  test('a stale pending request is replaced, not reused', async () => {
    await cache.requestApproval('alice', 'sensitive', { x: 1 });
    const file = path.join(dir, 'approvals.json');
    const records = JSON.parse(fs.readFileSync(file, 'utf-8'));
    records[0].expiresAt = new Date(Date.now() - 1000).toISOString();
    fs.writeFileSync(file, JSON.stringify(records, null, 2));

    await cache.requestApproval('alice', 'sensitive', { x: 1 });
    const refreshed = (await cache.getAll())[0];
    expect(refreshed.status).toBe('PENDING');
    expect(new Date(refreshed.expiresAt as string).getTime()).toBeGreaterThan(Date.now());
  });

  test('two waiters cannot both execute from one external approval', async () => {
    const execute = jest.fn().mockResolvedValue('done');
    const takeApprovalById = jest.spyOn(cache, 'takeApprovalById');
    const auditLogger = {
      log: async (_entry: AuditLogEntry) => undefined,
    } as unknown as AuditLogger;
    const gateway = new ExecutionGateway(
      new PolicyEngine(policy),
      { sensitive: execute },
      {
        approvalCache: cache,
        auditLogger,
        defaultPrincipalId: 'alice',
        approvalTimeoutMs: 2000,
        approvalPollIntervalMs: 5,
      },
    );

    const requestApproval = cache.requestApproval.bind(cache);
    let signalBothRegistered!: () => void;
    const bothRegistered = new Promise<void>((resolve) => {
      signalBothRegistered = resolve;
    });
    let registrations = 0;
    jest.spyOn(cache, 'requestApproval').mockImplementation(async (...args) => {
      const id = await requestApproval(...args);
      registrations += 1;
      if (registrations === 2) signalBothRegistered();
      return id;
    });

    const first = gateway.run(action());
    const second = gateway.run(action());
    // Both calls must pass the pre-approved fast path before the reviewer acts.
    await bothRegistered;
    const pending = await cache.getAll();
    expect(pending).toHaveLength(1);
    expect(pending[0].status).toBe('PENDING');
    expect(await cache.decideApproval(pending[0].id, 'APPROVED')).toBe('applied');

    const results = await Promise.all([first, second]);
    expect(results.filter((result) => result.decision === 'ALLOW')).toHaveLength(1);
    expect(results.filter((result) => result.decision === 'BLOCK')).toHaveLength(1);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(takeApprovalById).toHaveBeenCalledWith(pending[0].id);
    expect(await cache.decideApproval(pending[0].id, 'REJECTED')).toBe('already_decided');
  });

  test('expiry while waiting fails closed without executing', async () => {
    const expiring = new ApprovalCache(dir, 30);
    const execute = jest.fn().mockResolvedValue('done');
    const gateway = new ExecutionGateway(
      new PolicyEngine(policy),
      { sensitive: execute },
      {
        approvalCache: expiring,
        auditLogger: {
          log: async (_entry: AuditLogEntry) => undefined,
        } as unknown as AuditLogger,
        defaultPrincipalId: 'alice',
        approvalTimeoutMs: 500,
        approvalPollIntervalMs: 5,
      },
    );

    const result = await gateway.run(action());
    expect(result.decision).toBe('BLOCK');
    expect(result.reasonCode).toBe('APPROVAL_NOT_GRANTED');
    expect(execute).not.toHaveBeenCalled();
  });

  test('request IDs are distinct while the stable key deduplicates live requests', async () => {
    const first = await cache.requestApproval('alice', 'sensitive', { x: 1 });
    const second = await cache.requestApproval('alice', 'sensitive', { x: 1 });
    expect(second).toBe(first);
    expect(await cache.requestApproval('alice', 'sensitive', { x: 2 })).not.toBe(first);
    expect((await cache.getAll()).length).toBe(2);
  });
});
