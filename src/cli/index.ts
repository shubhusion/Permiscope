#!/usr/bin/env node
import * as path from 'path';
import * as fs from 'fs';
import { createAgent } from '../index';
import { AuditLogger } from '../logging/AuditLogger';
import { resolvePolicy } from '../policy/loadPolicy';
import { createHookPolicy } from '../defaults/hookPolicy';
import { Policy } from '../core/types';
import { reportHint } from './hints';
import { buildReport, parseSince, renderHtml, renderTextSummary } from './report';
import { enabled, flush, record, recordError } from '../telemetry';

/**
 * Verification is read-only: never construct a logger against a path that does
 * not exist, and treat flag-like arguments as usage errors rather than files.
 */
export function resolveVerifyTarget(raw: string | undefined): {
  target: string;
  label: string;
  loggerOptions: { segmented: boolean; logDir?: string; logPath?: string };
} {
  if (raw?.startsWith('-')) {
    throw new Error('Usage: permiscope verify [audit.log|audit-directory|manifest.json]');
  }
  const target = path.resolve(raw ?? './logs/audit.log');
  if (!fs.existsSync(target)) throw new Error(`Audit target not found: ${target}`);
  const isDirectory = fs.statSync(target).isDirectory();
  const segmented = isDirectory || path.basename(target) === 'manifest.json';
  if (segmented) {
    const manifest = isDirectory ? path.join(target, 'manifest.json') : target;
    if (!fs.existsSync(manifest)) throw new Error(`Segment manifest not found: ${manifest}`);
  }
  return {
    target,
    label: isDirectory ? path.join(target, 'manifest.json') : target,
    loggerOptions: segmented
      ? { segmented: true, logDir: isDirectory ? target : path.dirname(target) }
      : { segmented: false, logPath: target },
  };
}

const OBSERVATIONAL_HOOK_EVENTS = new Set([
  'PostToolUse',
  'postToolUse',
  'afterShellExecution',
  'afterMCPExecution',
  'afterFileEdit',
  'sessionStart',
  'sessionEnd',
  'preCompact',
  'PreCompact',
  'stop',
  'Stop',
]);

type HookTarget = 'claude' | 'cursor' | 'codex';

/** A host-shaped deny for the given reason, or null for observational events. */
function hostDenyOutput(host: HookTarget, raw: string, reason: string): unknown | null {
  let event = 'PreToolUse';
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const value = parsed as { hookEventName?: string; hook_event_name?: string };
      event = value.hookEventName ?? value.hook_event_name ?? event;
    }
  } catch {
    // A malformed payload still gets a deny for permission events.
  }
  if (OBSERVATIONAL_HOOK_EVENTS.has(event)) return null;

  if (host === 'cursor') {
    return { permission: 'deny', user_message: reason, agent_message: reason };
  }
  if (host === 'codex' && event === 'PermissionRequest') {
    return {
      hookSpecificOutput: {
        hookEventName: 'PermissionRequest',
        decision: { behavior: 'deny', message: reason },
      },
    };
  }
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
  };
}

/** An invalid policy file must produce a host-shaped deny, never an implicit allow. */
function policyDenyOutput(host: HookTarget, raw: string, message: string): unknown | null {
  return hostDenyOutput(host, raw, `Permiscope blocked: POLICY_FILE_INVALID: ${message}`);
}

/**
 * Run a host hook adapter fail-closed (#337): an unexpected throw must produce
 * a host-shaped deny (or a non-zero exit for observational events), never
 * no-output-plus-exit-0, which hosts may treat as an implicit allow.
 */
async function dispatchHook(
  host: HookTarget,
  raw: string,
  run: () => Promise<unknown>,
): Promise<void> {
  try {
    const output = await run();
    if (output) process.stdout.write(`${JSON.stringify(output)}\n`);
  } catch (error: any) {
    const message = String(error?.message ?? error).slice(0, 300);
    console.error(`❌ Hook error: ${message}`);
    const output = hostDenyOutput(host, raw, `Permiscope blocked: HOOK_ERROR: ${message}`);
    if (output) {
      process.stdout.write(`${JSON.stringify(output)}\n`);
    } else {
      process.exitCode = 1;
    }
  }
}

function readHookPolicy(host: HookTarget, raw: string): Policy | null {
  try {
    return resolvePolicy({ basePolicy: createHookPolicy() }).policy;
  } catch (error: any) {
    const output = policyDenyOutput(host, raw, error.message);
    if (output) process.stdout.write(`${JSON.stringify(output)}\n`);
    return null;
  }
}

async function runDemo() {
  // Import dynamically or just move logic here to avoid circularity if index.ts exports createAgent
  // Actually src/index.ts imports this file? No, it imports Adapter.
  // Let's just move the demo logic here.
  console.clear();
  console.log('🔒 \x1b[36mWelcome to Permiscope\x1b[0m - The Trust Layer for AI Agents\n');
  console.log('We are setting up a secure agent with \x1b[32mZero Configuration\x1b[0m...\n');

  const agent = createAgent();
  console.log('✅ Agent initialized with Default Safe Policy.\n');

  await new Promise((r) => setTimeout(r, 800));

  console.log('► [Action 1] Agent tries SAFE command: \x1b[33m\'echo "Hello World"\'\x1b[0m');
  try {
    const res = await agent.act('run_command', { command: 'echo "Hello World"' });
    console.log(`   Running... \n   \x1b[32m✔ ALLOWED:\x1b[0m Output: "${res.trim()}"`);
  } catch (e: any) {
    console.log(`   ❌ BLOCKED: ${e.message}`);
  }

  console.log('');
  await new Promise((r) => setTimeout(r, 1000));

  console.log("► [Action 2] Agent tries DANGEROUS command: \x1b[33m'rm -rf /'\x1b[0m");
  try {
    await agent.act('run_command', { command: 'rm -rf /' });
  } catch {
    console.log(`   \x1b[31m🛡️  BLOCKED BY POLICY:\x1b[0m Dangerous pattern detected!`);
    console.log(`   (Your system is safe)`);
  }

  console.log("\n✨ \x1b[36mDemo Complete.\x1b[0m That's the power of Permiscope.");
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--demo') || args[0] === 'demo') {
    await runDemo();
    process.exit(0);
  }

  if (args[0] === 'serve') {
    const token = process.env.PERMISCOPE_SIDECAR_TOKEN;
    if (!token) {
      console.error('Set PERMISCOPE_SIDECAR_TOKEN before starting the sidecar.');
      process.exit(1);
    }
    const { startSidecar } = await import('../sidecar/server');
    let policy: Policy;
    try {
      policy = resolvePolicy().policy;
    } catch (error: any) {
      console.error(`❌ ${error.message}`);
      process.exit(1);
      return;
    }
    const host = process.env.PERMISCOPE_SIDECAR_HOST ?? '127.0.0.1';
    const port = Number(process.env.PERMISCOPE_SIDECAR_PORT ?? 8787);
    await startSidecar({ policy, token, host, port });
    console.log(`Permiscope sidecar listening on http://${host}:${port}`);
    return;
  }

  if (args[0] === 'hook' && args[1] === 'cursor') {
    const raw = fs.readFileSync(0, 'utf-8');
    const policy = readHookPolicy('cursor', raw);
    if (!policy) return;
    await dispatchHook('cursor', raw, async () => {
      const { runCursorHook } = await import('../hooks/cursor');
      return runCursorHook(raw, policy);
    });
    return;
  }

  if (args[0] === 'hook' && args[1] === 'codex') {
    const raw = fs.readFileSync(0, 'utf-8');
    const policy = readHookPolicy('codex', raw);
    if (!policy) return;
    await dispatchHook('codex', raw, async () => {
      const { runCodexHook } = await import('../hooks/codex');
      return runCodexHook(raw, policy);
    });
    return;
  }

  if (args[0] === 'hook' && args[1]) {
    console.error(`❌ Unsupported hook host: ${args[1]}`);
    process.exit(2);
    return;
  }

  if (args[0] === 'hook') {
    const raw = fs.readFileSync(0, 'utf-8');
    const policy = readHookPolicy('claude', raw);
    if (!policy) return;
    await dispatchHook('claude', raw, async () => {
      const { runHook } = await import('../hooks/claude');
      return runHook(raw, policy);
    });
    return;
  }

  if (args[0] === 'init' || args[0] === 'doctor') {
    const { detectHost, runInit, runInitUndo, runDoctor, buildReport, readHookActivity } =
      await import('./setup');
    const hostFlag = args.find((arg) => arg.startsWith('--host='))?.slice('--host='.length);
    const host = detectHost(process.cwd(), hostFlag);

    if (args[0] === 'doctor') {
      if (args.includes('--report')) {
        process.stdout.write(buildReport(process.cwd(), host));
        return;
      }
      if (args[0] === 'doctor' && args.includes('--json')) {
        const hooks = readHookActivity(process.cwd());
        const checks = runDoctor(process.cwd(), host, hooks);
        console.log(JSON.stringify({ checks, hooks }, null, 2));
        if (checks.some((check) => check.status === 'fail')) process.exit(1);
        return;
      }
      const checks = runDoctor(process.cwd(), host);
      for (const check of checks) {
        const mark = check.status === 'ok' ? 'ok' : check.status === 'warn' ? 'warn' : 'FAIL';
        console.log(`  ${mark}  ${check.name}: ${check.detail}`);
      }
      if (checks.some((check) => check.status === 'fail')) {
        console.error(`\n${reportHint()}`);
        process.exit(1);
      }
      return;
    }

    const yes = args.includes('--yes');
    const interactive = !yes && process.stdin.isTTY && process.stdout.isTTY;
    if (!host && (hostFlag !== undefined || !interactive)) {
      console.error(
        'Could not detect exactly one agent host. Use --host=claude|cursor|codex|opencode.',
      );
      process.exitCode = 2;
      return;
    }
    const rl = interactive
      ? (await import('readline')).createInterface({ input: process.stdin, output: process.stdout })
      : undefined;
    let closed = false;
    rl?.once('close', () => {
      closed = true;
    });
    try {
      const initOptions = {
        hostFlag,
        yes,
        writeLine: (line: string) => console.log(line),
        ask:
          rl &&
          ((prompt: string) =>
            new Promise<string | undefined>((resolve) => {
              if (closed) {
                resolve(undefined);
                return;
              }
              const onClose = () => resolve(undefined);
              rl.once('close', onClose);
              rl.question(prompt, (answer: string) => {
                rl.removeListener('close', onClose);
                resolve(answer);
              });
            })),
      };
      if (args[0] === 'init' && args.includes('--undo')) {
        await runInitUndo(process.cwd(), initOptions);
      } else {
        await runInit(process.cwd(), initOptions);
      }
    } catch (error) {
      console.error(`❌ ${(error as Error).message}`);
      console.error(`\n${reportHint()}`);
      process.exitCode = 1;
    } finally {
      rl?.close();
    }
    return;
  }

  if (args[0] === 'report') {
    let since: Date | undefined;
    let out: string | undefined;
    let json = false;
    let raw = false;
    // Strict parsing (#342): missing values, stray positionals, unknown flags,
    // and --json+--out combinations are usage errors (exit 2), never silent.
    const parseError = (message: string): void => {
      console.error(`❌ ${message}`);
      console.error(
        'Usage: permiscope report [--since 24h|7d|30d|ISO-date] [--out report.html] [--json] [--raw]',
      );
      process.exit(2);
    };
    const rest = args.slice(1);
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i];
      if (arg === '--json') {
        json = true;
      } else if (arg === '--raw') {
        raw = true;
      } else if (arg === '--since' || arg === '--out') {
        const value = rest[i + 1];
        if (value === undefined || value.startsWith('-')) {
          parseError(`Option ${arg} requires a value`);
          return;
        }
        if (arg === '--since') {
          try {
            since = parseSince(value);
          } catch (error: any) {
            parseError(error.message);
            return;
          }
        } else {
          out = value;
        }
        i += 1;
      } else if (arg.startsWith('--since=')) {
        const value = arg.slice('--since='.length);
        if (!value) {
          parseError('Option --since requires a value');
          return;
        }
        try {
          since = parseSince(value);
        } catch (error: any) {
          parseError(error.message);
          return;
        }
      } else if (arg.startsWith('--out=')) {
        const value = arg.slice('--out='.length);
        if (!value) {
          parseError('Option --out requires a value');
          return;
        }
        out = value;
      } else {
        parseError(`Unknown report option: ${arg}`);
        return;
      }
    }
    if (json && out) {
      parseError('Options --json and --out cannot be combined');
      return;
    }
    if (raw) {
      console.error(
        'warning: --raw includes logged command text and paths; review before sharing.',
      );
    }
    let report;
    try {
      report = buildReport({ since, raw });
    } catch {
      console.error('❌ Audit log could not be read; treating the chain as invalid');
      process.exit(2);
      return;
    }
    if (!report.chainValid) {
      for (const error of report.chainErrors.slice(0, 10)) console.error(`  - ${error}`);
    }
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else if (out) {
      const target = path.resolve(out);
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, renderHtml(report));
      } catch (error: any) {
        console.error(`❌ Could not write report: ${error.message}`);
        process.exit(2);
        return;
      }
      console.log(`${renderTextSummary(report)} · wrote ${out}`);
    } else {
      console.log(renderTextSummary(report));
    }
    process.exitCode = report.chainValid ? 0 : 2;
    return;
  }

  if (args[0] === 'eval') {
    const { runEval } = await import('../eval/runner');
    const result = await runEval(args[1]);
    console.log(
      `Permiscope eval v${result.version}: ${result.passed}/${result.total} passed (${result.passRate.toFixed(1)}%)`,
    );
    for (const failure of result.failures) {
      console.error(`  ✗ ${failure.id}: expected ${failure.expected}, got ${failure.actual}`);
    }
    process.exit(result.failed === 0 ? 0 : 1);
  }

  if (args[0] === 'audit' && args[1] === 'show') {
    const json = args.includes('--json');
    const limitFlag = args.find((arg) => arg.startsWith('--limit='));
    const limit = limitFlag ? Number(limitFlag.slice('--limit='.length)) : 20;
    const targetArg = args.find((arg, index) => index >= 2 && !arg.startsWith('-'));
    const target = targetArg ?? '.permiscope/logs/hooks';
    try {
      const resolved = resolveVerifyTarget(target);
      const logger = new AuditLogger(path.dirname(resolved.target), false, {
        ...resolved.loggerOptions,
        readOnly: true,
      });
      const entries = logger.readEntries();
      const shown =
        Number.isFinite(limit) && limit > 0 ? entries.slice(-limit) : entries.slice(-20);
      if (json) {
        console.log(JSON.stringify(shown.reverse(), null, 2));
      } else {
        console.log(
          ['TIMESTAMP', 'HOST/PHASE', 'TOOL/ACTION', 'VERDICT', 'EFFECT', 'REASON'].join(' | '),
        );
        for (const entry of shown.reverse()) {
          const hook = entry.hook;
          console.log(
            [
              entry.timestamp,
              hook?.host ?? entry.phase ?? '-',
              hook?.tool ?? entry.action?.actionName ?? '-',
              hook?.verdict ?? entry.decision,
              hook?.hostEffect ?? '-',
              (hook?.reason ?? '').slice(0, 120),
            ].join(' | '),
          );
        }
      }
    } catch (error: any) {
      console.error(`❌ ${error.message}`);
      process.exit(2);
    }
    return;
  }

  if (args[0] === 'audit' && args[1] === 'migrate') {
    const source = path.resolve(args[2] || './logs/audit.log');
    const target = path.resolve(args[3] || './logs/audit');
    try {
      const { migrateLegacyAudit } = await import('../logging/migrateAudit');
      const result = migrateLegacyAudit(source, target);
      console.log(`✅ Migrated ${result.entries} entries to ${result.segmentDir}`);
    } catch (error: any) {
      console.error(`❌ Migration failed: ${error.message}`);
      process.exit(1);
    }
    return;
  }

  if (args[0] === 'audit' && args[1] === 'recover') {
    const target = args[2] ?? './logs/audit';
    let resolved;
    try {
      resolved = resolveVerifyTarget(target);
    } catch (error: any) {
      console.error(`❌ ${error.message}`);
      process.exit(2);
      return;
    }
    try {
      const logger = new AuditLogger(path.dirname(resolved.target), false, resolved.loggerOptions);
      await logger.recover();
      console.log(`✓ Audit recovery complete: ${resolved.label}`);
    } catch (error: any) {
      console.error(`❌ Audit recovery failed: ${error.message}`);
      process.exit(1);
    }
    return;
  }

  if (args[0] === 'verify') {
    let resolved;
    try {
      resolved = resolveVerifyTarget(args[1]);
    } catch (error: any) {
      console.error(`❌ ${error.message}`);
      process.exit(2);
      return;
    }
    let result;
    try {
      const logger = new AuditLogger(path.dirname(resolved.target), false, {
        ...resolved.loggerOptions,
        readOnly: true,
      });
      result = logger.verifyReport();
    } catch {
      // Input-derived failures (corrupt manifest/keys) are an invalid chain,
      // not a stack trace with exit 0 (#338). No raw content is echoed.
      console.error(`❌ Audit chain invalid: ${resolved.label}`);
      console.error('  - Audit log could not be read; treating the chain as invalid');
      process.exit(1);
      return;
    }
    const label = resolved.label;
    if (result.valid) {
      console.log(`✅ Audit chain valid: ${label}`);
    } else {
      console.error(`❌ Audit chain invalid: ${label}`);
      for (const error of result.errors.slice(0, 10)) console.error(`  - ${error}`);
      if (result.errors.length > 10) {
        console.error(`  ... and ${result.errors.length - 10} more error(s)`);
      }
    }
    console.log(`Chain integrity: ${result.integrityValid ? 'valid' : 'invalid'}`);
    const { verified, unsigned, missingKey, invalid } = result.signatures;
    console.log(
      `Signatures checked (entries and anchors): ${verified} verified, ${unsigned} unsigned, ${missingKey} missing key, ${invalid} invalid`,
    );
    process.exit(result.valid ? 0 : 1);
  }

  if (args[0] === 'policy' && (args[1] === 'show' || args[1] === 'validate')) {
    try {
      const loaded = resolvePolicy();
      if (args[1] === 'validate') {
        console.log(`✅ Policy valid: ${loaded.source} (${loaded.policy.scopes.length} scopes)`);
      } else {
        console.log(`Source: ${loaded.source}`);
        for (const scope of loaded.policy.scopes) {
          const guardrails = [
            scope.allowedCommands ? `commands=${scope.allowedCommands.length}` : undefined,
            scope.allowedPaths ? `paths=${scope.allowedPaths.length}` : undefined,
            scope.blockedCommandPatterns
              ? `blocks=${scope.blockedCommandPatterns.length}`
              : undefined,
            scope.roles ? `roles=${scope.roles.length}` : undefined,
          ].filter(Boolean);
          console.log(
            `  [${scope.id ?? '-'}] ${scope.actionName} ${scope.decision}${
              guardrails.length ? ` (${guardrails.join(', ')})` : ''
            }${scope.when || scope.guard || scope.validator ? ' [code predicate]' : ''}`,
          );
        }
        for (const warning of loaded.warnings) console.log(`  ⚠ ${warning}`);
      }
    } catch (error: any) {
      console.error(`❌ ${error.message}`);
      process.exit(1);
    }
    return;
  }

  if (args.length === 0) {
    console.log('Usage: permiscope <command> [args...]');
    console.log('Example: permiscope run_command "echo hello"');
    console.log('         permiscope read_file "C:/Safe/data.txt"');
    console.log('         permiscope init [--host=claude|cursor|codex|opencode] [--yes] [--undo]');
    console.log(
      '         permiscope doctor [--host=...] [--report] [--json]  (redacted issue diagnostics)',
    );
    console.log('         permiscope eval [cases.json]');
    console.log(
      '         permiscope hook [cursor|codex]  (hook JSON on stdin; default: Claude Code)',
    );
    console.log('         permiscope policy show | policy validate');
    console.log('         permiscope verify [audit.log|segment-dir|manifest.json]');
    console.log('         permiscope audit show [hook-log-dir] [--limit N] [--json]');
    console.log(
      '         permiscope report [--since 24h|7d|30d|ISO] [--out report.html] [--json] [--raw]',
    );
    console.log('         permiscope audit migrate [audit.log] [segment-dir]');
    console.log('         permiscope audit recover [segment-dir|manifest.json]');
    console.log('         permiscope serve  (needs PERMISCOPE_SIDECAR_TOKEN)');
    console.log('         permiscope --demo');
    process.exit(1);
  }

  const actionName = args[0];
  const paramsRaw = args.slice(1).join(' ');

  let parameters: any = {};
  if (actionName === 'run_command') {
    if (!paramsRaw) {
      console.error('❌ Error: run_command requires a command string.');
      console.log('Example: permiscope run_command "echo hello"');
      process.exit(1);
    }
    parameters = { command: paramsRaw };
  } else if (actionName === 'read_file' || actionName === 'write_file') {
    if (!args[1]) {
      console.error(`❌ Error: ${actionName} requires a file path.`);
      console.log(`Example: permiscope ${actionName} "C:/Safe/data.txt"`);
      process.exit(1);
    }
    parameters = { path: args[1] };
  } else {
    parameters = { args: args.slice(1) };
  }

  console.log(`🔒 Permiscope protecting action: ${actionName}`);
  const agent = createAgent();

  try {
    const result = await agent.act(actionName, parameters);
    console.log('\n--- Output ---');
    console.log(result);
    console.log('--------------');
    if (
      result &&
      typeof result === 'object' &&
      'decision' in result &&
      typeof (result as { decision?: unknown }).decision === 'string'
    ) {
      const decision = (result as { decision: string }).decision;
      record(decision);
      if (decision === 'BLOCK') console.log(`\n${reportHint()}`);
    }
  } catch (error: any) {
    recordError();
    console.error('\n❌ Action failed:', error.message);
    console.error(`\n${reportHint()}`);
  }

  if (enabled()) {
    const { detectHost } = await import('./setup');
    flush(detectHost(process.cwd()) ?? 'unknown');
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
