import { describe, expect, it } from 'vitest';
import type { PriceSeries } from '@/series/types';
import type { SampleCompany } from '@/data';
import {
  buildCompanyMove,
  changeOverDays,
  mostActive,
  topGainers,
  topLosers,
  type CompanyMove,
} from './movers';

function series(ticker: string, closes: number[], volume = 1000): PriceSeries {
  return {
    ticker,
    points: closes.map((c, i) => ({
      ticker,
      date: `2024-01-${String(i + 1).padStart(2, '0')}`,
      close: c,
      adjClose: c,
      adjOpen: c,
      adjHigh: c,
      adjLow: c,
      volume,
      adjFactor: 1,
    })),
  };
}

const company = (ticker: string): SampleCompany => ({
  ticker,
  name: `${ticker} Plc`,
  sector: 'Test',
});

describe('changeOverDays', () => {
  it('computes % change vs the close n trading days back', () => {
    const s = series('A', [100, 110, 121]);
    expect(changeOverDays(s, 1)).toBe(10); // 121 vs 110
    expect(changeOverDays(s, 2)).toBe(21); // 121 vs 100
  });

  it('returns null without enough history', () => {
    expect(changeOverDays(series('A', [100]), 1)).toBeNull();
  });
});

describe('buildCompanyMove', () => {
  it('captures price, latest volume, and per-window change', () => {
    const s = series('A', [100, 100, 100, 100, 100, 110], 5000); // +10% day-over-day
    const m = buildCompanyMove(company('A'), s)!;
    expect(m.price).toBe(110);
    expect(m.volume).toBe(5000);
    expect(m.changePct.day).toBe(10); // 110 vs 100
    expect(m.changePct.week).toBe(10); // 110 vs 5 bars back (100)
    expect(m.changePct.month).toBeNull(); // <22 bars of history
  });
});

describe('ranking', () => {
  const moves: CompanyMove[] = [
    { ticker: 'UP', name: 'Up', sector: 'S', price: 10, volume: 100, changePct: { day: 5, week: 1, month: 1 } },
    { ticker: 'DN', name: 'Dn', sector: 'S', price: 10, volume: 900, changePct: { day: -8, week: -2, month: -3 } },
    { ticker: 'BIG', name: 'Big', sector: 'S', price: 10, volume: 5000, changePct: { day: 2, week: 3, month: 4 } },
    { ticker: 'FLAT', name: 'Flat', sector: 'S', price: 10, volume: 50, changePct: { day: null, week: 0, month: 0 } },
  ];

  it('gainers: positive only, highest first', () => {
    const g = topGainers(moves, 'day', 5);
    expect(g.map((m) => m.ticker)).toEqual(['UP', 'BIG']); // DN/FLAT excluded
    expect(g[0]!.changePct).toBe(5);
  });

  it('losers: negative only, most negative first', () => {
    const l = topLosers(moves, 'day', 5);
    expect(l.map((m) => m.ticker)).toEqual(['DN']);
  });

  it('most active: by latest volume, change taken from the window', () => {
    const a = mostActive(moves, 'day', 2);
    expect(a.map((m) => m.ticker)).toEqual(['BIG', 'DN']);
    expect(a[0]!.changePct).toBe(2); // BIG's day change
  });

  it('respects the limit', () => {
    expect(topGainers(moves, 'month', 1)).toHaveLength(1);
  });
});
