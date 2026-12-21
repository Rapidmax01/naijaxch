import { describe, expect, it } from 'vitest';
import { buildDigest, DEFAULT_DIGEST_PREFS, type DigestInputs, type DigestRecipient } from './digest';
import type { Company } from '@/data/types';
import type { PriceSeries } from '@/series/types';

const DATES = ['2023-12-28', '2023-12-29', '2024-01-02', '2024-01-03'];

function series(ticker: string, closes: number[], dates = DATES): PriceSeries {
  return {
    ticker,
    points: closes.map((c, i) => ({
      ticker,
      date: dates[i]!,
      close: c,
      adjClose: c,
      adjOpen: c,
      adjHigh: c,
      adjLow: c,
      volume: 1000 * (i + 1),
      adjFactor: 1,
    })),
  };
}

const company = (ticker: string): Company => ({ ticker, name: `${ticker} Plc`, sector: 'Test' });

function inputs(over: Partial<DigestInputs> = {}): DigestInputs {
  return {
    tradingDate: '2024-01-03',
    companies: new Map(['AAA', 'BBB', 'CCC'].map((t) => [t, company(t)])),
    series: new Map([
      ['AAA', series('AAA', [10, 10, 10, 11])], // +10%
      ['BBB', series('BBB', [20, 20, 20, 19])], // -5%
      ['CCC', series('CCC', [5, 5, 5])], // didn't trade on 01-03
    ]),
    disclosures: new Map(),
    corporateActions: new Map(),
    sampleData: true,
    ...over,
  };
}

const recipient = (over: Partial<DigestRecipient> = {}): DigestRecipient => ({
  watchlist: ['BBB', 'AAA', 'CCC', 'UNKNOWN'],
  holdings: [],
  alerts: [],
  prefs: DEFAULT_DIGEST_PREFS,
  ...over,
});

describe('buildDigest', () => {
  it('returns null when there is no market data for the trading date (holiday / failed ingest)', () => {
    expect(buildDigest(recipient(), inputs({ tradingDate: '2024-01-01' }))).toBeNull();
  });

  it('lists the watchlist biggest mover first, with non-trading names last and unknown tickers dropped', () => {
    const d = buildDigest(recipient(), inputs())!;
    expect(d.watchlist!.rows.map((r) => [r.ticker, r.changePct])).toEqual([
      ['AAA', 10],
      ['BBB', -5],
      ['CCC', null],
    ]);
    expect(d.watchlist).toMatchObject({ up: 1, down: 1, flat: 0, avgPct: 2.5 });
  });

  it('builds for a past trading date using only data up to that date', () => {
    const d = buildDigest(recipient(), inputs({ tradingDate: '2024-01-02' }))!;
    expect(d.watchlist!.rows.find((r) => r.ticker === 'AAA')).toMatchObject({ close: 10, changePct: 0 });
  });

  it('shows portfolio percentages only, unless ₦ values are opted in', () => {
    const holdings = [{ ticker: 'AAA', quantity: 10 }, { ticker: 'BBB', quantity: 5 }]; // 100+100 → 110+95
    const pctOnly = buildDigest(recipient({ holdings }), inputs())!;
    expect(pctOnly.portfolio).toEqual({ holdings: 2, dayPct: 2.5, ytdPct: 2.5 });
    const withValues = buildDigest(recipient({ holdings, prefs: { ...DEFAULT_DIGEST_PREFS, showPortfolioValues: true } }), inputs())!;
    expect(withValues.portfolio).toMatchObject({ value: 205, dayChange: 5 });
  });

  it('includes market movers and the sample benchmark', () => {
    const d = buildDigest(recipient(), inputs())!;
    expect(d.market!.gainers.map((m) => m.ticker)).toEqual(['AAA']);
    expect(d.market!.losers.map((m) => m.ticker)).toEqual(['BBB']);
    expect(d.market!.benchmarkDayPct).not.toBeNull();
  });

  it('includes new filings and upcoming corporate actions for followed names only', () => {
    const d = buildDigest(
      recipient({ watchlist: ['AAA'] }),
      inputs({
        disclosures: new Map([
          ['AAA', [{ ticker: 'AAA', title: 'Results', type: 'results', publishedAt: '2024-01-03T09:00:00.000Z', sourceUrl: 'https://x.test/a' },
                   { ticker: 'AAA', title: 'Old', type: 'board', publishedAt: '2024-01-02T09:00:00.000Z', sourceUrl: 'https://x.test/b' }]],
          ['BBB', [{ ticker: 'BBB', title: 'Not followed', type: 'results', publishedAt: '2024-01-03T09:00:00.000Z', sourceUrl: 'https://x.test/c' }]],
        ]),
        corporateActions: new Map([
          ['AAA', [{ ticker: 'AAA', exDate: '2024-01-08', type: 'bonus', terms: { newShares: 1, perHeld: 10 } },
                   { ticker: 'AAA', exDate: '2024-02-08', type: 'bonus', terms: { newShares: 1, perHeld: 10 } }]],
        ]),
      }),
    )!;
    expect(d.filings!.map((f) => f.title)).toEqual(['Results']);
    expect(d.upcoming!.map((a) => [a.exDate, a.daysUntil])).toEqual([['2024-01-08', 5]]);
  });

  it('evaluates alerts against the trading day', () => {
    const alerts = [{ id: 'x', active: true, rule: { kind: 'price-above' as const, ticker: 'AAA', level: '10.5' } }];
    const d = buildDigest(recipient({ alerts }), inputs())!;
    expect(d.alerts).toHaveLength(1);
    expect(d.names.AAA).toBe('AAA Plc');
  });

  it('respects section preferences and returns null when nothing is left to say', () => {
    const off = { watchlist: false, portfolio: false, market: false, filings: false, dates: false };
    expect(buildDigest(recipient({ prefs: { ...DEFAULT_DIGEST_PREFS, sections: off } }), inputs())).toBeNull();
    const marketOnly = buildDigest(recipient({ prefs: { ...DEFAULT_DIGEST_PREFS, sections: { ...off, market: true } } }), inputs())!;
    expect(marketOnly.watchlist).toBeUndefined();
    expect(marketOnly.market).toBeDefined();
  });
});
