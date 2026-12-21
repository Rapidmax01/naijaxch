/**
 * Stateless, signed unsubscribe tokens (proposal 0011, D-F).
 *
 * token = base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload, secret))
 * The payload names the user and the stream ('digest' | 'alerts'); no email
 * address is ever put in a link (G4). Tokens don't expire — an unsubscribe link
 * in an old email must keep working. Rotating UNSUBSCRIBE_SECRET invalidates
 * every outstanding link (they'd then fall back to "sign in to manage").
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

export type UnsubscribeStream = 'digest' | 'alerts';

interface Payload {
  v: 1;
  u: string; // user id
  s: UnsubscribeStream;
}

function secret(): string | null {
  const s = process.env.UNSUBSCRIBE_SECRET;
  return s && s.length >= 32 ? s : null;
}

export function unsubscribeConfigured(): boolean {
  return secret() != null;
}

const b64url = (buf: Buffer) => buf.toString('base64url');

function sign(data: string, key: string): string {
  return b64url(createHmac('sha256', key).update(data).digest());
}

export function createUnsubscribeToken(userId: string, stream: UnsubscribeStream, key = secret()): string {
  if (!key) throw new Error('UNSUBSCRIBE_SECRET is not set (min 32 chars) — cannot create unsubscribe links.');
  const data = b64url(Buffer.from(JSON.stringify({ v: 1, u: userId, s: stream } satisfies Payload)));
  return `${data}.${sign(data, key)}`;
}

/** Verify a token; null when malformed, tampered with, or signed with another secret. */
export function verifyUnsubscribeToken(token: string, key = secret()): { userId: string; stream: UnsubscribeStream } | null {
  if (!key || typeof token !== 'string') return null;
  const [data, sig, extra] = token.split('.');
  if (!data || !sig || extra !== undefined) return null;
  const expected = Buffer.from(sign(data, key));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as Partial<Payload>;
    if (p.v !== 1 || typeof p.u !== 'string' || !p.u || (p.s !== 'digest' && p.s !== 'alerts')) return null;
    return { userId: p.u, stream: p.s };
  } catch {
    return null;
  }
}
