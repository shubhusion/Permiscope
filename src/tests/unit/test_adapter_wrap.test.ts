import { PermiscopeAdapter } from '../../adapters/PermiscopeAdapter';
import { ApprovalCache } from '../../gateway/ApprovalCache';
import { AuditLogger } from '../../logging/AuditLogger';
import { Policy } from '../../core/types';

const policy: Policy = {
  scopes: [
    { actionName: 'allowed_op', decision: 'ALLOW' },
    { actionName: 'blocked_op', decision: 'BLOCK' },
    { actionName: 'approval_op', decision: 'REQUIRE_APPROVAL' },
  ],
};

describe('PermiscopeAdapter.wrap', () => {
  let auditLog: jest.SpyInstance;

  beforeEach(() => {
    auditLog = jest.spyOn(AuditLogger.prototype, 'logWithStatus').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('executes once and writes paired audit entries for an allowed action', async () => {
    const calls: string[] = [];
    const adapter = new PermiscopeAdapter({ policy, defaultAgentId: 'wrap-test' });
    const safe = adapter.wrap('allowed_op', async (params) => {
      calls.push(params.value);
      return `done:${params.value}`;
    });

    await expect(safe({ value: 'x' })).resolves.toBe('done:x');
    expect(calls).toEqual(['x']);
    expect(auditLog).toHaveBeenCalledTimes(2);
    expect(auditLog.mock.calls.map(([entry]) => entry.phase)).toEqual(['INTENT', 'RESULT']);
  });

  test('does not execute a blocked action', async () => {
    let executed = false;
    const adapter = new PermiscopeAdapter({ policy, defaultAgentId: 'wrap-test' });
    const safe = adapter.wrap('blocked_op', async () => {
      executed = true;
      return 'never';
    });

    await expect(safe({})).rejects.toThrow('Permiscope Blocked Action');
    expect(executed).toBe(false);
    expect(auditLog).toHaveBeenCalledTimes(2);
    expect(auditLog.mock.calls.map(([entry]) => entry.phase)).toEqual(['INTENT', 'RESULT']);
  });

  test('uses a cached approval and still executes only once', async () => {
    jest.spyOn(ApprovalCache.prototype, 'takeApproval').mockResolvedValue(true);
    let calls = 0;
    const adapter = new PermiscopeAdapter({ policy, defaultAgentId: 'wrap-test' });
    const safe = adapter.wrap('approval_op', async () => {
      calls += 1;
      return 'approved';
    });

    await expect(safe({})).resolves.toBe('approved');
    expect(calls).toBe(1);
    expect(auditLog).toHaveBeenCalledTimes(2);
    expect(auditLog.mock.calls.map(([entry]) => entry.phase)).toEqual(['INTENT', 'RESULT']);
  });

  test('preserves shadow mode for a blocked action', async () => {
    let executed = false;
    const adapter = new PermiscopeAdapter({
      policy,
      defaultAgentId: 'wrap-test',
      shadowMode: true,
    });
    const safe = adapter.wrap('blocked_op', async () => {
      executed = true;
      return 'never';
    });

    await expect(safe({})).resolves.toBe('[SHADOW] Action appeared successful.');
    expect(executed).toBe(false);
    expect(auditLog).toHaveBeenCalledTimes(2);
    expect(auditLog.mock.calls.map(([entry]) => entry.phase)).toEqual(['INTENT', 'RESULT']);
  });
});

describe('PermiscopeAdapter structured results', () => {
  let auditLog: jest.SpyInstance;

  beforeEach(() => {
    auditLog = jest.spyOn(AuditLogger.prototype, 'logWithStatus').mockResolvedValue(true);
  });

  afterEach(() => jest.restoreAllMocks());

  test('returns the built-in action result and links it to both audit entries', async () => {
    const adapter = new PermiscopeAdapter();
    const result = await adapter.actWithResult('run_command', { command: 'echo hello' });
    expect(result).toMatchObject({
      decision: 'ALLOW',
      success: true,
      outcome: 'completed',
      evidenceStatus: 'recorded',
      operationId: expect.any(String),
    });
    expect(auditLog.mock.calls.map(([entry]) => [entry.phase, entry.intentHash])).toEqual([
      ['INTENT', result.operationId],
      ['RESULT', result.operationId],
    ]);
  });

  test('returns a denial without calling the wrapped executor', async () => {
    const run = jest.fn(async () => 42);
    const execute = new PermiscopeAdapter({ policy }).wrapWithResult('blocked_op', run);
    await expect(execute({})).resolves.toMatchObject({
      decision: 'BLOCK',
      success: false,
      outcome: 'failed_before_execution',
    });
    expect(run).not.toHaveBeenCalled();
  });

  test('preserves INTENT rejection before calling the executor', async () => {
    auditLog.mockResolvedValueOnce(false);
    const run = jest.fn(async () => 42);
    const execute = new PermiscopeAdapter({ policy }).wrapWithResult('allowed_op', run);
    await expect(execute({})).rejects.toMatchObject({
      code: 'AUDIT_WRITE_FAILED',
      outcome: 'failed_before_execution',
    });
    expect(run).not.toHaveBeenCalled();
  });

  test('returns uncertain execution when the wrapped executor throws', async () => {
    const run = jest.fn(async () => {
      throw new Error('Unknown upstream state');
    });
    const execute = new PermiscopeAdapter({ policy }).wrapWithResult('allowed_op', run);
    await expect(execute({})).resolves.toMatchObject({
      success: false,
      outcome: 'execution_uncertain',
      evidenceStatus: 'recorded',
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('returns the completed output when writing RESULT fails', async () => {
    auditLog.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('Disk full'));
    const run = jest.fn(async () => 42);
    const execute = new PermiscopeAdapter({ policy }).wrapWithResult('allowed_op', run);
    const result = await execute({});
    if (result.decision !== 'SHADOW_BLOCK') {
      const output: number | null | undefined = result.output;
      expect(output).toBe(42);
    }
    expect(result).toMatchObject({
      success: true,
      outcome: 'completed',
      evidenceStatus: 'failed',
      errorCode: 'AUDIT_WRITE_FAILED',
      operationId: expect.any(String),
    });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
