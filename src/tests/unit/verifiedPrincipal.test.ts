import { verifiedPrincipalProvider, signHs256Token } from '../../auth/verifiedPrincipal';
import { ExecutionGateway } from '../../gateway/ExecutionGateway';
import { PolicyEngine } from '../../engine/PolicyEngine';
import { ApprovalCache } from '../../gateway/ApprovalCache';
import { AuditLogger } from '../../logging/AuditLogger';
import { Action } from '../../core/types';
import { withRequestContext } from '../../core/requestContext';

const secret = 'test-signing-secret';
const providerOptions = { secret, issuer: 'issuer', audience: 'permiscope' };

function token(overrides: Record<string, any> = {}, signingKey = secret): string {
  return signHs256Token(
    {
      sub: 'alice',
      roles: ['admin'],
      iss: 'issuer',
      aud: 'permiscope',
      exp: Math.floor(Date.now() / 1000) + 600,
      ...overrides,
    },
    signingKey,
  );
}

function action(roles?: string[]): Action {
  return {
    actionName: 'safe',
    parameters: {},
    agentId: 'spoofed',
    timestamp: new Date(),
    roles,
  };
}

/** Credentials travel in request context, never on the Action. */
function verify(t: string, roles?: string[], options = providerOptions) {
  return withRequestContext({ token: t }, () => verifiedPrincipalProvider(options)(action(roles)));
}

describe('verified principals', () => {
  test('accepts a valid token and extracts id/roles', async () => {
    await expect(verify(token())).resolves.toEqual({ id: 'alice', roles: ['admin'] });
  });

  test('rejects invalid signature, expiry, issuer and audience', async () => {
    await expect(verify(token({}, 'different-test-signing-key'))).rejects.toThrow(
      'Invalid principal token signature',
    );
    await expect(verify(token({ exp: Math.floor(Date.now() / 1000) - 100 }))).rejects.toThrow(
      'Token expired',
    );
    await expect(verify(token({ iss: 'other' }))).rejects.toThrow('issuer mismatch');
    await expect(verify(token({ aud: 'other' }))).rejects.toThrow('audience mismatch');
  });

  test('rejects tokens without a finite numeric exp by default', async () => {
    await expect(verify(token({ exp: undefined }))).rejects.toThrow('Token missing expiry claim');
    for (const exp of ['never', '9999999999', null, true, []]) {
      await expect(verify(token({ exp }))).rejects.toThrow(
        'Token exp claim must be a finite number',
      );
    }
  });

  test('allowMissingExp accepts legacy tokens without exp but still rejects malformed claims', async () => {
    const legacyOptions = { ...providerOptions, allowMissingExp: true };
    await expect(verify(token({ exp: undefined }), undefined, legacyOptions)).resolves.toEqual({
      id: 'alice',
      roles: ['admin'],
    });
    await expect(verify(token({ exp: 'never' }), undefined, legacyOptions)).rejects.toThrow(
      'Token exp claim must be a finite number',
    );
  });

  test('rejects non-numeric nbf and iat claims and enforces numeric values', async () => {
    const invalid = ['soon', null, true, []];
    for (const nbf of invalid) {
      await expect(verify(token({ nbf }))).rejects.toThrow(
        'Token nbf claim must be a finite number',
      );
    }
    for (const iat of invalid) {
      await expect(verify(token({ iat }))).rejects.toThrow(
        'Token iat claim must be a finite number',
      );
    }
    const now = Math.floor(Date.now() / 1000);
    await expect(verify(token({ nbf: now + 120 }))).rejects.toThrow('Token not valid yet');
    await expect(verify(token({ nbf: now - 10, iat: now - 10 }))).resolves.toEqual({
      id: 'alice',
      roles: ['admin'],
    });
  });

  test('rejects non-object JWT headers and payloads without throwing raw type errors', async () => {
    const now = Math.floor(Date.now() / 1000) + 600;
    const nullHeader = signHs256Token({ sub: 'alice', exp: now }, secret, null as any);
    await expect(verify(nullHeader)).rejects.toThrow('Invalid principal token');
    const nullPayload = signHs256Token(null as any, secret);
    await expect(verify(nullPayload)).rejects.toThrow('Invalid principal token');
  });

  test('role-gated scopes require the verified role', async () => {
    const engine = new PolicyEngine({
      scopes: [{ actionName: 'safe', decision: 'ALLOW', roles: ['admin'] }],
    });
    await expect(engine.evaluate(action(['admin']))).resolves.toBe('ALLOW');
    await expect(engine.evaluate(action([]))).resolves.toBe('BLOCK');
  });

  test('gateway uses the verified principal instead of caller-supplied identity', async () => {
    const gateway = new ExecutionGateway(
      new PolicyEngine({ scopes: [{ actionName: 'safe', decision: 'ALLOW', roles: ['admin'] }] }),
      { safe: async () => 'ok' },
      {
        principalProvider: verifiedPrincipalProvider(providerOptions),
        auditLogger: { log: async () => undefined } as unknown as AuditLogger,
        approvalCache: {
          isApproved: async () => false,
          takeApproval: async () => false,
        } as unknown as ApprovalCache,
      },
    );
    const result = await withRequestContext({ token: token() }, () => gateway.run(action()));
    expect(result.success).toBe(true);
  });
});
