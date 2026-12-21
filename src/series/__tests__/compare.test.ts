import { describe, expect, it } from 'vitest';
import type { PriceSeries } from '../types';
import { buildCompareSeries } from '../compare';

function series(ticker: string, rows: Array<[string, number]>): PriceSeries {
  return {
    ticker,
    points: rows.map(([date, adjClose]) => ({
      ticker,
      date,
      close: adjClose,
      adjClose,
      adjOpen: adjClose,
      adjHigh: adjClose,
      adjLow: adjClose,
      volume: 1000,
      adjFactor: 1,
    })),
  };
}

describe('buildCompareSeries', () => {
  it('rebases each line to % change from its first in-window point', () => {
    // AAA and BBB have very different price levels but the same +20% move.
    const a = series('AAA', [['2024-01-01', 10], ['2024-01-02', 11], ['2024-01-03', 12]]);
    const b = series('BBB', [['2024-01-01', 500], ['2024-01-02', 550], ['2024-01-03', 600]]);
    const cmp = buildCompareSeries(new Map([['AAA', a], ['BBB', b]]), ['AAA', 'BBB'], 'MAX');

    expect(cmp.dates).toEqual(['2024-01-01', '2024-01-02', '2024-01-03']);
    const aLine = cmp.lines.find((l) => l.ticker === 'AAA')!;
    const bLine = cmp.lines.find((l) => l.ticker === 'BBB')!;
    expect(aLine.pct).toEqual([0, 10, 20]);
    expect(bLine.pct).toEqual([0, 10, 20]); // same rebased trend despite ₦10 vs ₦500
    expect(aLine.changePct).toBe(20);
    expect(aLine.isUp).toBe(true);
  });

  it('carries absolute ₦ values (forward-filled) for the ₦ view', () => {
    const a = series('AAA', [['2024-01-01', 100], ['2024-01-03', 110]]); // no 01-02
    const b = series('BBB', [['2024-01-01', 5], ['2024-01-02', 6], ['2024-01-03', 7]]);
    const cmp = buildCompareSeries(new Map([['AAA', a], ['BBB', b]]), ['AAA', 'BBB'], 'MAX');

    const aLine = cmp.lines.find((l) => l.ticker === 'AAA')!;
    expect(aLine.values).toEqual([100, 100, 110]); // 01-02 carries the last known 100
    const bLine = cmp.lines.find((l) => l.ticker === 'BBB')!;
    expect(bLine.values).toEqual([5, 6, 7]); // different price level, real prices preserved
  });

  it('preserves the requested ticker order', () => {
    const a = series('AAA', [['2024-01-01', 10], ['2024-01-02', 10]]);
    const b = series('BBB', [['2024-01-01', 5], ['2024-01-02', 5]]);
    const cmp = buildCompareSeries(new Map([['AAA', a], ['BBB', b]]), ['BBB', 'AAA'], 'MAX');
    expect(cmp.lines.map((l) => l.ticker)).toEqual(['BBB', 'AAA']);
  });

  it('builds a shared union axis and forward-fills a non-trading day', () => {
    const a = series('AAA', [['2024-01-01', 100], ['2024-01-03', 110]]); // no 01-02
    const b = series('BBB', [['2024-01-01', 100], ['2024-01-02', 100], ['2024-01-03', 100]]);
    const cmp = buildCompareSeries(new Map([['AAA', a], ['BBB', b]]), ['AAA', 'BBB'], 'MAX');

    expect(cmp.dates).toEqual(['2024-01-01', '2024-01-02', '2024-01-03']);
    const aLine = cmp.lines.find((l) => l.ticker === 'AAA')!;
    // 01-02 carries AAA's last known 100 → still 0% (flat), then +10% on 01-03.
    expect(aLine.pct).toEqual([0, 0, 10]);
  });

  it('leaves leading nulls for a name that lists later, rebased from its own first day', () => {
    const a = series('AAA', [['2024-01-01', 10], ['2024-01-02', 10], ['2024-01-03', 10]]);
    const b = series('BBB', [['2024-01-02', 200], ['2024-01-03', 240]]); // no data on 01-01
    const cmp = buildCompareSeries(new Map([['AAA', a], ['BBB', b]]), ['AAA', 'BBB'], 'MAX');

    const bLine = cmp.lines.find((l) => l.ticker === 'BBB')!;
    expect(bLine.pct[0]).toBeNull(); // before BBB existed
    expect(bLine.pct[1]).toBe(0); // rebased from BBB's own first point (200)
    expect(bLine.pct[2]).toBe(20); // 240 vs 200
    expect(bLine.changePct).toBe(20);
  });

  it('windows to the trailing timeframe before rebasing', () => {
    // 30 days rising 1/day from 100; 1M window (22 days) rebases from the 9th day.
    const rows = Array.from({ length: 30 }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      return [`2024-01-${day}`, 100 + i] as [string, number];
    });
    const a = series('AAA', rows);
    const cmp = buildCompareSeries(new Map([['AAA', a]]), ['AAA'], '1M');

    expect(cmp.dates).toHaveLength(22); // trailing 22 trading days
    expect(cmp.dates[0]).toBe('2024-01-09'); // day 9 (value 108) is the new base
    const aLine = cmp.lines[0]!;
    expect(aLine.pct[0]).toBe(0);
    // last day value 129 vs base 108 → (129/108 - 1) * 100 = 19.44%
    expect(aLine.changePct).toBe(19.44);
  });

  it('flags a downward line as not up', () => {
    const a = series('AAA', [['2024-01-01', 100], ['2024-01-02', 90]]);
    const cmp = buildCompareSeries(new Map([['AAA', a]]), ['AAA'], 'MAX');
    const aLine = cmp.lines[0]!;
    expect(aLine.changePct).toBe(-10);
    expect(aLine.isUp).toBe(false);
  });

  it('skips tickers with no series and returns empty when nothing is valid', () => {
    const a = series('AAA', [['2024-01-01', 10], ['2024-01-02', 11]]);
    const withMissing = buildCompareSeries(new Map([['AAA', a]]), ['AAA', 'MISSING'], 'MAX');
    expect(withMissing.lines.map((l) => l.ticker)).toEqual(['AAA']);

    const empty = buildCompareSeries(new Map(), ['AAA'], 'MAX');
    expect(empty.dates).toEqual([]);
    expect(empty.lines).toEqual([]);
  });
});
