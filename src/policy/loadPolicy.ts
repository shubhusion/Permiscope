import * as fs from 'fs';
import * as path from 'path';
import { z } from 'zod';
import { PermissionScope, Policy } from '../core/types';
import { defaultPolicy } from '../defaults/defaultPolicy';
import { PolicyEngine } from '../engine/PolicyEngine';

const MAX_POLICY_BYTES = 1024 * 1024;
const PREDICATE_KEYS = ['when', 'guard', 'validator', 'postconditions'] as const;

const DecisionSchema = z.enum(['ALLOW', 'BLOCK', 'REQUIRE_APPROVAL', 'SHADOW_BLOCK']);

const ScopeSchema = z
  .object({
    id: z.string().min(1).optional(),
    mode: z.enum(['extend', 'replace']).optional(),
    actionName: z.string().min(1).optional(),
    decision: DecisionSchema.optional(),
    allowedPaths: z.array(z.string().min(1)).optional(),
    allowedCommands: z.array(z.string()).optional(),
    allowUnrestrictedCommands: z.boolean().optional(),
    blockedCommandPatterns: z.array(z.string().min(1)).optional(),
    roles: z.array(z.string().min(1)).optional(),
  })
  .strict();

const FileSchema = z
  .object({
    $schema: z.string().optional(),
    version: z.literal(1),
    scopes: z.array(ScopeSchema).min(1),
  })
  .strict();

export type PolicyFileScope = z.infer<typeof ScopeSchema>;
export type PolicyFileDocument = z.infer<typeof FileSchema>;

export class PolicyFileError extends Error {
  constructor(
    public readonly filePath: string,
    public readonly issues: string[],
  ) {
    super(`Invalid policy file ${filePath}: ${issues.join('; ')}`);
    this.name = 'PolicyFileError';
  }
}

export interface LoadedPolicy {
  policy: Policy;
  source: string;
  warnings: string[];
}

export interface LoadPolicyOptions {
  /** Directory used to resolve relative allowedPaths. Defaults to cwd. */
  baseDir?: string;
  basePolicy?: Policy;
}

export interface ResolvePolicyOptions extends LoadPolicyOptions {
  policy?: Policy;
  policyFile?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

function appendArray<T>(base: T[] | undefined, incoming: T[] | undefined): T[] | undefined {
  if (incoming === undefined) return base;
  if (base === undefined) return [...incoming];
  return [...new Set([...base, ...incoming])];
}

function hasPredicate(scope: PermissionScope): boolean {
  return PREDICATE_KEYS.some((key) => scope[key] !== undefined);
}

function cloneScope(scope: PermissionScope, baseDir: string): PermissionScope {
  return {
    ...scope,
    allowedPaths:
      scope.allowedPaths === undefined
        ? undefined
        : scope.allowedPaths.map((entry) => path.resolve(baseDir, entry)),
    allowedCommands: scope.allowedCommands ? [...scope.allowedCommands] : undefined,
    blockedCommandPatterns: scope.blockedCommandPatterns
      ? [...scope.blockedCommandPatterns]
      : undefined,
    roles: scope.roles ? [...scope.roles] : undefined,
  };
}

function guardrailKeys(scope: PermissionScope): string[] {
  return ['allowedPaths', 'allowedCommands', 'blockedCommandPatterns', 'roles'].filter(
    (key) => scope[key as keyof PermissionScope] !== undefined,
  );
}

/**
 * Mirrors PolicyEngine matching enough to know whether a scope can govern
 * `run_command`: either the exact action name or a suffix wildcard prefix such
 * as `run_*` or `*`.
 */
function matchesRunCommand(actionName: string): boolean {
  return (
    actionName === 'run_command' ||
    (actionName.endsWith('*') && 'run_command'.startsWith(actionName.slice(0, -1)))
  );
}

interface DeclarativeScopeOrigin {
  scopeNumber: number;
  allowUnrestricted: boolean;
}

/**
 * An ALLOW scope for run_command without allowedCommands means "any executable".
 * A post-merge invariant requires an explicit declarative opt-in for every
 * declarative scope that matches run_command (exact or wildcard). Code-defined
 * base scopes that were never created or replaced by the policy file are exempt.
 */
function requireCommandAllowlistOptIn(
  scopes: PermissionScope[],
  origins: Map<number, DeclarativeScopeOrigin>,
): void {
  for (const [index, scope] of scopes.entries()) {
    const origin = origins.get(index);
    if (!origin) continue;
    if (
      scope.decision === 'ALLOW' &&
      scope.allowedCommands === undefined &&
      matchesRunCommand(scope.actionName) &&
      !origin.allowUnrestricted
    ) {
      throw new Error(
        `Scope ${origin.scopeNumber}: unrestricted run_command ALLOW scope requires "allowUnrestrictedCommands": true`,
      );
    }
  }
}

/**
 * Merge declarative scopes into a base policy. Scopes with an `id` target an
 * existing scope: `extend` appends guardrails while preserving its decision and
 * code predicates; `replace` substitutes a fully declarative scope.
 */
export function mergePolicy(
  base: Policy,
  fileScopes: PolicyFileScope[],
  baseDir: string = process.cwd(),
): { policy: Policy; warnings: string[] } {
  const warnings: string[] = [];
  const scopes: PermissionScope[] = base.scopes.map((scope) => cloneScope(scope, baseDir));
  const origins = new Map<number, DeclarativeScopeOrigin>();
  const indexById = new Map<string, number>();
  scopes.forEach((scope, index) => {
    if (!scope.id) return;
    if (indexById.has(scope.id)) {
      throw new Error(`Duplicate scope id in base policy: ${scope.id}`);
    }
    indexById.set(scope.id, index);
  });

  const seenIds = new Set<string>();
  for (const [index, incoming] of fileScopes.entries()) {
    const raw = incoming as Record<string, unknown>;
    const unsupported = PREDICATE_KEYS.filter((key) => raw[key] !== undefined);
    if (unsupported.length) {
      throw new Error(
        `Scope ${index + 1}: ${unsupported.join(', ')} cannot be expressed in a JSON policy; use definePolicy() in code`,
      );
    }
    if (incoming.mode && !incoming.id) {
      throw new Error(`Scope ${index + 1}: mode requires an id`);
    }
    if (seenIds.has(incoming.id ?? '')) {
      throw new Error(`Scope ${index + 1}: duplicate id ${incoming.id}`);
    }
    if (incoming.id) seenIds.add(incoming.id);

    if (!incoming.id) {
      if (!incoming.actionName || !incoming.decision) {
        throw new Error(`Scope ${index + 1}: new scopes require actionName and decision`);
      }
      const scope = cloneScope(
        {
          actionName: incoming.actionName,
          decision: incoming.decision,
          allowedPaths: incoming.allowedPaths,
          allowedCommands: incoming.allowedCommands,
          blockedCommandPatterns: incoming.blockedCommandPatterns,
          roles: incoming.roles,
        },
        baseDir,
      );
      const matches = scopes.filter((existing) => existing.actionName === scope.actionName);
      if (matches.length && scope.decision === 'ALLOW') {
        warnings.push(
          `Scope ${index + 1}: a new ALLOW scope cannot loosen or override an existing scope's guardrails; use mode: "replace" with the target id`,
        );
      }
      origins.set(scopes.length, {
        scopeNumber: index + 1,
        allowUnrestricted: incoming.allowUnrestrictedCommands === true,
      });
      scopes.push(scope);
      continue;
    }

    const targetIndex = indexById.get(incoming.id);
    if (targetIndex === undefined) {
      throw new Error(
        `Scope ${index + 1}: unknown id ${incoming.id}. Known ids: ${[...indexById.keys()].join(', ')}`,
      );
    }
    const baseScope = scopes[targetIndex];
    const mode = incoming.mode ?? 'replace';

    if (mode === 'extend') {
      if (incoming.decision) {
        throw new Error(`Scope ${index + 1}: extend cannot change decision; use mode: "replace"`);
      }
      if (incoming.actionName && incoming.actionName !== baseScope.actionName) {
        throw new Error(
          `Scope ${index + 1}: extend cannot change actionName (${baseScope.actionName})`,
        );
      }
      const extended: PermissionScope = {
        ...baseScope,
        allowedPaths: appendArray(
          baseScope.allowedPaths,
          incoming.allowedPaths?.map((entry) => path.resolve(baseDir, entry)),
        ),
        allowedCommands: appendArray(baseScope.allowedCommands, incoming.allowedCommands),
        blockedCommandPatterns: appendArray(
          baseScope.blockedCommandPatterns,
          incoming.blockedCommandPatterns,
        ),
        roles: appendArray(baseScope.roles, incoming.roles),
      };
      scopes[targetIndex] = extended;
      continue;
    }

    if (hasPredicate(baseScope)) {
      throw new Error(
        `Scope ${index + 1}: ${incoming.id} uses code predicates and cannot be replaced from JSON; use mode: "extend" or definePolicy() in code`,
      );
    }
    if (incoming.actionName && incoming.actionName !== baseScope.actionName) {
      throw new Error(
        `Scope ${index + 1}: replace cannot change actionName (${baseScope.actionName})`,
      );
    }
    if (!incoming.decision) {
      throw new Error(`Scope ${index + 1}: replace requires a decision`);
    }
    const dropped = guardrailKeys(baseScope).filter(
      (key) => incoming[key as keyof PolicyFileScope] === undefined,
    );
    if (dropped.length) {
      warnings.push(`Scope ${index + 1}: replacing ${incoming.id} drops ${dropped.join(', ')}`);
    }
    origins.set(targetIndex, {
      scopeNumber: index + 1,
      allowUnrestricted: incoming.allowUnrestrictedCommands === true,
    });
    scopes[targetIndex] = cloneScope(
      {
        id: baseScope.id,
        actionName: baseScope.actionName,
        decision: incoming.decision,
        allowedPaths: incoming.allowedPaths,
        allowedCommands: incoming.allowedCommands,
        blockedCommandPatterns: incoming.blockedCommandPatterns,
        roles: incoming.roles,
      },
      baseDir,
    );
  }

  requireCommandAllowlistOptIn(scopes, origins);

  return { policy: { ...base, scopes }, warnings };
}

/** Load and validate a declarative policy file, merged with the built-in default. */
export function loadPolicyFile(filePath: string, options: LoadPolicyOptions = {}): LoadedPolicy {
  const resolvedPath = path.resolve(filePath);
  try {
    let raw: string;
    try {
      const stat = fs.statSync(resolvedPath);
      if (!stat.isFile()) throw new Error('not a file');
      if (stat.size > MAX_POLICY_BYTES) {
        throw new Error(`policy file exceeds ${MAX_POLICY_BYTES} bytes`);
      }
      raw = fs.readFileSync(resolvedPath, 'utf-8');
    } catch (error) {
      throw new PolicyFileError(resolvedPath, [
        error instanceof Error ? error.message : String(error),
      ]);
    }

    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (error) {
      throw new PolicyFileError(resolvedPath, [
        `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      ]);
    }

    // Check predicates before the strict schema so the error explains the real
    // limitation instead of reporting an unknown key.
    if (json && typeof json === 'object' && Array.isArray((json as { scopes?: unknown }).scopes)) {
      for (const [index, scope] of (json as { scopes: unknown[] }).scopes.entries()) {
        if (!scope || typeof scope !== 'object') continue;
        const unsupported = PREDICATE_KEYS.filter(
          (key) => (scope as Record<string, unknown>)[key] !== undefined,
        );
        if (unsupported.length) {
          throw new PolicyFileError(resolvedPath, [
            `scopes.${index}: ${unsupported.join(', ')} cannot be expressed in a JSON policy; use definePolicy() in code`,
          ]);
        }
      }
    }

    const parsed = FileSchema.safeParse(json);
    if (!parsed.success) {
      throw new PolicyFileError(
        resolvedPath,
        parsed.error.issues.map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`),
      );
    }

    const baseDir = options.baseDir ?? process.cwd();
    const { policy, warnings } = mergePolicy(
      options.basePolicy ?? defaultPolicy,
      parsed.data.scopes,
      baseDir,
    );
    try {
      new PolicyEngine(policy);
    } catch (error) {
      throw new PolicyFileError(resolvedPath, [
        error instanceof Error ? error.message : String(error),
      ]);
    }
    return { policy, source: resolvedPath, warnings };
  } catch (error) {
    if (error instanceof PolicyFileError) throw error;
    throw new PolicyFileError(resolvedPath, [
      error instanceof Error ? error.message : String(error),
    ]);
  }
}

/**
 * Resolve the effective policy for a host. Precedence: explicit policy,
 * explicit file, PERMISCOPE_POLICY_FILE, project file, built-in default.
 */
export function resolvePolicy(options: ResolvePolicyOptions = {}): LoadedPolicy {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const namedFile = options.policyFile ?? env.PERMISCOPE_POLICY_FILE;

  if (options.policy && namedFile) {
    throw new PolicyFileError('<provided>', ['provide policy or policyFile, not both']);
  }
  if (options.policy) {
    return { policy: options.policy, source: '<provided>', warnings: [] };
  }

  if (namedFile) {
    return loadPolicyFile(namedFile, {
      baseDir: options.baseDir ?? cwd,
      basePolicy: options.basePolicy,
    });
  }

  const projectFile = path.join(cwd, '.permiscope', 'policy.json');
  if (fs.existsSync(projectFile)) {
    return loadPolicyFile(projectFile, {
      baseDir: options.baseDir ?? cwd,
      basePolicy: options.basePolicy,
    });
  }
  return { policy: options.basePolicy ?? defaultPolicy, source: '<default>', warnings: [] };
}
