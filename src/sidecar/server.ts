import express, { NextFunction, Request, Response } from 'express';
import { Server } from 'http';
import { createHash, timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { PolicyEngine } from '../engine/PolicyEngine';
import { ExecutionGateway, GatewayOptions, ActionExecutor } from '../gateway/ExecutionGateway';
import { Action, Policy } from '../core/types';
import { withRequestContext } from '../core/requestContext';
import {
  IdempotencyCache,
  IdempotencyCapacityError,
  IdempotencyConflictError,
} from '../gateway/IdempotencyCache';
import { BudgetStore } from '../gateway/BudgetTracker';
import { ApprovalCache } from '../gateway/ApprovalCache';
import { registerProbes } from '../hosting/probes';
import { AuditLogger } from '../logging/AuditLogger';
import { loadPolicyFile } from '../policy/loadPolicy';
import { defaultPolicy } from '../defaults/defaultPolicy';

const ActionInputSchema = z.object({
  actionName: z.string().min(1),
  parameters: z.record(z.string(), z.unknown()).default({}),
  reason: z.string().optional(),
});

type ActionInput = z.infer<typeof ActionInputSchema>;

export interface SidecarOptions {
  policy?: Policy;
  /** Declarative policy file; mutually exclusive with `policy`. */
  policyFile?: string;
  policyBaseDir?: string;
  token: string;
  host?: string;
  port?: number;
  maxBodyBytes?: number;
  principalId?: string;
  customExecutors?: Record<string, ActionExecutor>;
  gatewayOptions?: Partial<GatewayOptions>;
  /** Optional budget backend shared by multiple sidecar processes. */
  budgetStore?: BudgetStore;
  allowRemote?: boolean;
  /** Optional shared replay cache; defaults to a bounded in-process cache. */
  idempotencyCache?: IdempotencyCache;
  maxIdempotencyEntries?: number;
  idempotencyTtlMs?: number;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function authorized(provided: string | undefined, token: string): boolean {
  if (!provided) return false;
  const actual = Buffer.from(provided);
  const expected = Buffer.from(`Bearer ${token}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function bearerToken(header: string | undefined): string | undefined {
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
}

/** Canonical JSON so parameter key order cannot change the fingerprint. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

function requestFingerprint(input: ActionInput): string {
  return createHash('sha256')
    .update(
      stableStringify({
        actionName: input.actionName,
        parameters: input.parameters,
        reason: input.reason,
      }),
    )
    .digest('hex');
}

function toAction(input: ActionInput, principalId: string): Action {
  return {
    actionName: input.actionName,
    parameters: input.parameters as Record<string, any>,
    agentId: principalId,
    reason: input.reason,
    timestamp: new Date(),
  };
}

export function createSidecar(options: SidecarOptions): {
  app: express.Express;
  gateway: ExecutionGateway;
} {
  if (!options.token) throw new Error('Sidecar requires a bearer token');
  if (options.policy && options.policyFile) {
    throw new Error('Provide policy or policyFile, not both');
  }
  const policy = options.policy
    ? options.policy
    : options.policyFile
      ? loadPolicyFile(options.policyFile, { baseDir: options.policyBaseDir }).policy
      : defaultPolicy;

  const host = options.host ?? '127.0.0.1';
  if (!options.allowRemote && !LOOPBACK_HOSTS.has(host)) {
    throw new Error(`Refusing to bind non-loopback host '${host}' without allowRemote: true`);
  }

  const app = express();
  app.disable('x-powered-by');

  // Hosts fail closed: a missing signing key or unwritable audit log must not
  // turn into an allow (ADR-0020). Callers can still supply their own logger.
  const gatewayOptions = {
    ...options.gatewayOptions,
    auditLogger:
      options.gatewayOptions?.auditLogger ??
      new AuditLogger('./logs', true, {
        requireSignature: process.env.PERMISCOPE_ALLOW_UNSIGNED_AUDIT !== 'true',
      }),
    approvalCache: options.gatewayOptions?.approvalCache ?? new ApprovalCache(),
    ...(options.budgetStore ? { budgetStore: options.budgetStore } : {}),
    defaultPrincipalId:
      options.principalId ?? options.gatewayOptions?.defaultPrincipalId ?? 'sidecar',
    // A service has no TTY: never wait for an interactive human.
    approver: options.gatewayOptions?.approver ?? (async () => false),
    approvalTimeoutMs: options.gatewayOptions?.approvalTimeoutMs ?? 1000,
  } satisfies GatewayOptions;
  const gateway = new ExecutionGateway(
    new PolicyEngine(policy),
    options.customExecutors ?? {},
    gatewayOptions,
  );

  registerProbes(app, async () => {
    await gatewayOptions.auditLogger.checkReadiness();
    await gatewayOptions.approvalCache.checkReadiness();
  });

  app.use(express.json({ limit: options.maxBodyBytes ?? 64 * 1024 }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!authorized(req.headers.authorization, options.token)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
  });

  app.post('/v1/decide', async (req, res) => {
    const parsed = ActionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid request', details: parsed.error.issues });
    }
    const token = bearerToken(req.headers.authorization);
    const decision = await withRequestContext({ token }, () =>
      gateway.decide(toAction(parsed.data, gatewayIdentity(options))),
    );
    res.json({ decision });
  });

  const idempotencyCache =
    options.idempotencyCache ??
    new IdempotencyCache(options.maxIdempotencyEntries, options.idempotencyTtlMs);

  app.post('/v1/execute', async (req, res) => {
    const parsed = ActionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid request', details: parsed.error.issues });
    }
    const token = bearerToken(req.headers.authorization);
    const principal = token
      ? createHash('sha256').update(token).digest('hex')
      : gatewayIdentity(options);
    const execute = () =>
      withRequestContext({ token }, () =>
        gateway.run(toAction(parsed.data, gatewayIdentity(options))),
      );
    const key = req.header('Idempotency-Key');
    try {
      const result = key
        ? await idempotencyCache.getOrCompute(
            principal,
            key,
            requestFingerprint(parsed.data),
            execute,
          )
        : await execute();
      res.json(result);
    } catch (error: any) {
      if (error instanceof IdempotencyConflictError) {
        return res.status(409).json({
          error: 'Idempotency key was reused for a different request',
          code: 'IDEMPOTENCY_KEY_REUSE',
        });
      }
      if (error instanceof IdempotencyCapacityError) {
        return res.status(503).json({
          error: 'Idempotency pending capacity exceeded',
          code: 'IDEMPOTENCY_CAPACITY',
        });
      }
      // INTENT failures happen before the executor runs; never disclose internals.
      const message = String(error?.message ?? '');
      if (error?.code === 'AUDIT_WRITE_FAILED' || message.includes('Audit log write failed')) {
        return res.status(500).json({
          error: 'Audit log write failed',
          code: 'AUDIT_WRITE_FAILED',
          outcome: 'failed_before_execution',
        });
      }
      return res.status(500).json({ error: 'Internal error', code: 'INTERNAL_ERROR' });
    }
  });

  app.use((error: Error & { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body too large', code: 'BODY_TOO_LARGE' });
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON', code: 'INVALID_JSON' });
    }
    res.status(500).json({ error: 'Internal error', code: 'INTERNAL_ERROR' });
  });

  return { app, gateway };
}

function gatewayIdentity(options: SidecarOptions): string {
  return options.principalId ?? options.gatewayOptions?.defaultPrincipalId ?? 'sidecar';
}

export function startSidecar(options: SidecarOptions): Promise<Server> {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 8787;
  const { app } = createSidecar(options);
  return new Promise((resolve, reject) => {
    // Express 5 attaches the listen callback to 'error' as well, invoking it
    // with the error as its first argument. Check that before resolving.
    const server = app.listen(port, host, (error?: Error) => {
      if (error) reject(error);
      else resolve(server);
    });
    // Safety net for non-Express servers that emit 'error' without calling back.
    server.on('error', reject);
  });
}
