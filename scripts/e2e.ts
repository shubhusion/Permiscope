import { createHookDecisionRecorder } from '../src/hooks/decisions';
import { spawn, execSync, execFileSync, ChildProcess } from 'child_process';
import { setTimeout as delay } from 'timers/promises';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { McpGovernor } from '../src/adapters/McpGovernor';
import { ExecutionGateway } from '../src/gateway/ExecutionGateway';
import { PolicyEngine } from '../src/engine/PolicyEngine';
import { ApprovalCache } from '../src/gateway/ApprovalCache';
import { AuditLogger } from '../src/logging/AuditLogger';
import { verifiedPrincipalProvider, signHs256Token } from '../src/auth/verifiedPrincipal';
import { withRequestContext } from '../src/core/requestContext';
import { Policy } from '../src/core/types';

const root = path.resolve(__dirname, '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const dashboardUrl = 'http://127.0.0.1:3100';
const sidecarUrl = 'http://127.0.0.1:8788';
const token = 'e2e-token';
const auditSecret = 'e2e-audit-secret';
async function checkSlowReader(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'report pipe '));
  try {
    const env = {
      ...process.env,
      PERMISCOPE_HOOK_LOG_DIR: dir,
      PERMISCOPE_HOOK_LOG: 'on',
      PERMISCOPE_AUDIT_SECRET: auditSecret,
    };
    const recorder = createHookDecisionRecorder({ env })!;
    // Exceed socket buffers even when Node uses a socket pair for child stdout.
    const expected = Array.from({ length: 1200 }, (_, i) => 'ROW_' + i + '_' + 'X'.repeat(720));
    for (const reasonCode of expected) {
      const result = await recorder.record({
        host: 'codex',
        verdict: 'ask',
        effect: 'none',
        reason: 'fixture',
        reasonCode,
      });
      if (!result.ok) throw new Error(result.error);
    }
    for (const status of [0, 2]) {
      if (status === 2) {
        const file = path.join(dir, 'segment-000001.log');
        fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('fixture', 'changed'));
      }
      const child = spawn(
        process.execPath,
        [path.join(root, 'dist/cli/index.js'), 'report', '--json'],
        { env, cwd: dir },
      );
      child.stdin.end();
      let errors = '';
      child.stderr.on('data', (chunk) => {
        errors += chunk;
      });
      const done = new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      });
      // Let the writer encounter backpressure before draining the pipe.
      await delay(600);
      let json = '';
      for await (const chunk of child.stdout.setEncoding('utf8')) {
        json += chunk;
        await delay(15);
      }
      const code = await done;
      check(Buffer.byteLength(json) > 1024 * 1024, 'received a full-size JSON report');
      const report = JSON.parse(json) as {
        entries: Array<{ reasonCode: string }>;
        chainValid: boolean;
      };
      check(
        code === status &&
          report.chainValid === (status === 0) &&
          report.entries.length === expected.length &&
          report.entries.every((row, index) => row.reasonCode === expected[index]) &&
          Boolean(errors) === (status === 2),
        'slow consumer receives every decision in order with status ' + status,
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`E2E FAILED: ${message}`);
  console.log(`  ok - ${message}`);
}

function start(command: string, args: string[], env: Record<string, string>): ChildProcess {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (chunk) => process.stdout.write(`[e2e] ${chunk}`));
  child.stderr?.on('data', (chunk) => process.stderr.write(`[e2e] ${chunk}`));
  return child;
}

async function waitFor(url: string, label: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not ready yet
    }
    await delay(200);
  }
  throw new Error(`E2E FAILED: ${label} did not become ready`);
}

const stubAudit = { log: async () => undefined } as unknown as AuditLogger;
const stubCache = {
  isApproved: async () => false,
  isRejected: async () => false,
  requestApproval: async () => undefined,
  approve: async () => true,
} as unknown as ApprovalCache;

function gateway(policy: Policy, options: Record<string, any> = {}): ExecutionGateway {
  return new ExecutionGateway(
    new PolicyEngine(policy),
    { noop: async () => 'ok' },
    {
      auditLogger: stubAudit,
      approvalCache: stubCache,
      defaultPrincipalId: 'e2e',
      ...options,
    },
  );
}

async function main(): Promise<void> {
  const children: ChildProcess[] = [];
  try {
    console.log('Starting dashboard and sidecar processes...');
    children.push(
      start('node', ['-r', 'ts-node/register', 'src/dashboard/server.ts'], {
        PERMISCOPE_DASHBOARD_TOKEN: token,
        PERMISCOPE_DASHBOARD_PORT: '3100',
        PERMISCOPE_AUDIT_SECRET: auditSecret,
      }),
    );
    children.push(
      start('node', ['-r', 'ts-node/register', 'src/cli/index.ts', 'serve'], {
        PERMISCOPE_SIDECAR_TOKEN: token,
        PERMISCOPE_SIDECAR_PORT: '8788',
        PERMISCOPE_AUDIT_SECRET: auditSecret,
      }),
    );
    await waitFor(`${dashboardUrl}/`, 'dashboard');
    await waitFor(`${sidecarUrl}/health`, 'sidecar');

    console.log('Dashboard API:');
    const unauth = await fetch(`${dashboardUrl}/api/logs`);
    check(unauth.status === 401, 'unauthenticated log read is rejected');
    const authHeaders = { Authorization: `Bearer ${token}` };
    const logs = await fetch(`${dashboardUrl}/api/logs`, { headers: authHeaders });
    check(logs.status === 200, 'authenticated log read succeeds');

    console.log('Sidecar decide/execute:');
    const post = (body: unknown) =>
      fetch(`${sidecarUrl}/v1/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(body),
      });
    const allowed = await post({ actionName: 'run_command', parameters: { command: 'echo e2e' } });
    const allowedBody = await allowed.json();
    check(
      allowedBody.decision === 'ALLOW' && allowedBody.success === true,
      'allowed command executes',
    );
    const blocked = await post({ actionName: 'run_command', parameters: { command: 'rm -rf /' } });
    const blockedBody = await blocked.json();
    check(blockedBody.decision === 'BLOCK', 'dangerous command is blocked');

    console.log('Log redaction:');
    const redacted = await (
      await fetch(`${dashboardUrl}/api/logs`, { headers: authHeaders })
    ).json();
    const entry = redacted.find((item: any) => item.action?.parameters?.command !== undefined);
    check(
      entry?.action?.parameters?.command === '[redacted]',
      'log parameters are redacted by default',
    );
    const raw = await (
      await fetch(`${dashboardUrl}/api/logs?raw=1`, { headers: authHeaders })
    ).json();
    check(
      raw.some((item: any) => item.action?.parameters?.command === 'echo e2e'),
      'raw=1 reveals original parameters',
    );

    console.log('Python SDK:');
    const python = spawn('python', ['python/example_agent.py'], {
      cwd: root,
      env: {
        ...process.env,
        PYTHONPATH: path.join(root, 'python'),
        PERMISCOPE_SIDECAR_URL: sidecarUrl,
        PERMISCOPE_SIDECAR_TOKEN: token,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let pythonOut = '';
    let pythonErr = '';
    python.stdout?.on('data', (chunk) => (pythonOut += chunk.toString()));
    python.stderr?.on('data', (chunk) => (pythonErr += chunk.toString()));
    const pythonCode = await new Promise<number>((resolve) =>
      python.on('close', (code) => resolve(code ?? 1)),
    );
    check(
      pythonCode === 0 &&
        pythonOut.includes('policy decision:') &&
        pythonOut.includes('governed execution:'),
      `Python client talks to live sidecar (code=${pythonCode}, out=${pythonOut}, err=${pythonErr})`,
    );

    console.log('MCP governor:');
    const mcp = new McpGovernor({
      client: { callTool: async () => 'ok' },
      policy: { scopes: [{ actionName: 'mcp:echo', decision: 'ALLOW' }] },
      gatewayOptions: { auditLogger: stubAudit, approvalCache: stubCache },
    });
    const mcpResult = await mcp.callTool('echo', { text: 'hi' });
    check(
      mcpResult.isError === false && mcpResult.decision === 'ALLOW',
      'MCP tool call is governed',
    );

    console.log('Budgets:');
    const budgeted = gateway(
      { scopes: [{ actionName: 'noop', decision: 'ALLOW' }] },
      {
        budget: { maxCalls: 1 },
      },
    );
    await budgeted.run({
      actionName: 'noop',
      parameters: {},
      agentId: 'e2e',
      timestamp: new Date(),
    });
    const budgetResult = await budgeted.run({
      actionName: 'noop',
      parameters: {},
      agentId: 'e2e',
      timestamp: new Date(),
    });
    check(budgetResult.reasonCode === 'BUDGET_EXCEEDED', 'second call exceeds budget');

    console.log('Post-conditions:');
    const postchecked = gateway({
      scopes: [
        {
          actionName: 'noop',
          decision: 'ALLOW',
          postconditions: [{ description: 'must fail', check: () => false }],
        },
      ],
    });
    const postResult = await postchecked.run({
      actionName: 'noop',
      parameters: {},
      agentId: 'e2e',
      timestamp: new Date(),
    });
    check(postResult.reasonCode === 'POSTCONDITION_FAILED', 'post-condition failure is reported');

    console.log('JWT principals:');
    const secret = 'e2e-jwt-secret';
    const jwt = signHs256Token(
      { sub: 'alice', roles: ['admin'], exp: Math.floor(Date.now() / 1000) + 600 },
      secret,
    );
    const principal = await withRequestContext({ token: jwt }, () =>
      verifiedPrincipalProvider({ secret })({
        actionName: 'noop',
        parameters: {},
        agentId: 'spoofed',
        timestamp: new Date(),
      }),
    );
    check(
      principal.id === 'alice' && !!principal.roles?.includes('admin'),
      'JWT principal verified',
    );

    console.log('Package and audit:');
    execSync(`${npm} run check:package`, { cwd: root, stdio: 'ignore' });
    check(true, 'CJS and ESM entry points load');
    const auditDir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-e2e-audit-'));
    const auditLogger = new AuditLogger(auditDir, false, { secret: 'e2e-key', keyId: 'v1' });
    await auditLogger.log({
      timestamp: new Date().toISOString(),
      agentId: 'e2e',
      action: {
        actionName: 'noop',
        parameters: {},
        agentId: 'e2e',
        timestamp: new Date(),
      },
      decision: 'ALLOW',
    });
    const logPath = path.join(auditDir, 'audit.log');
    execSync(`"${process.execPath}" -r ts-node/register src/cli/index.ts verify "${logPath}"`, {
      cwd: root,
      stdio: 'ignore',
      env: {
        ...process.env,
        PERMISCOPE_AUDIT_KEY_RING: JSON.stringify({ v1: 'e2e-key' }),
      },
    });
    check(true, 'signed audit chain verifies via CLI');
    fs.rmSync(auditDir, { recursive: true, force: true });

    console.log('Hook decision records:');
    const hookDir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-e2e-hook-'));
    const hookEnv = {
      ...process.env,
      PERMISCOPE_AUDIT_SECRET: 'e2e-hook-key',
      PERMISCOPE_HOOK_LOG: 'on',
      PERMISCOPE_HOOK_LOG_DIR: hookDir,
    };
    const payload = JSON.stringify({
      hookEventName: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'npm test' },
      session_id: 'e2e',
    });
    const hookOutput = execFileSync(
      process.execPath,
      ['-r', 'ts-node/register', 'src/cli/index.ts', 'hook'],
      { cwd: root, input: payload, env: hookEnv, encoding: 'utf8' },
    );
    check(
      JSON.parse(hookOutput).hookSpecificOutput.permissionDecision === 'allow',
      'hook verdict returned with decision recording enabled',
    );
    execSync(`"${process.execPath}" -r ts-node/register src/cli/index.ts verify "${hookDir}"`, {
      cwd: root,
      stdio: 'ignore',
      env: hookEnv,
    });
    check(true, 'signed hook decision chain verifies via CLI');
    const showOutput = execSync(
      `"${process.execPath}" -r ts-node/register src/cli/index.ts audit show "${hookDir}"`,
      { cwd: root, env: hookEnv, encoding: 'utf8' },
    );
    check(showOutput.includes('claude-code'), 'hook decisions visible via audit show');
    fs.rmSync(hookDir, { recursive: true, force: true });

    console.log('Shared policy file:');
    const policyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-e2e-policy-'));
    const policyFile = path.join(policyDir, '.permiscope', 'policy.json');
    fs.mkdirSync(path.dirname(policyFile), { recursive: true });
    fs.writeFileSync(
      policyFile,
      JSON.stringify({
        version: 1,
        scopes: [
          { id: 'run_command:default', mode: 'extend', allowedCommands: ['python --version'] },
        ],
      }),
    );
    const policyEnv = {
      ...process.env,
      PERMISCOPE_HOOK_LOG: 'off',
      PERMISCOPE_POLICY_FILE: policyFile,
    };
    const showPolicy = execSync(
      `"${process.execPath}" -r ts-node/register src/cli/index.ts policy show`,
      { cwd: root, env: policyEnv, encoding: 'utf8' },
    );
    check(showPolicy.includes('policy.json'), 'policy show discovers the named policy file');
    const validatePolicy = execSync(
      `"${process.execPath}" -r ts-node/register src/cli/index.ts policy validate`,
      { cwd: root, env: policyEnv, encoding: 'utf8' },
    );
    check(validatePolicy.includes('Policy valid'), 'policy validate accepts the file');

    fs.writeFileSync(
      policyFile,
      JSON.stringify({ version: 1, scopes: [{ id: 'missing', decision: 'ALLOW' }] }),
    );
    const invalidPolicy = execFileSync(
      process.execPath,
      ['-r', 'ts-node/register', 'src/cli/index.ts', 'hook'],
      { cwd: root, input: payload, env: policyEnv, encoding: 'utf8' },
    );
    const invalidVerdict = JSON.parse(invalidPolicy).hookSpecificOutput;
    check(
      invalidVerdict.permissionDecision === 'deny' &&
        invalidVerdict.permissionDecisionReason.includes('POLICY_FILE_INVALID'),
      'invalid policy yields a host-shaped deny',
    );
    fs.rmSync(policyDir, { recursive: true, force: true });

    await checkSlowReader();
    console.log('E2E PASSED');
  } finally {
    for (const child of children) child.kill('SIGTERM');
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
