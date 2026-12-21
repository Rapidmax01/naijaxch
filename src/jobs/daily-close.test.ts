import { describe, expect, it, vi } from 'vitest';
import { lagosToday, runDailyClose, type JobDeps, type RecipientRecord, type SendKind } from './daily-close';
import { DEFAULT_DIGEST_PREFS, type DigestMarket } from '@/api/digest';
import type { PriceSeries } from '@/series/types';

const DATES = ['2024-03-01', '2024-03-04'];
const series = (t: string, closes: number[]): PriceSeries => ({
  ticker: t,
  points: closes.map((c, i) => ({ ticker: t, date: DATES[i]!, close: c, adjClose: c, adjOpen: c, adjHigh: c, adjLow: c, volume: 100, adjFactor: 1 })),
});

const market: DigestMarket = {
  tradingDate: '2024-03-04',
  companies: new Map([['AAA', { ticker: 'AAA', name: 'AAA Plc', sector: 'T' }], ['BBB', { ticker: 'BBB', name: 'BBB Plc', sector: 'T' }]]),
  series: new Map([['AAA', series('AAA', [10, 11])], ['BBB', series('BBB', [20, 19])]]),
  disclosures: new Map(),
  corporateActions: new Map(),
  sampleData: true,
};

const digestUser: RecipientRecord = {
  userId: 'u1', email: 'one@example.test', digestEnabled: true, prefs: DEFAULT_DIGEST_PREFS,
  watchlist: ['AAA'], holdings: [], alerts: [],
};
const alertUserFires: RecipientRecord = {
  userId: 'u2', email: 'two@example.test', digestEnabled: false, prefs: DEFAULT_DIGEST_PREFS, watchlist: [], holdings: [],
  alerts: [{ id: 'al1', active: true, rule: { kind: 'price-above', ticker: 'AAA', level: '10.5' } }],
};
const alertUserQuiet: RecipientRecord = {
  userId: 'u3', email: 'three@example.test', digestEnabled: false, prefs: DEFAULT_DIGEST_PREFS, watchlist: ['BBB'], holdings: [],
  alerts: [{ id: 'al2', active: true, rule: { kind: 'price-above', ticker: 'AAA', level: '50' } }],
};

function fakeDeps(over: Partial<JobDeps> = {}) {
  const claimed = new Set<string>();
  const sent: { to: string; subject: string; tag: string; text: string }[] = [];
  const completed: { key: string; status: string }[] = [];
  const fired: string[][] = [];
  const logs: string[] = [];
  const deps: JobDeps = {
    loadMarket: async () => market,
    listRecipients: async () => [digestUser, alertUserFires, alertUserQuiet],
    claim: async (u: string, k: SendKind, d: string) => {
      const key = `${u}|${k}|${d}`;
      if (claimed.has(key)) return false;
      claimed.add(key);
      return true;
    },
    complete: async (u, k, d, r) => void completed.push({ key: `${u}|${k}|${d}`, status: r.status }),
    markAlertsFired: async (ids) => void fired.push(ids),
    sender: { send: async (e) => (sent.push({ to: e.to, subject: e.subject, tag: e.tag, text: e.text }), { messageId: 'm' }) },
    appUrl: 'https://naijaxch.test',
    unsubscribeUrl: (u, s) => `https://naijaxch.test/unsubscribe?t=${u}-${s}`,
    now: () => new Date('2024-03-04T17:30:00Z'), // 18:30 WAT
    log: (m) => void logs.push(m),
    ...over,
  };
  return { deps, claimed, sent, completed, fired, logs };
}

describe('runDailyClose', () => {
  it('sends a digest to digest users and an alerts-only email when an alert fires; skips quiet alert users', async () => {
    const f = fakeDeps();
    const s = await runDailyClose(f.deps, { dryRun: false });
    expect(s).toMatchObject({ status: 'ok', tradingDate: '2024-03-04', recipients: 3, built: 2, sent: 2, nothingToSend: 1, failed: 0 });
    expect(f.sent.map((e) => [e.to, e.tag])).toEqual([['one@example.test', 'daily-digest'], ['two@example.test', 'daily-alerts']]);
    expect(f.sent[1]!.subject).toContain('1 alert at the close');
    expect(f.sent[1]!.text).toContain('unsubscribe?t=u2-alerts');
    expect(f.fired).toEqual([['al1']]);
    expect(f.completed.map((c) => c.status)).toEqual(['sent', 'sent']);
  });

  it('is idempotent: a second run the same day sends nothing', async () => {
    const f = fakeDeps();
    await runDailyClose(f.deps, { dryRun: false });
    const again = await runDailyClose(f.deps, { dryRun: false });
    expect(again).toMatchObject({ sent: 0, alreadySent: 2 });
    expect(f.sent).toHaveLength(2);
  });

  it('dry run builds but never claims or sends', async () => {
    const previews: string[] = [];
    const f = fakeDeps({ onPreview: (e) => void previews.push(e.subject) });
    const s = await runDailyClose(f.deps, { dryRun: true });
    expect(s).toMatchObject({ dryRun: true, built: 2, sent: 0 });
    expect(f.sent).toHaveLength(0);
    expect(f.claimed.size).toBe(0);
    expect(previews).toHaveLength(2);
  });

  it('sends nothing when the latest data is not today (holiday / failed ingest)', async () => {
    const f = fakeDeps({ now: () => new Date('2024-03-05T17:30:00Z') });
    expect(await runDailyClose(f.deps, { dryRun: false })).toMatchObject({ status: 'skipped', reason: 'no-data-today', sent: 0 });
    expect(f.sent).toHaveLength(0);
  });

  it('an explicit date bypasses the today check', async () => {
    const f = fakeDeps({ now: () => new Date('2024-06-01T12:00:00Z') });
    expect(await runDailyClose(f.deps, { dryRun: true, tradingDate: '2024-03-04' })).toMatchObject({ status: 'ok', built: 2 });
  });

  it('records a failure, keeps going, and never logs the address', async () => {
    let n = 0;
    const f = fakeDeps({
      sender: { send: async () => { if (n++ === 0) throw new Error('Brevo send failed (HTTP 500)'); return { messageId: 'ok' }; } },
    });
    const s = await runDailyClose(f.deps, { dryRun: false });
    expect(s).toMatchObject({ sent: 1, failed: 1 });
    expect(f.completed.map((c) => c.status)).toEqual(['failed', 'sent']);
    expect(f.logs.join('\n')).not.toMatch(/@example\.test/);
    expect(f.fired).toEqual([['al1']]); // alerts only marked fired for the email that went out
  });

  it('skips when there is no data at all', async () => {
    const f = fakeDeps({ loadMarket: async () => null });
    expect(await runDailyClose(f.deps, { dryRun: false })).toMatchObject({ status: 'skipped', reason: 'no-data' });
  });

  it('computes the Lagos calendar day (UTC+1)', () => {
    expect(lagosToday(new Date('2024-03-04T22:59:00Z'))).toBe('2024-03-04');
    expect(lagosToday(new Date('2024-03-04T23:00:00Z'))).toBe('2024-03-05');
  });
});
