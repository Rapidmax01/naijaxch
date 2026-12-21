/**
 * Brevo transactional send for digest/alert emails (proposal 0011).
 *
 * Separate from src/auth/email.ts on purpose (auth is approval-gated, #3).
 * Adds the plain-text part, RFC 8058 one-click List-Unsubscribe headers and a
 * tag. G4/G5: the recipient address is never logged (errors carry no address),
 * the API key lives only in env.
 */

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 15_000;

export interface DigestEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** One-click unsubscribe URL (also shown in the footer). */
  unsubscribeUrl: string;
  tag: 'daily-digest' | 'daily-alerts';
}

export interface Sender {
  send(email: DigestEmail): Promise<{ messageId: string | null }>;
}

export class BrevoSender implements Sender {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(email: DigestEmail): Promise<{ messageId: string | null }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(BREVO_ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'api-key': this.apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: this.from, name: 'NaijaXch' },
          to: [{ email: email.to }],
          subject: email.subject,
          htmlContent: email.html,
          textContent: email.text,
          headers: {
            'List-Unsubscribe': `<${email.unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
          tags: [email.tag],
        }),
      });
      if (!res.ok) throw new Error(`Brevo send failed (HTTP ${res.status})`); // no address in the message (G4)
      const body = (await res.json().catch(() => ({}))) as { messageId?: unknown };
      return { messageId: typeof body.messageId === 'string' ? body.messageId : null };
    } finally {
      clearTimeout(timer);
    }
  }
}
