export type ApprovalMode = 'deny' | 'ask' | 'passthrough';

const APPROVAL_MODES = new Set<string>(['deny', 'ask', 'passthrough']);

export interface ResolvedApprovalMode {
  mode: ApprovalMode;
  warning?: string;
}

/**
 * Resolve the OpenCode approval mode. Plugin options win over the environment;
 * unknown values fail closed to `deny` and carry a warning for the host to log.
 */
export function resolveApprovalMode(
  option: unknown,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedApprovalMode {
  const raw = option !== undefined ? option : env.PERMISCOPE_APPROVAL_MODE;
  if (raw === undefined) return { mode: 'deny' };
  if (typeof raw === 'string' && APPROVAL_MODES.has(raw)) {
    return { mode: raw as ApprovalMode };
  }
  return {
    mode: 'deny',
    warning: `Unknown approval mode ${String(raw)}; failing closed with deny`,
  };
}
