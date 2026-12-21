import { describe, expect, it } from 'vitest';
import { createUnsubscribeToken, verifyUnsubscribeToken } from './unsubscribe';

const KEY = 'k'.repeat(40);

describe('unsubscribe tokens', () => {
  it('round-trips user + stream', () => {
    const t = createUnsubscribeToken('user_123', 'digest', KEY);
    expect(verifyUnsubscribeToken(t, KEY)).toEqual({ userId: 'user_123', stream: 'digest' });
    expect(verifyUnsubscribeToken(createUnsubscribeToken('u', 'alerts', KEY), KEY)).toEqual({ userId: 'u', stream: 'alerts' });
  });

  it('never contains an email address and is URL-safe', () => {
    const t = createUnsubscribeToken('user_123', 'digest', KEY);
    expect(t).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(t).not.toContain('@');
  });

  it('rejects tampering, other secrets and junk', () => {
    const t = createUnsubscribeToken('user_123', 'digest', KEY);
    const [data, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 1, u: 'someone_else', s: 'digest' })).toString('base64url');
    expect(verifyUnsubscribeToken(`${forged}.${sig}`, KEY)).toBeNull();
    expect(verifyUnsubscribeToken(`${data}.${sig}x`, KEY)).toBeNull();
    expect(verifyUnsubscribeToken(t, 'z'.repeat(40))).toBeNull();
    for (const junk of ['', 'abc', 'a.b.c', '.', `${data}.`]) expect(verifyUnsubscribeToken(junk, KEY)).toBeNull();
    expect(verifyUnsubscribeToken(t, null)).toBeNull();
  });

  it('refuses to create links without a secret', () => {
    expect(() => createUnsubscribeToken('u', 'digest', null)).toThrow(/UNSUBSCRIBE_SECRET/);
  });
});
