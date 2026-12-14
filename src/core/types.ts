export type ActionType =
  'read_file' | 'write_file' | 'run_command' | 'call_api' | 'send_email' | string;

export interface Action {
  actionName: ActionType;
  parameters: Record<string, any>;
  agentId: string;
  reason?: string;
  timestamp: Date;
  roles?: string[];
}

export type PermissionDecision = 'ALLOW' | 'BLOCK' | 'REQUIRE_APPROVAL' | 'SHADOW_BLOCK';

export interface Postcondition {
  description?: string;
  check: (action: Action, output: any) => boolean | Promise<boolean>;
  /** Best-effort rollback when the check fails. Detection is guaranteed; undo is not. */
  compensate?: (action: Action, output: any) => void | Promise<void>;
}

export interface PermissionScope {
  /** Stable identifier used by declarative policy files to target this scope. */
  id?: string;
  actionName: ActionType;
  decision: PermissionDecision;
  // Basic guardrails
  allowedPaths?: string[];
  /**
   * Executable allowlist for `run_command`. Each entry is a shell-like prefix
   * parsed without a shell, e.g. `"git status"` or `"npm test"`. The parsed
   * action argv must start with one entry. An explicitly empty list denies all
   * commands; `undefined` leaves the executable unrestricted.
   */
  allowedCommands?: string[];
  blockedCommandPatterns?: string[]; // regex strings
  // Dynamic Policy-as-Code
  /** Predicate for scope applicability: false skips this scope. */
  when?: (action: Action) => boolean | Promise<boolean>;
  /** Predicate that must hold: false denies, even if another scope allows. */
  guard?: (action: Action) => boolean | Promise<boolean>;
  /** Legacy applicability predicate (same skip semantics as `when`). */
  validator?: (action: Action) => boolean | Promise<boolean>;
  roles?: string[];
  // Checked after the executor runs
  postconditions?: Postcondition[];
}

export interface Policy {
  scopes: PermissionScope[];
  /**
   * Absolute paths a governed action must never write, whatever a scope allows.
   * Enforced before scope matching so no declarative file can remove it.
   */
  protectedPaths?: string[];
}

export interface DecisionExplanation {
  decision: PermissionDecision;
  reasonCode: string;
  matchedScope?: string;
  remediation?: string;
}

export type HookHost = 'claude-code' | 'cursor' | 'codex' | 'opencode';
export type HookEffect = 'allow' | 'deny' | 'ask' | 'none';

/** Metadata attached to a pre-execution decision record from a native hook. */
export interface HookDecisionMetadata {
  host: HookHost;
  tool?: string;
  sessionId?: string;
  verdict: 'allow' | 'deny' | 'ask';
  hostEffect: HookEffect;
  reasonCode?: string;
  reason: string;
}

export interface AuditLogEntry {
  timestamp: string;
  agentId: string;
  action: Action;
  decision: PermissionDecision;
  /** INTENT/RESULT are execution phases; DECISION records a hook verdict. */
  phase?: 'INTENT' | 'RESULT' | 'DECISION';
  /** Links a RESULT to the INTENT record it follows. */
  intentHash?: string;
  /** Present on DECISION records; see HookDecisionMetadata. */
  hook?: HookDecisionMetadata;
  result?: any;
  previousHash?: string;
  signature?: string;
  sequence?: number;
  keyId?: string;
}
