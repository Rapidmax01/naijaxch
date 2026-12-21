import { describe, expect, it } from 'vitest';
import { renderDigestEmail, digestSubject, DIGEST_DISCLAIMER } from './digest';
import type { DigestModel } from '@/api/digest';

const base: DigestModel = {
  tradingDate: '2024-01-03',
  sampleData: true,
  names: { AAA: 'AAA <Holdings> Plc' },
  watchlist: { rows: [{ ticker: 'AAA', name: 'AAA <Holdings> Plc', close: 1234.5, changePct: 2.5 }], up: 1, down: 0, flat: 0, avgPct: 2.5 },
  portfolio: { holdings: 1, dayPct: 1.25, ytdPct: -3 },
  filings: [
    { ticker: 'AAA', name: 'AAA', title: 'Results & <script>alert(1)</script>', type: 'results', publishedAt: '2024-01-03T09:00:00.000Z', sourceUrl: 'https://x.test/a?b=1&c=2' },
  ],
  alerts: [{ alertId: 'a', kind: 'price-above', ticker: 'AAA', level: '1200', close: 1234.5, prevClose: 1190 }],
};
const opts = { appUrl: 'https://naijaxch.test', unsubscribeUrl: 'https://naijaxch.test/u/abc' };

describe('renderDigestEmail', () => {
  it('builds a factual subject line', () => {
    expect(digestSubject(base)).toBe('NaijaXch · Market close, 03 Jan 2024: your watchlist +2.50% · 1 alert');
  });

  it('always carries the disclaimer, the data note and an unsubscribe link (HTML and text)', () => {
    const e = renderDigestEmail(base, opts);
    for (const body of [e.html, e.text]) {
      expect(body).toContain(DIGEST_DISCLAIMER);
      expect(body).toContain('Sample data only');
      expect(body).toContain('https://naijaxch.test/u/abc');
    }
    const licensed = renderDigestEmail({ ...base, sampleData: false }, opts);
    expect(licensed.text).toContain('shown under licence');
    expect(licensed.text).not.toContain('Sample data only');
  });

  it('frames alerts as the user’s own level, with rounded figures', () => {
    const e = renderDigestEmail(base, opts);
    expect(e.text).toContain('AAA closed at ₦1,234.50, above your alert level of ₦1,200.00.');
  });

  it('escapes filing titles and names in HTML', () => {
    const e = renderDigestEmail(base, opts);
    expect(e.html).not.toContain('<script>');
    expect(e.html).toContain('Results &amp; &lt;script&gt;');
    expect(e.html).toContain('AAA &lt;Holdings&gt; Plc');
    expect(e.html).toContain('https://x.test/a?b=1&amp;c=2');
  });

  it('shows no ₦ portfolio value unless the model carries one', () => {
    expect(renderDigestEmail(base, opts).text).not.toContain('Value:');
    const withValue = renderDigestEmail({ ...base, portfolio: { ...base.portfolio!, value: 5000, dayChange: 60 } }, opts);
    expect(withValue.text).toContain('Value: ₦5,000.00');
  });

  it('does not repeat a filing in its section when an alert already reported it', () => {
    const alerted: DigestModel = {
      ...base,
      alerts: [{ alertId: 'f', kind: 'new-filing', ticker: 'AAA', filing: base.filings![0]! }],
    };
    const e = renderDigestEmail(alerted, opts);
    expect(e.text).not.toContain('NEW FILINGS');
    expect(e.text.match(/Results & <script>/g)).toHaveLength(1);
  });

  it('never uses advice wording', () => {
    const e = renderDigestEmail(base, opts).text.toLowerCase();
    for (const phrase of ['you should', 'buy now', 'sell now', 'time to buy', 'time to sell', 'recommend']) {
      expect(e).not.toContain(phrase);
    }
  });
});
