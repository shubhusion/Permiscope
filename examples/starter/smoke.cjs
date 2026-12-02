const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { copyFileSync, mkdirSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');

const cli = join(dirname(require.resolve('permiscope/package.json')), 'dist', 'cli', 'index.js');
const workspace = mkdtempSync(join(tmpdir(), 'permiscope-starter-'));

function verdict(command) {
  const output = execFileSync(process.execPath, [cli, 'hook'], {
    cwd: workspace,
    encoding: 'utf8',
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }),
    env: { ...process.env, PERMISCOPE_POLICY_FILE: '', PERMISCOPE_HOOK_LOG: 'off' },
  });
  return JSON.parse(output).hookSpecificOutput.permissionDecision;
}

try {
  const policyDir = join(workspace, '.permiscope');
  mkdirSync(policyDir);
  copyFileSync(join(__dirname, 'policy.json'), join(policyDir, 'policy.json'));
  assert.equal(verdict('node --version'), 'allow');
  assert.equal(verdict('node --help'), 'deny');
  console.log('Starter hook allowed the configured action and blocked the unlisted action.');
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
