import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * A small signed token for the demo sign-in: who the session is and which persona it chose,
 * with an expiry. HMAC-SHA256 with a secret only the BFF knows, so an app cannot make itself an
 * expert by editing it. In production the identity provider issues the token instead (OIDC), and
 * the BFF checks its signature the same way.
 */
export interface Claims {
  /** The session id. */
  sid: string;
  persona: string;
  /** Expiry, in seconds since 1970. */
  exp: number;
}

const encode = (value: string | Buffer) => Buffer.from(value).toString('base64url');
const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url');

export function issueToken(claims: Claims, secret: string): string {
  const body = encode(JSON.stringify(claims));
  return `${body}.${sign(body, secret)}`;
}

/** The claims, or undefined when the token is malformed, signed with another secret, or expired. */
export function readToken(token: string | undefined, secret: string, now = Date.now()): Claims | undefined {
  if (!token || token.length > 1000) return undefined;
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) return undefined;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<Claims>;
    if (typeof claims.sid !== 'string' || typeof claims.persona !== 'string' || typeof claims.exp !== 'number') return undefined;
    return claims.exp * 1000 > now ? (claims as Claims) : undefined;
  } catch {
    return undefined;
  }
}
