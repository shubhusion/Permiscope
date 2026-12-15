import { createHmac, timingSafeEqual, verify as verifySignature } from 'crypto';
import { PrincipalProvider } from '../gateway/ExecutionGateway';
import { requestToken } from '../core/requestContext';

export interface JwtVerifierOptions {
  secret?: string | Buffer;
  publicKey?: string | Buffer;
  issuer?: string;
  audience?: string;
  idClaim?: string;
  roleClaim?: string;
  clockToleranceSeconds?: number;
  /**
   * Accept tokens that omit `exp`. Defaults to false: expiry is required.
   * Non-numeric or non-finite `exp`, `nbf` and `iat` claims are always rejected.
   */
  allowMissingExp?: boolean;
}

interface DecodedToken {
  header: Record<string, any>;
  payload: Record<string, any>;
  data: string;
  signature: Buffer;
}

function decodePart(part: string): Record<string, any> {
  const decoded: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf-8'));
  if (decoded === null || typeof decoded !== 'object' || Array.isArray(decoded)) {
    throw new Error('Invalid principal token');
  }
  return decoded as Record<string, any>;
}

function decodeToken(token: string): DecodedToken {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid principal token');
  const [headerPart, payloadPart, signaturePart] = parts;

  let header: Record<string, any>;
  let payload: Record<string, any>;
  try {
    header = decodePart(headerPart);
    payload = decodePart(payloadPart);
  } catch {
    throw new Error('Invalid principal token');
  }

  return {
    header,
    payload,
    data: `${headerPart}.${payloadPart}`,
    signature: Buffer.from(signaturePart, 'base64url'),
  };
}

function verifyTokenSignature(token: DecodedToken, options: JwtVerifierOptions): void {
  const { header, data, signature } = token;
  let valid = false;

  if (options.secret && header.alg === 'HS256') {
    const expected = createHmac('sha256', options.secret).update(data).digest();
    valid = expected.length === signature.length && timingSafeEqual(expected, signature);
  } else if (options.publicKey && header.alg === 'RS256') {
    valid = verifySignature('RSA-SHA256', Buffer.from(data), options.publicKey, signature);
  }

  if (!valid) throw new Error('Invalid principal token signature');
}

function numericClaim(
  payload: Record<string, any>,
  claim: 'exp' | 'nbf' | 'iat',
): number | undefined {
  const value = payload[claim];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Token ${claim} claim must be a finite number`);
  }
  return value;
}

function assertTokenClaims(
  payload: Record<string, any>,
  options: JwtVerifierOptions,
  now: number,
): void {
  const tolerance = options.clockToleranceSeconds ?? 30;
  const exp = numericClaim(payload, 'exp');
  if (exp === undefined) {
    if (options.allowMissingExp !== true) throw new Error('Token missing expiry claim');
  } else if (now > exp + tolerance) {
    throw new Error('Token expired');
  }
  const nbf = numericClaim(payload, 'nbf');
  if (nbf !== undefined && now < nbf - tolerance) {
    throw new Error('Token not valid yet');
  }
  numericClaim(payload, 'iat');
  if (options.issuer && payload.iss !== options.issuer) {
    throw new Error('Token issuer mismatch');
  }
  if (options.audience) {
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(options.audience)) throw new Error('Token audience mismatch');
  }
}

function principalFromClaims(payload: Record<string, any>, options: JwtVerifierOptions) {
  const idClaim = options.idClaim ?? 'sub';
  const roleClaim = options.roleClaim ?? 'roles';
  const id = payload[idClaim];
  if (typeof id !== 'string' || id.length === 0) throw new Error('Token missing principal id');

  const roles = Array.isArray(payload[roleClaim])
    ? payload[roleClaim].filter((role: unknown) => typeof role === 'string')
    : [];
  return { id, roles };
}

/** Creates a principal provider that verifies JWT bearer tokens locally. */
export function verifiedPrincipalProvider(options: JwtVerifierOptions): PrincipalProvider {
  if (!options.secret && !options.publicKey) {
    throw new Error('JwtVerifier requires a secret or public key');
  }

  return async () => {
    const token = requestToken();
    if (!token) throw new Error('Missing principal token');

    const decoded = decodeToken(token);
    verifyTokenSignature(decoded, options);
    assertTokenClaims(decoded.payload, options, Math.floor(Date.now() / 1000));
    return principalFromClaims(decoded.payload, options);
  };
}

/** Test/helper: sign a HS256 JWT locally without third-party dependencies. */
export function signHs256Token(
  claims: Record<string, any>,
  secret: string | Buffer,
  header: Record<string, any> = { alg: 'HS256', typ: 'JWT' },
): string {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}
