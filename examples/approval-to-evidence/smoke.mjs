import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const report = fileURLToPath(new URL('./report.ts', import.meta.url));
const dashboard = fileURLToPath(new URL('../../dist/dashboard/server.js', import.meta.url));
const cli = join(dirname(require.resolve('permiscope/package.json')), 'dist/cli/index.js');
const originalDirectory = process.cwd();
const workspace = mkdtempSync(join(tmpdir(), 'permiscope-approval-starter-'));
const token = 'example-dashboard-token';

let server;
let currentReport;

try {
  process.chdir(workspace);
  Object.assign(process.env, {
    PERMISCOPE_AUDIT_SECRET: 'example-audit-key',
    PERMISCOPE_DASHBOARD_TOKEN: token,
    PERMISCOPE_DASHBOARD_HOST: '127.0.0.1',
    PERMISCOPE_DASHBOARD_ALLOW_ANONYMOUS: 'false',
    PERMISCOPE_ALLOW_UNSIGNED_AUDIT: 'false',
    PERMISCOPE_DASHBOARD_DATA_DIR: join(workspace, 'data'),
  });
  const { app } = require(dashboard);
  server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', (error) => {
      if (error) reject(error);
      else resolve(listener);
    });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  assert.equal((await fetch(base + '/api/approvals')).status, 401);

  const preview = JSON.parse((await exec(process.execPath, [report, 'preview'])).stdout);
  assert.equal(preview.decision, 'ALLOW');
  assert.equal(preview.evidenceStatus, 'recorded');
  assert.equal(existsSync('reports'), false);

  async function review(status) {
    currentReport = exec(process.execPath, [report, 'publish'], { timeout: 15_000 });
    const completion = currentReport.catch((error) => {
      if (error.code === 1 && error.stdout) return { stdout: error.stdout };
      return { error };
    });
    let request;
    for (let attempt = 0; attempt < 100 && !request; attempt++) {
      const response = await fetch(base + '/api/approvals', { headers });
      assert.equal(response.status, 200);
      request = (await response.json()).find((item) => item.status === 'PENDING');
      if (!request) await delay(50);
    }
    assert.ok(request, 'Expected a pending dashboard request');
    assert.equal(request.actionName, 'export_report');
    assert.equal(request.agentId, 'report-agent');
    const target = request.params.target;
    assert.equal(existsSync(target), false);
    const decision = await fetch(base + '/api/approvals/' + encodeURIComponent(request.id), {
      method: 'POST',
      headers,
      body: JSON.stringify({ status }),
    });
    assert.equal(decision.status, 200);
    assert.equal((await decision.json()).outcome, 'applied');
    const completed = await completion;
    if (completed.error) throw completed.error;
    return { target, result: JSON.parse(completed.stdout) };
  }

  const approved = await review('APPROVED');
  assert.equal(approved.result.outcome, 'completed');
  assert.equal(approved.result.evidenceStatus, 'recorded');
  assert.match(readFileSync(approved.target, 'utf8'), /sample checks complete/);
  const rejected = await review('REJECTED');
  assert.equal(rejected.result.decision, 'BLOCK');
  assert.equal(rejected.result.outcome, 'failed_before_execution');
  assert.equal(existsSync(rejected.target), false);
  assert.equal(readdirSync('reports').length, 1);

  const audit = './logs/audit.log';
  execFileSync(process.execPath, [cli, 'verify', audit], { stdio: 'inherit' });
  const entries = JSON.parse(
    execFileSync(process.execPath, [cli, 'audit', 'show', audit, '--json'], { encoding: 'utf8' }),
  );
  for (const { operationId } of [preview, approved.result, rejected.result]) {
    assert.ok(operationId);
    const phases = entries.filter((entry) => entry.intentHash === operationId);
    assert.deepEqual(phases.map((entry) => entry.phase).sort(), ['INTENT', 'RESULT']);
    assert.ok(phases.every((entry) => entry.signature));
  }
  console.log(
    'Verified preview, dashboard approval, rejection without a write, and signed evidence.',
  );
} finally {
  await currentReport?.catch(() => undefined);
  if (server) await new Promise((resolve) => server.close(resolve));
  process.chdir(originalDirectory);
  rmSync(workspace, { recursive: true, force: true });
}
