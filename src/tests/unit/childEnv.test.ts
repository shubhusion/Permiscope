import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ExecutionGateway } from '../../gateway/ExecutionGateway';
import { PolicyEngine } from '../../engine/PolicyEngine';
import { AuditLogger } from '../../logging/AuditLogger';
import { ApprovalCache } from '../../gateway/ApprovalCache';

const auditLogger = { log: async () => undefined } as unknown as AuditLogger;
const approvalCache = {
  isApproved: async () => false,
  takeApproval: async () => false,
} as unknown as ApprovalCache;

const ENV_KEYS = [
  'PERMISCOPE_AUDIT_SECRET',
  'PERMISCOPE_SIDECAR_TOKEN',
  'PERMISCOPE_DASHBOARD_TOKEN',
  'permiscope_lowercase_secret',
  'TEST_PLAIN_VAR',
] as const;

describe('run_command child environment', () => {
  let dir: string;
  let previous: Record<string, string | undefined>;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-child-env-'));
    previous = {};
    for (const key of ENV_KEYS) previous[key] = process.env[key];
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    for (const key of ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  test('removes PERMISCOPE_* variables case-insensitively while preserving host env', async () => {
    process.env.PERMISCOPE_AUDIT_SECRET = 'audit-secret-value';
    process.env.PERMISCOPE_SIDECAR_TOKEN = 'sidecar-secret-value';
    process.env.PERMISCOPE_DASHBOARD_TOKEN = 'dashboard-secret-value';
    process.env.permiscope_lowercase_secret = 'lowercase-secret-value';
    process.env.TEST_PLAIN_VAR = 'plain-value';

    const script = path.join(dir, 'print-env.js');
    fs.writeFileSync(
      script,
      `process.stdout.write(JSON.stringify({
        permiscope: Object.keys(process.env).filter((key) => key.toLowerCase().startsWith('permiscope_')),
        plain: process.env.TEST_PLAIN_VAR ?? null,
      }));`,
    );

    const gateway = new ExecutionGateway(
      new PolicyEngine({ scopes: [{ actionName: 'run_command', decision: 'ALLOW' }] }),
      {},
      { auditLogger, approvalCache, defaultPrincipalId: 'env-test' },
    );
    const result = await gateway.run({
      actionName: 'run_command',
      parameters: { command: `"${process.execPath}" "${script}"` },
      agentId: 'env-test',
      timestamp: new Date(),
    });

    expect(result.decision).toBe('ALLOW');
    expect(result.success).toBe(true);
    expect(JSON.parse(result.output)).toEqual({ permiscope: [], plain: 'plain-value' });
    expect(result.output).not.toContain('audit-secret-value');
    expect(result.output).not.toContain('sidecar-secret-value');
    expect(result.output).not.toContain('dashboard-secret-value');
    expect(result.output).not.toContain('lowercase-secret-value');
  });
});
