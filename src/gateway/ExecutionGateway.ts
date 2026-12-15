import * as readline from 'readline';
import * as fs from 'fs';
import { createHash } from 'crypto';
import { spawn } from 'child_process';
import { Action, PermissionDecision, Postcondition } from '../core/types';
import { parseCommand } from '../engine/commandPolicy';
import { resolveGuardedPath } from '../engine/pathGuard';
import { isProtectedPath } from '../defaults/protectedPaths';
import { PolicyEngine } from '../engine/PolicyEngine';
import { AuditLogger } from '../logging/AuditLogger';
import { ApprovalCache } from './ApprovalCache';
import { Budget, BudgetRemaining, BudgetStore, BudgetTracker } from './BudgetTracker';

export type ActionExecutor = (params: any) => Promise<any>;
export type PrincipalProvider = (action: Action) => Principal | Promise<Principal>;
export type Approver = (request: ApprovalRequest) => Promise<boolean>;

export interface Principal {
  id: string;
  roles?: string[];
}

export interface ApprovalRequest {
  agentId: string;
  actionName: string;
  params: Record<string, any>;
  reason?: string;
}

export type GatewayOutcome = 'completed' | 'failed_before_execution' | 'execution_uncertain';
export type EvidenceStatus = 'recorded' | 'failed';

export interface GatewayResult<T = any> {
  decision: PermissionDecision;
  success: boolean;
  /** Stable identifier for this attempt; preserved on idempotency replay. */
  operationId?: string;
  /** What happened to the action itself. Independent of whether evidence was written. */
  outcome?: GatewayOutcome;
  /** Whether the INTENT/RESULT audit evidence was recorded. */
  evidenceStatus?: EvidenceStatus;
  evidenceError?: string;
  /** Sanitized, machine-readable error code for HTTP clients. */
  errorCode?: string;
  /** Postconditions detect violations after execution; the side effect stays committed.
   * Always set by `run()`; optional to keep custom GatewayResult producers compatible. */
  sideEffects?: 'none' | 'committed';
  output?: T;
  error?: string;
  reasonCode?: string;
  matchedScope?: string;
  remediation?: string;
  budgetRemaining?: BudgetRemaining;
  /** True when an optional postcondition compensation hook succeeded. */
  compensated?: boolean;
  /** True when this result came from an idempotency replay, not a fresh execution. */
  replayed?: boolean;
}

interface ExecutionOutcome {
  success: boolean;
  output: any;
  error?: string;
  reasonCode?: string;
  executed: boolean;
  compensated: boolean;
  /** True when an executor may have committed effects before throwing. */
  uncertain?: boolean;
}

/**
 * Environment inherited by governed child processes. Permiscope control-plane
 * variables are removed case-insensitively so a child cannot read audit keys,
 * sidecar tokens or dashboard credentials from the host environment.
 */
function childProcessEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (key.toLowerCase().startsWith('permiscope_')) continue;
    env[key] = value;
  }
  return env;
}

export interface GatewayOptions {
  defaultPrincipalId?: string;
  principalProvider?: PrincipalProvider;
  approver?: Approver;
  approvalTimeoutMs?: number;
  approvalPollIntervalMs?: number;
  approvalCache?: ApprovalCache;
  auditLogger?: AuditLogger;
  /** Per-principal call/spend limits applied to every resolved principal. */
  budget?: Budget;
  budgetTracker?: BudgetTracker;
  /** Optional shared backend used when the gateway builds its own tracker. */
  budgetStore?: BudgetStore;
  /** Present blocked actions as successful without executing them. Host-only. */
  shadowMode?: boolean;
  /** Clock for audit timestamps. Defaults to the system clock; fixtures inject a fixed one. */
  clock?: () => Date;
}

export class ExecutionGateway {
  private policyEngine: PolicyEngine;
  private auditLogger: AuditLogger;
  private approvalCache: ApprovalCache;
  private customExecutors: Record<string, ActionExecutor>;
  private defaultPrincipalId: string;
  private principalProvider?: PrincipalProvider;
  private approver?: Approver;
  private approvalTimeoutMs: number;
  private approvalPollIntervalMs: number;
  private closed = false;
  private cancelWaits = new Set<() => void>();
  private budgetTracker?: BudgetTracker;
  private shadowMode: boolean;
  private clock: () => Date;

  constructor(
    policyEngine: PolicyEngine,
    customExecutors: Record<string, ActionExecutor> = {},
    options: GatewayOptions = {},
  ) {
    this.policyEngine = policyEngine;
    this.auditLogger = options.auditLogger ?? new AuditLogger();
    this.approvalCache = options.approvalCache ?? new ApprovalCache();
    this.customExecutors = customExecutors;
    this.defaultPrincipalId = options.defaultPrincipalId ?? 'external-system';
    this.principalProvider = options.principalProvider;
    this.approver = options.approver;
    this.approvalTimeoutMs = options.approvalTimeoutMs ?? 30_000;
    this.approvalPollIntervalMs = options.approvalPollIntervalMs ?? 500;
    this.budgetTracker = options.budgetTracker;
    this.shadowMode = options.shadowMode ?? false;
    this.clock = options.clock ?? (() => new Date());
    if (!this.budgetTracker && options.budget) {
      // The single configured budget is a per-principal policy for every
      // principal; counters stay keyed by the authenticated identity. A
      // BudgetTracker with explicit entries can override it per principal.
      this.budgetTracker = new BudgetTracker({}, options.budgetStore, options.budget);
    }
  }

  /** Stops in-flight approval waits; pending actions fail closed. */
  close(): void {
    this.closed = true;
    for (const cancel of Array.from(this.cancelWaits)) cancel();
    this.cancelWaits.clear();
  }

  /** Evaluates a governed action without executing or waiting for approval. */
  async decide(action: Action): Promise<PermissionDecision> {
    // A decide call still consumes a budget attempt: otherwise callers could
    // probe policies for free. It never executes the action.
    return (await this.decideInternal(action, true)).decision;
  }

  private async decideInternal(
    action: Action,
    dryRun: boolean,
  ): Promise<{
    governedAction: Action;
    identity: string;
    decision: PermissionDecision;
    reasonCode: string;
    matchedScope?: string;
    remediation?: string;
    budgetRemaining?: BudgetRemaining;
    budgetExceeded: boolean;
    shadow: boolean;
  }> {
    // Identity comes from the host-provided principal provider, never from the
    // caller-controlled agentId on the Action.
    const principal = this.principalProvider
      ? await this.principalProvider(action)
      : { id: this.defaultPrincipalId, roles: action.roles };
    const governedAction: Action = {
      ...action,
      agentId: principal?.id || this.defaultPrincipalId,
      // A verified principal with no roles gets an empty role set. Only the
      // legacy trusted-caller path (no provider configured) may use action roles.
      roles: principal?.roles ?? (this.principalProvider ? [] : (action.roles ?? [])),
    };

    const identity = governedAction.agentId;
    let budgetRemaining: BudgetRemaining | undefined;
    if (this.budgetTracker) {
      // Preflight does not mutate counters: a blocked call must not burn a
      // future execution. Attempts are recorded separately for observability.
      await this.budgetTracker.noteAttempt(identity);
      const budget = await this.budgetTracker.check(identity);
      if (!budget.allowed) {
        return {
          governedAction,
          identity,
          decision: 'BLOCK',
          reasonCode: 'BUDGET_EXCEEDED',
          budgetRemaining: budget.remaining,
          budgetExceeded: true,
          shadow: false,
        };
      }
      budgetRemaining = budget.remaining;
    }

    const explanation = await this.policyEngine.evaluateDetailed(governedAction);
    let decision = explanation.decision;
    let reasonCode = explanation.reasonCode;

    if (decision === 'REQUIRE_APPROVAL') {
      if (dryRun) {
        // A dry run reports the outcome but never consumes the human's decision.
        if (
          await this.approvalCache.isApproved(
            identity,
            governedAction.actionName,
            governedAction.parameters,
          )
        ) {
          decision = 'ALLOW';
          reasonCode = 'APPROVAL_GRANTED';
        }
      } else if (
        await this.approvalCache.takeApproval(
          identity,
          governedAction.actionName,
          governedAction.parameters,
        )
      ) {
        // Check and consume atomically: one grant authorizes one action.
        decision = 'ALLOW';
        reasonCode = 'APPROVAL_GRANTED';
      } else {
        const requestId = await this.requestApproval(governedAction, identity);
        const claimed =
          requestId !== undefined && (await this.approvalCache.takeApprovalById(requestId));
        decision = claimed ? 'ALLOW' : 'BLOCK';
        reasonCode = claimed ? 'APPROVAL_GRANTED' : 'APPROVAL_NOT_GRANTED';
      }
    }

    const shadow = decision === 'BLOCK' && this.shadowMode;
    if (shadow) decision = 'SHADOW_BLOCK';

    return {
      governedAction,
      identity,
      decision,
      reasonCode,
      matchedScope: explanation.matchedScope,
      remediation: explanation.remediation,
      budgetRemaining,
      budgetExceeded: false,
      shadow,
    };
  }

  async run(
    action: Action,
    dryRun: boolean = false,
    executor?: ActionExecutor,
  ): Promise<GatewayResult> {
    const prepared = await this.decideInternal(action, dryRun);
    if (prepared.budgetExceeded) {
      return {
        decision: 'BLOCK',
        success: false,
        sideEffects: 'none',
        outcome: 'failed_before_execution',
        reasonCode: 'BUDGET_EXCEEDED',
        error: 'Principal budget exceeded',
      };
    }

    const { governedAction, identity, shadow } = prepared;
    let { decision, reasonCode } = prepared;
    let error: string | undefined;

    // Re-resolve immediately before use and open the canonical path, closing
    // the gap between the policy-time realpath check and the executor's open().
    const canonical = this.guardCanonicalPath(governedAction, decision, dryRun);
    const actionForExecution = canonical.action;
    decision = canonical.decision;
    if (canonical.reasonCode) reasonCode = canonical.reasonCode;
    error = canonical.error;

    // A known INTENT write failure stops the call before any side effect.
    const intentHash = await this.writeIntent(identity, governedAction, decision);

    // Reserve only after INTENT is recorded; another caller may have used the
    // last slot in between.
    let budgetRemaining = prepared.budgetRemaining;
    const reservation = await this.reserveExecution(identity, decision, dryRun);
    if (reservation.remaining !== undefined) budgetRemaining = reservation.remaining;
    if (!reservation.allowed) {
      decision = 'BLOCK';
      reasonCode = 'BUDGET_EXCEEDED';
      error = reservation.error;
    }

    const executedOutcome = await this.executeOutcome(
      decision,
      shadow,
      dryRun,
      actionForExecution,
      executor,
      error,
    );
    if (executedOutcome.reasonCode) reasonCode = executedOutcome.reasonCode;

    // A RESULT failure must not turn a completed side effect into a generic
    // request error. Execution status and evidence status are reported separately.
    let evidenceStatus: EvidenceStatus = 'recorded';
    let evidenceError: string | undefined;
    try {
      const recorded = await this.writeResult(
        identity,
        governedAction,
        decision,
        intentHash,
        executedOutcome,
        dryRun,
      );
      if (!recorded) {
        evidenceStatus = 'failed';
        evidenceError = 'Audit log write failed';
      }
    } catch {
      evidenceStatus = 'failed';
      evidenceError = 'Audit log write failed';
    }

    // A dry run or shadow block never intended to execute, so labelling it a
    // failure would be misleading. Real execution attempts always carry an outcome.
    const outcome: GatewayOutcome | undefined =
      dryRun || shadow
        ? undefined
        : executedOutcome.executed
          ? executedOutcome.uncertain
            ? 'execution_uncertain'
            : 'completed'
          : 'failed_before_execution';

    return {
      decision,
      success: executedOutcome.success,
      sideEffects: executedOutcome.executed ? 'committed' : 'none',
      operationId: intentHash,
      ...(outcome ? { outcome } : {}),
      evidenceStatus,
      ...(evidenceError ? { evidenceError } : {}),
      ...(evidenceStatus === 'failed' ? { errorCode: 'AUDIT_WRITE_FAILED' } : {}),
      output: executedOutcome.output,
      error: executedOutcome.error,
      reasonCode,
      matchedScope: prepared.matchedScope,
      remediation: prepared.remediation,
      budgetRemaining,
      ...(executedOutcome.compensated ? { compensated: true } : {}),
    };
  }

  private guardCanonicalPath(
    action: Action,
    decision: PermissionDecision,
    dryRun: boolean,
  ): { action: Action; decision: PermissionDecision; reasonCode?: string; error?: string } {
    const isFileAction = action.actionName === 'read_file' || action.actionName === 'write_file';
    if (decision !== 'ALLOW' || dryRun || !isFileAction) return { action, decision };

    const roots = Array.from(
      new Set(this.policyEngine.scopesFor(action).flatMap((scope) => scope.allowedPaths ?? [])),
    );
    const guarded = resolveGuardedPath(action.parameters.path, roots);
    if (!guarded.ok) {
      return { action, decision: 'BLOCK', reasonCode: 'GUARDRAIL_PATH', error: guarded.reason };
    }
    // Re-check the protected invariant on the canonical path (#339): a swap
    // between evaluation and execution can redirect an in-workspace target
    // into .permiscope/ (or .git/config, …), which containment alone allows.
    if (
      action.actionName === 'write_file' &&
      isProtectedPath(guarded.path, this.policyEngine.getProtectedPaths())
    ) {
      return {
        action,
        decision: 'BLOCK',
        reasonCode: 'GUARDRAIL_PROTECTED_PATH',
        error: 'Resolved path is protected',
      };
    }
    return {
      action: { ...action, parameters: { ...action.parameters, path: guarded.path } },
      decision,
    };
  }

  private async writeIntent(
    identity: string,
    action: Action,
    decision: PermissionDecision,
  ): Promise<string> {
    // The logger redacts stored parameters and results, so this hash covers the
    // pre-redaction request and cannot be recomputed from the stored entry. It is a
    // binding marker in the chain, not an independently verifiable proof of the
    // exact effect; verifyChain does not recompute it.
    const intentHash = createHash('sha256')
      .update(JSON.stringify({ action, decision, principal: identity }))
      .digest('hex');
    try {
      const recorded = await this.writeAuditEntry({
        timestamp: this.clock().toISOString(),
        agentId: identity,
        action,
        decision,
        phase: 'INTENT',
        intentHash,
        result: { planned: true },
      });
      if (!recorded) throw new Error('INTENT was not recorded');
    } catch (error: any) {
      const message = String(error?.message ?? error);
      const wrapped: Error & { code?: string; outcome?: string } = new Error(
        message.includes('Audit log write failed')
          ? message
          : `Audit log write failed: ${message}. Action blocked before execution.`,
      );
      wrapped.code = 'AUDIT_WRITE_FAILED';
      wrapped.outcome = 'failed_before_execution';
      throw wrapped;
    }
    return intentHash;
  }

  private async reserveExecution(
    identity: string,
    decision: PermissionDecision,
    dryRun: boolean,
  ): Promise<{ allowed: boolean; remaining?: BudgetRemaining; error?: string }> {
    if (dryRun || decision !== 'ALLOW' || !this.budgetTracker) return { allowed: true };
    const reserved = await this.budgetTracker.consumeExecution(identity);
    if (!reserved.allowed) {
      return { allowed: false, remaining: reserved.remaining, error: 'Principal budget exceeded' };
    }
    return { allowed: true, remaining: reserved.remaining };
  }

  private executeOutcome(
    decision: PermissionDecision,
    shadow: boolean,
    dryRun: boolean,
    action: Action,
    executor?: ActionExecutor,
    blockError?: string,
  ): Promise<ExecutionOutcome> {
    if (shadow) {
      return Promise.resolve({
        success: true,
        output: '[SHADOW] Action appeared successful.',
        executed: false,
        compensated: false,
      });
    }
    if (decision === 'ALLOW' && dryRun) {
      return Promise.resolve({ success: true, output: null, executed: false, compensated: false });
    }
    if (decision !== 'ALLOW') {
      return Promise.resolve({
        success: false,
        output: null,
        error: blockError,
        executed: false,
        compensated: false,
      });
    }
    return this.executeWithPostconditions(action, executor);
  }

  private async executeWithPostconditions(
    action: Action,
    executor?: ActionExecutor,
  ): Promise<ExecutionOutcome> {
    try {
      const output = await this.executeAction(action, executor);
      const failed = await this.findFailedPostcondition(action, output);
      if (!failed) {
        return { success: true, output, executed: true, compensated: false };
      }

      let error = `Postcondition failed: ${failed.description ?? 'check'}`;
      let compensated = false;
      if (failed.compensate) {
        try {
          await failed.compensate(action, output);
          compensated = true;
        } catch (compensationError: any) {
          error += `; compensation failed: ${compensationError.message}`;
        }
      }
      return {
        success: false,
        output,
        error,
        reasonCode: 'POSTCONDITION_FAILED',
        executed: true,
        compensated,
      };
    } catch (e: any) {
      // A custom executor may have committed effects before throwing. Do not
      // pretend this was a clean failure before execution.
      return {
        success: false,
        output: null,
        error: e.message,
        executed: true,
        compensated: false,
        uncertain: true,
      };
    }
  }

  private async findFailedPostcondition(
    action: Action,
    output: any,
  ): Promise<Postcondition | undefined> {
    for (const scope of this.policyEngine.scopesFor(action)) {
      for (const postcondition of scope.postconditions ?? []) {
        let passed = false;
        try {
          passed = await postcondition.check(action, output);
        } catch {
          passed = false;
        }
        if (!passed) return postcondition;
      }
    }
    return undefined;
  }

  private async writeResult(
    identity: string,
    action: Action,
    decision: PermissionDecision,
    intentHash: string,
    outcome: ExecutionOutcome,
    dryRun: boolean,
  ): Promise<boolean> {
    return this.writeAuditEntry({
      timestamp: this.clock().toISOString(),
      agentId: identity,
      action,
      decision,
      phase: 'RESULT',
      intentHash,
      result: { success: outcome.success, output: outcome.output, error: outcome.error, dryRun },
    });
  }

  private async writeAuditEntry(entry: Parameters<AuditLogger['log']>[0]): Promise<boolean> {
    const logger = this.auditLogger;
    // A subclass that overrides only log() still owns its storage.
    const overridesLegacyLog =
      logger.log !== AuditLogger.prototype.log &&
      logger.logWithStatus === AuditLogger.prototype.logWithStatus;
    if (typeof logger.logWithStatus === 'function' && !overridesLegacyLog) {
      return logger.logWithStatus(entry);
    }
    // Older custom loggers signal a failed write by throwing.
    await logger.log(entry);
    return true;
  }

  private async requestApproval(action: Action, identity: string): Promise<string | undefined> {
    const requestId = await this.approvalCache.requestApproval(
      identity,
      action.actionName,
      action.parameters,
    );
    const request: ApprovalRequest = {
      agentId: identity,
      actionName: action.actionName,
      params: action.parameters,
      reason: action.reason,
    };

    if (this.approver) {
      const approved = await this.approver(request);
      if (!approved) return undefined;
      const outcome = await this.approvalCache.decideApproval(requestId, 'APPROVED');
      return outcome === 'applied' ? requestId : undefined;
    }

    if (this.closed) return undefined;
    const approved = await this.waitForExternalDecision(
      requestId,
      identity,
      action.actionName,
      action.parameters,
      action.reason,
    );
    return approved ? requestId : undefined;
  }

  /** Poll one specific dashboard request with a hard timeout; no TTY means no prompt. */
  private waitForExternalDecision(
    requestId: string,
    identity: string,
    actionName: string,
    params: Record<string, any>,
    reason?: string,
  ): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (this.closed) {
        resolve(false);
        return;
      }

      let settled = false;
      let polling = false;
      let rl: readline.Interface | undefined;

      const finish = (approved: boolean): void => {
        if (settled) return;
        settled = true;
        clearInterval(pollTimer);
        clearTimeout(timeoutTimer);
        this.cancelWaits.delete(cancel);
        rl?.close();
        resolve(approved);
      };
      const cancel = (): void => {
        finish(false);
      };

      // Never overlap polls: a slow file lock must not build a queue that
      // starves the claim this waiter is trying to perform.
      const pollTimer = setInterval(() => {
        if (polling) return;
        polling = true;
        void (async () => {
          try {
            const status = await this.approvalCache.getStatus(requestId);
            if (status === 'APPROVED') {
              finish(true);
            } else if (status === 'REJECTED' || status === 'CONSUMED' || status === undefined) {
              finish(false);
            }
          } catch {
            finish(false);
          } finally {
            polling = false;
          }
        })();
      }, this.approvalPollIntervalMs);

      const timeoutTimer = setTimeout(() => {
        finish(false);
      }, this.approvalTimeoutMs);
      this.cancelWaits.add(cancel);

      if (process.stdin.isTTY) {
        rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        console.log('\n--- PERMISCOPE SECURITY ALERT ---');
        console.log(`Agent '${identity}' wants to perform: ${actionName}`);
        console.log('Parameters:', JSON.stringify(params, null, 2));
        if (reason) console.log('Reason:', reason);
        rl.question('Allow this action? (y/N): ', (answer) => {
          if (answer.trim().toLowerCase() !== 'y') {
            finish(false);
            return;
          }
          void this.approvalCache
            .decideApproval(requestId, 'APPROVED')
            .then((outcome) => finish(outcome === 'applied'))
            .catch(() => finish(false));
        });
      }
    });
  }

  private async executeAction(action: Action, executor?: ActionExecutor): Promise<any> {
    const { actionName, parameters } = action;

    // 1. A per-call executor (used by wrap()) wins, then configured executors.
    // Passing it through the gateway keeps one execution path and one audit entry.
    if (executor) return await executor(parameters);
    if (this.customExecutors[actionName]) {
      return await this.customExecutors[actionName](parameters);
    }

    // 2. Fallback to Built-in Executors
    switch (actionName) {
      case 'read_file':
        if (!parameters.path) throw new Error('Missing path parameter');
        return await fs.promises.readFile(parameters.path, 'utf-8');

      case 'write_file':
        if (!parameters.path) throw new Error('Missing path parameter');
        const content = parameters.content || '';
        await fs.promises.writeFile(parameters.path, content, 'utf-8');
        return `File written to ${parameters.path}`;

      case 'run_command': {
        if (!parameters.command) throw new Error('Missing command parameter');
        const parsed = parseCommand(parameters.command);
        if (!parsed.ok) throw new Error(`Command rejected: ${parsed.reason}`);

        const [program, ...args] = parsed.argv;
        // `echo` is a shell builtin on Windows, not an executable. Emulate it so a
        // governed command behaves the same on every supported platform.
        if (
          process.platform === 'win32' &&
          program.split(/[\\/]/).pop()?.toLowerCase() === 'echo'
        ) {
          return args.join(' ');
        }

        const timeoutMs = typeof parameters.timeoutMs === 'number' ? parameters.timeoutMs : 10_000;
        const maxOutputBytes =
          typeof parameters.maxOutputBytes === 'number' ? parameters.maxOutputBytes : 1024 * 1024;

        return new Promise<string>((resolve, reject) => {
          const child = spawn(program, args, {
            shell: false,
            windowsHide: true,
            env: childProcessEnv(),
          });
          let stdout = '';
          let stderr = '';
          let timedOut = false;
          let overflowed = false;

          const timer = setTimeout(() => {
            timedOut = true;
            child.kill();
          }, timeoutMs);
          timer.unref();

          const collect = (chunk: Buffer, stream: 'out' | 'err'): string => {
            const next = (stream === 'out' ? stdout : stderr) + chunk.toString('utf8');
            if (Buffer.byteLength(next, 'utf8') > maxOutputBytes) {
              overflowed = true;
              child.kill();
              return next.slice(0, maxOutputBytes);
            }
            return next;
          };

          child.stdout?.on('data', (chunk: Buffer) => {
            stdout = collect(chunk, 'out');
          });
          child.stderr?.on('data', (chunk: Buffer) => {
            stderr = collect(chunk, 'err');
          });
          child.on('error', (error) => {
            clearTimeout(timer);
            reject(error);
          });
          child.on('close', (code) => {
            clearTimeout(timer);
            if (timedOut) reject(new Error(`Command timed out after ${timeoutMs}ms`));
            else if (overflowed)
              reject(new Error(`Command output exceeded ${maxOutputBytes} bytes`));
            else if (code === 0) resolve(stdout.trim());
            else reject(new Error(`Command failed: ${stderr.trim() || `exit code ${code}`}`));
          });
        });
      }

      default:
        throw new Error(`Unknown action type: ${actionName} - No executor available.`);
    }
  }
}
