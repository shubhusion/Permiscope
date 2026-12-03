import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AuditLogger, ExecutionGateway, PolicyEngine, type Policy } from 'permiscope';

const mode = process.argv[2];
if (mode !== 'preview' && mode !== 'publish') {
  throw new Error('Usage: node report.ts preview|publish');
}
const secret = process.env.PERMISCOPE_AUDIT_SECRET;
if (!secret) throw new Error('Set PERMISCOPE_AUDIT_SECRET to the same key used by the dashboard.');

const target = join('reports', `sample-${randomUUID()}.txt`);
const text = 'Weekly operations report: all sample checks complete.\n';
const policy: Policy = {
  scopes: [
    {
      actionName: 'export_report',
      decision: 'ALLOW',
      when: (action) => action.parameters.mode === 'preview',
    },
    {
      actionName: 'export_report',
      decision: 'REQUIRE_APPROVAL',
      when: (action) => action.parameters.mode === 'publish',
    },
  ],
};

const gateway = new ExecutionGateway(
  new PolicyEngine(policy),
  {
    export_report: async () => {
      if (mode === 'preview') return text;
      await mkdir('reports', { recursive: true });
      await writeFile(target, text, { flag: 'wx' });
      return { target };
    },
  },
  {
    defaultPrincipalId: 'report-agent',
    auditLogger: new AuditLogger('./logs', true, { secret, requireSignature: true }),
    approvalTimeoutMs: 120_000,
  },
);

if (mode === 'publish') console.error(`Review the pending request for ${target} in the dashboard.`);

try {
  const result = await gateway.run({
    actionName: 'export_report',
    parameters: { mode, target: mode === 'publish' ? target : 'preview only' },
    agentId: 'report-agent',
    timestamp: new Date(),
  });
  console.log(JSON.stringify(result));
  process.exitCode = result.success && result.evidenceStatus === 'recorded' ? 0 : 1;
} finally {
  gateway.close();
}
