import { describe, expect, it } from 'vitest';
import type { PriceSeries } from '../types';
import { BENCHMARK_TICKER, buildEqualWeightIndex } from '../benchmark';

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

describe('buildEqualWeightIndex', () => {
  it('starts at base 100 and equal-weights constituents regardless of price level', () => {
    // AAA +20%, BBB +40% over the window → equal-weight average = +30% → 130.
    const a = series('AAA', [['2024-01-01', 10], ['2024-01-02', 12]]);
    const b = series('BBB', [['2024-01-01', 500], ['2024-01-02', 700]]);
    const idx = buildEqualWeightIndex(new Map([['AAA', a], ['BBB', b]]));

    expect(idx.ticker).toBe(BENCHMARK_TICKER);
    expect(idx.points[0]!.adjClose).toBe(100);
    // (12/10 + 700/500) / 2 * 100 = (1.2 + 1.4)/2 * 100 = 130
    expect(idx.points[1]!.adjClose).toBe(130);
  });

  it('starts where every constituent has data (latest first-date)', () => {
    const a = series('AAA', [['2024-01-01', 10], ['2024-01-02', 10], ['2024-01-03', 11]]);
    const b = series('BBB', [['2024-01-02', 20], ['2024-01-03', 24]]); // lists later
    const idx = buildEqualWeightIndex(new Map([['AAA', a], ['BBB', b]]));

    expect(idx.points[0]!.date).toBe('2024-01-02');
    expect(idx.points[0]!.adjClose).toBe(100);
    // bases at 01-02: AAA 10, BBB 20. 01-03: (11/10 + 24/20)/2 * 100 = (1.1 + 1.2)/2 * 100 = 115
    expect(idx.points.at(-1)!.adjClose).toBe(115);
  });

  it('returns an empty series with no constituents', () => {
    expect(buildEqualWeightIndex(new Map()).points).toHaveLength(0);
  });
});
