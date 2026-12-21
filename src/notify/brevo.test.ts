import { describe, expect, it, vi } from 'vitest';
import { BrevoSender } from './brevo';

const email = {
  to: 'person@example.test',
  subject: 'Subject',
  html: '<p>hi</p>',
  text: 'hi',
  unsubscribeUrl: 'https://naijaxch.test/unsubscribe?t=abc',
  tag: 'daily-digest' as const,
};

describe('BrevoSender', () => {
  it('sends html + text with one-click unsubscribe headers and returns the message id', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ messageId: '<m1@brevo>' }), { status: 201 }));
    const res = await new BrevoSender('key', 'news@naijaxch.test', fetchImpl as unknown as typeof fetch).send(email);
    expect(res).toEqual({ messageId: '<m1@brevo>' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe('key');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      sender: { email: 'news@naijaxch.test', name: 'NaijaXch' },
      to: [{ email: 'person@example.test' }],
      htmlContent: '<p>hi</p>',
      textContent: 'hi',
      headers: { 'List-Unsubscribe': '<https://naijaxch.test/unsubscribe?t=abc>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      tags: ['daily-digest'],
    });
  });

  it('throws on HTTP errors without leaking the recipient address', async () => {
    const fetchImpl = vi.fn(async () => new Response('bad', { status: 401 }));
    const err = (await new BrevoSender('key', 'from@x.test', fetchImpl as unknown as typeof fetch)
      .send(email)
      .then(() => new Error('expected a throw'))
      .catch((e: Error) => e)) as Error;
    expect(err.message).toContain('401');
    expect(err.message).not.toContain('person@example.test');
  });
});
