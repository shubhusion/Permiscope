import { PolicyEngine } from '../engine/PolicyEngine';
import {
  ExecutionGateway,
  ActionExecutor,
  PrincipalProvider,
  Approver,
} from '../gateway/ExecutionGateway';
import { ApprovalCache } from '../gateway/ApprovalCache';
import { AuditLogger } from '../logging/AuditLogger';
import { Policy, Action } from '../core/types';
import { defaultPolicy } from '../defaults/defaultPolicy';
import { Budget, BudgetStore, BudgetTracker } from '../gateway/BudgetTracker';
import { loadPolicyFile } from '../policy/loadPolicy';

export interface AdapterConfig {
  policy?: Policy;
  /** Declarative policy file; mutually exclusive with `policy`. */
  policyFile?: string;
  /** Directory used to resolve relative allowedPaths in the policy file. */
  policyBaseDir?: string;
  defaultAgentId?: string;
  shadowMode?: boolean;
  customExecutors?: Record<string, ActionExecutor>;
  principalProvider?: PrincipalProvider;
  approver?: Approver;
  approvalTimeoutMs?: number;
  approvalCache?: ApprovalCache;
  auditLogger?: AuditLogger;
  /** Per-principal call/spend limits enforced by the gateway. */
  budget?: Budget;
  /** Shared budget backend for multiple adapter instances. */
  budgetStore?: BudgetStore;
  /** Pre-built tracker when callers need custom budget state. */
  budgetTracker?: BudgetTracker;
}

/**
 * PermiscopeAdapter - The primary integration point for governing execution.
 *
 * Use this to wrap any agent, script, or autonomous system.
 * Permiscope does NOT create agents; it governs what they can do.
 *
 * @example
 * ```typescript
 * const permiscope = new PermiscopeAdapter({ policy: myPolicy });
 * const result = await permiscope.act('read_file', { path: 'config.json' });
 * ```
 */
export class PermiscopeAdapter {
  private engine: PolicyEngine;
  private gateway: ExecutionGateway;
  private defaultAgentId: string;

  constructor(config: AdapterConfig = {}) {
    if (config.policy && config.policyFile) {
      throw new Error('Provide policy or policyFile, not both');
    }
    const policy = config.policy
      ? config.policy
      : config.policyFile
        ? loadPolicyFile(config.policyFile, { baseDir: config.policyBaseDir }).policy
        : defaultPolicy;
    this.engine = new PolicyEngine(policy);
    this.gateway = new ExecutionGateway(this.engine, config.customExecutors, {
      defaultPrincipalId: config.defaultAgentId || 'external-system',
      principalProvider: config.principalProvider,
      approver: config.approver,
      approvalTimeoutMs: config.approvalTimeoutMs,
      approvalCache: config.approvalCache,
      auditLogger: config.auditLogger,
      budget: config.budget,
      budgetStore: config.budgetStore,
      budgetTracker: config.budgetTracker,
      // Shadow mode is a host configuration, never a caller-controlled field.
      shadowMode: config.shadowMode ?? false,
    });
    this.defaultAgentId = config.defaultAgentId || 'external-system';
  }

  /**
   * Execute an action through the trust layer.
   * @param actionName The type of action (e.g., 'run_command', 'write_file')
   * @param params Dictionary of parameters
   * @returns Promise resolving to the output or throwing an error if blocked/failed.
   *
   * Identity is configured on the adapter via `defaultAgentId` or a
   * `principalProvider`; callers cannot supply it per action.
   */
  async act(actionName: string, params: Record<string, any>): Promise<any> {
    const action: Action = {
      actionName: actionName as any,
      parameters: params,
      agentId: this.defaultAgentId,
      timestamp: new Date(),
    };

    const result = await this.gateway.run(action);

    if (!result.success) {
      throw new Error(
        `Permiscope Blocked Action: ${result.decision} (${result.reasonCode ?? 'Policy Violation'}) - ${result.error || result.remediation || 'Policy Violation'}`,
      );
    }

    return result.output;
  }

  /**
   * Wrap an executor function with Permiscope governance.
   * Use this to integrate with any framework or custom agent loop.
   *
   * @param actionName The action type to govern
   * @param executor The function to wrap
   * @returns A governed version of the executor
   *
   * @example
   * ```typescript
   * const safeReadFile = permiscope.wrap('read_file', async (params) => {
   *   return fs.readFileSync(params.path, 'utf-8');
   * });
   * await safeReadFile({ path: 'config.json' });
   * ```
   */
  wrap<T>(
    actionName: string,
    executor: (params: Record<string, any>) => Promise<T>,
  ): (params: Record<string, any>) => Promise<T> {
    return async (params: Record<string, any>): Promise<T> => {
      const action: Action = {
        actionName: actionName as any,
        parameters: params,
        agentId: this.defaultAgentId,
        timestamp: new Date(),
      };

      // Every governed call goes through the gateway exactly once: policy,
      // approval, execution and audit stay on a single path.
      const result = await this.gateway.run(action, false, executor);
      if (!result.success) {
        throw new Error(
          `Permiscope Blocked Action: ${result.decision} (${result.reasonCode ?? 'Policy Violation'}) - ${result.error || result.remediation || 'Policy Violation'}`,
        );
      }
      return result.output as T;
    };
  }

  /**
   * Get the underlying gateway for advanced usage
   */
  getGateway(): ExecutionGateway {
    return this.gateway;
  }

  /**
   * Get the policy engine for advanced usage
   */
  getPolicyEngine(): PolicyEngine {
    return this.engine;
  }
}

/**
 * Quick utility to create a governed executor function.
 * Framework-agnostic helper for wrapping any function with Permiscope.
 *
 * @param actionName The action type
 * @param executor The function to govern
 * @param config Optional adapter configuration
 * @returns A governed version of the executor
 *
 * @example
 * ```typescript
 * const safeDelete = withPermiscope('delete_file', async (params) => {
 *   fs.unlinkSync(params.path);
 * }, { policy: strictPolicy });
 *
 * await safeDelete({ path: '/tmp/file.txt' });
 * ```
 */
export function withPermiscope<T>(
  actionName: string,
  executor: (params: Record<string, any>) => Promise<T>,
  config?: AdapterConfig,
): (params: Record<string, any>) => Promise<T> {
  const adapter = new PermiscopeAdapter(config);
  return adapter.wrap(actionName, executor);
}
