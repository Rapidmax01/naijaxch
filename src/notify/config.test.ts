import { afterEach, describe, expect, it, vi } from 'vitest';
import { appUrl, digestSendingBlockers } from './config';

const ALL_ON = {
  DIGEST_SEND_ENABLED: 'true',
  DATABASE_URL: 'postgresql://x',
  BREVO_API_KEY: 'key',
  EMAIL_FROM: 'news@naijaxch.test',
  UNSUBSCRIBE_SECRET: 's'.repeat(40),
  NEXT_PUBLIC_APP_URL: 'https://naijaxch.test/',
  NGX_DATA_API_BASE: '',
  NGX_DATA_API_KEY: '',
  NGX_LICENSE: '',
  NGX_EMAIL_REDISTRIBUTION: '',
};

function env(over: Record<string, string>) {
  for (const [k, v] of Object.entries({ ...ALL_ON, ...over })) vi.stubEnv(k, v);
}

afterEach(() => vi.unstubAllEnvs());

describe('digestSendingBlockers', () => {
  it('allows sending only when every switch is on (sample data)', () => {
    env({});
    expect(digestSendingBlockers()).toEqual([]);
    expect(appUrl()).toBe('https://naijaxch.test');
  });

  it('is off by default and names each missing switch', () => {
    env({ DIGEST_SEND_ENABLED: '', BREVO_API_KEY: '', UNSUBSCRIBE_SECRET: 'short', NEXT_PUBLIC_APP_URL: 'naijaxch.test' });
    const b = digestSendingBlockers().join(' | ');
    expect(b).toContain('DIGEST_SEND_ENABLED');
    expect(b).toContain('BREVO_API_KEY');
    expect(b).toContain('UNSUBSCRIBE_SECRET');
    expect(b).toContain('NEXT_PUBLIC_APP_URL');
  });

  it('with live licensed NGX data, also requires the email-redistribution grant (G3)', () => {
    env({ NGX_DATA_API_BASE: 'https://ngx.test', NGX_DATA_API_KEY: 'k', NGX_LICENSE: 'granted' });
    expect(digestSendingBlockers().join()).toContain('NGX_EMAIL_REDISTRIBUTION');
    env({ NGX_DATA_API_BASE: 'https://ngx.test', NGX_DATA_API_KEY: 'k', NGX_LICENSE: 'granted', NGX_EMAIL_REDISTRIBUTION: 'granted' });
    expect(digestSendingBlockers()).toEqual([]);
  });
});
