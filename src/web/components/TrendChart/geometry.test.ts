import { describe, expect, it } from 'vitest';
import type { PricePoint } from '@/series/types';
import { buildGeometry, buildOscillator, buildVolumeBars, nearestIndex } from './geometry';

function pts(values: number[]): PricePoint[] {
  return values.map((v, i) => ({
    ticker: 'DEMO',
    date: `2024-01-${String(i + 1).padStart(2, '0')}`,
    close: v,
    adjClose: v,
    adjOpen: v,
    adjHigh: v,
    adjLow: v,
    volume: 1000,
    adjFactor: 1,
  }));
}

describe('buildGeometry', () => {
  const dims = { width: 100, height: 100, padding: 0 };

  it('maps min to the bottom and max to the top', () => {
    const g = buildGeometry(pts([10, 20]), dims);
    expect(g.min).toBe(10);
    expect(g.max).toBe(20);
    expect(g.coords[0]!.y).toBeCloseTo(100, 6); // min → bottom
    expect(g.coords[1]!.y).toBeCloseTo(0, 6); // max → top
  });

  it('spreads x evenly across the inner width', () => {
    const g = buildGeometry(pts([1, 2, 3]), dims);
    expect(g.coords.map((c) => c.x)).toEqual([0, 50, 100]);
  });

  it('produces a closed area path', () => {
    const g = buildGeometry(pts([1, 2]), dims);
    expect(g.area.endsWith('Z')).toBe(true);
    expect(g.line.startsWith('M')).toBe(true);
  });

  it('handles a flat series without dividing by zero', () => {
    const g = buildGeometry(pts([5, 5, 5]), dims);
    expect(g.coords.every((c) => Number.isFinite(c.y))).toBe(true);
  });

  it('handles empty input', () => {
    const g = buildGeometry([], dims);
    expect(g.coords).toHaveLength(0);
    expect(g.line).toBe('');
  });
});

describe('buildGeometry scale + ticks', () => {
  const dims = { width: 100, height: 100, padding: 0 };

  it('emits TICK_STEPS+1 evenly spaced linear gridlines spanning the domain', () => {
    const g = buildGeometry(pts([0, 100]), dims);
    expect(g.ticks).toHaveLength(5);
    expect(g.ticks[0]!.value).toBe(0);
    expect(g.ticks[4]!.value).toBe(100);
    expect(g.ticks[2]!.value).toBe(50); // midpoint
    expect(g.ticks[0]!.y).toBeCloseTo(100, 6); // min at the bottom
    expect(g.ticks[4]!.y).toBeCloseTo(0, 6); // max at the top
  });

  it('no ticks for a flat series', () => {
    expect(buildGeometry(pts([5, 5]), dims).ticks).toEqual([]);
  });

  it('log scale compresses a wide positive range', () => {
    // Domain 1..100: on a log axis the geometric midpoint (10) sits at the middle.
    const g = buildGeometry(pts([1, 10, 100]), { ...dims, scale: 'log' });
    expect(g.coords[0]!.y).toBeCloseTo(100, 6); // 1 → bottom
    expect(g.coords[2]!.y).toBeCloseTo(0, 6); // 100 → top
    expect(g.coords[1]!.y).toBeCloseTo(50, 6); // 10 → middle (linear would be ~91)
  });

  it('ignores log for a non-positive domain (falls back to linear)', () => {
    const g = buildGeometry(pts([0, 50, 100]), { ...dims, scale: 'log' });
    expect(g.coords[1]!.y).toBeCloseTo(50, 6); // linear midpoint, not log
  });
});

describe('buildGeometry overlays', () => {
  const dims = { width: 100, height: 100, padding: 0 };

  it('builds an overlay path that skips leading nulls', () => {
    const g = buildGeometry(pts([10, 20, 30]), dims, [{ key: 'ma', values: [null, 15, 25] }]);
    expect(g.overlays).toHaveLength(1);
    // Path starts at the first non-null point (index 1), so begins with M.
    expect(g.overlays[0]!.d.startsWith('M')).toBe(true);
    expect(g.overlays[0]!.d).not.toContain('NaN');
  });

  it('expands the y-domain to include overlay values', () => {
    // Close range is 10..20, but the overlay reaches 40 → max must be 40.
    const g = buildGeometry(pts([10, 20]), dims, [{ key: 'ma', values: [40, 40] }]);
    expect(g.max).toBe(40);
  });

  it('no overlays by default', () => {
    expect(buildGeometry(pts([1, 2]), dims).overlays).toEqual([]);
  });
});

describe('buildGeometry bands', () => {
  const dims = { width: 100, height: 100, padding: 0 };

  it('builds a closed fill over the defined run and expands the domain', () => {
    const g = buildGeometry(pts([10, 12, 14]), dims, [], false, [
      { key: 'bb', upper: [null, 18, 20], lower: [null, 8, 9] },
    ]);
    expect(g.bands).toHaveLength(1);
    expect(g.bands[0]!.fill.startsWith('M')).toBe(true);
    expect(g.bands[0]!.fill.endsWith('Z')).toBe(true);
    expect(g.max).toBe(20); // band upper lifts the domain
    expect(g.min).toBe(8); // band lower lowers it
  });

  it('empty fill when no index has both edges', () => {
    const g = buildGeometry(pts([10, 12]), dims, [], false, [
      { key: 'bb', upper: [null, null], lower: [null, null] },
    ]);
    expect(g.bands[0]!.fill).toBe('');
  });

  it('no bands by default', () => {
    expect(buildGeometry(pts([1, 2]), dims).bands).toEqual([]);
  });
});

describe('buildGeometry candles', () => {
  const dims = { width: 100, height: 100, padding: 0 };
  function ohlc(rows: [number, number, number, number][]): PricePoint[] {
    return rows.map(([o, h, l, c], i) => ({
      ticker: 'D',
      date: `2024-01-${String(i + 1).padStart(2, '0')}`,
      close: c,
      adjClose: c,
      adjOpen: o,
      adjHigh: h,
      adjLow: l,
      volume: 1,
      adjFactor: 1,
    }));
  }

  it('returns one candle per point with correct up/down', () => {
    const g = buildGeometry(ohlc([[10, 12, 9, 11], [11, 12, 8, 9]]), dims, [], true);
    expect(g.candles).toHaveLength(2);
    expect(g.candles[0]!.up).toBe(true); // close 11 >= open 10
    expect(g.candles[1]!.up).toBe(false); // close 9 < open 11
  });

  it('expands the domain to highs and lows', () => {
    const g = buildGeometry(ohlc([[10, 20, 5, 12]]), dims, [], true);
    expect(g.max).toBe(20);
    expect(g.min).toBe(5);
  });

  it('maps high above low (smaller y is higher)', () => {
    const g = buildGeometry(ohlc([[10, 20, 5, 12]]), dims, [], true);
    expect(g.candles[0]!.highY).toBeLessThan(g.candles[0]!.lowY);
  });

  it('no candles unless requested', () => {
    expect(buildGeometry(ohlc([[10, 12, 9, 11]]), dims).candles).toEqual([]);
  });
});

describe('buildVolumeBars', () => {
  const dims = { width: 100, height: 50, padding: 0 };
  function volPts(vols: number[]): PricePoint[] {
    return vols.map((v, i) => ({
      ticker: 'D',
      date: `2024-01-${String(i + 1).padStart(2, '0')}`,
      close: 10,
      adjClose: 10,
      adjOpen: i % 2 === 0 ? 9 : 11, // alternate up/down
      adjHigh: 12,
      adjLow: 8,
      volume: v,
      adjFactor: 1,
    }));
  }

  it('scales the tallest bar to the panel and shorter ones proportionally', () => {
    const bars = buildVolumeBars(volPts([50, 100]), dims);
    expect(bars).toHaveLength(2);
    expect(bars[1]!.bottomY - bars[1]!.topY).toBeCloseTo(50, 5); // max → full height
    expect(bars[0]!.bottomY - bars[0]!.topY).toBeCloseTo(25, 5); // half
  });

  it('colours bars by the day direction', () => {
    const bars = buildVolumeBars(volPts([10, 10]), dims);
    expect(bars[0]!.up).toBe(true); // open 9 < close 10
    expect(bars[1]!.up).toBe(false); // open 11 > close 10
  });

  it('returns nothing for an empty series', () => {
    expect(buildVolumeBars([], dims)).toEqual([]);
  });
});

describe('buildOscillator', () => {
  const dims = { width: 100, height: 50, padding: 0 };

  it('maps a fixed RSI domain with higher levels nearer the top', () => {
    const g = buildOscillator(dims, {
      lines: [{ key: 'rsi', values: [null, 30, 50, 70] }],
      domain: [0, 100],
      guides: [30, 70],
    });
    expect(g.min).toBe(0);
    expect(g.max).toBe(100);
    const g30 = g.guides.find((x) => x.level === 30)!;
    const g70 = g.guides.find((x) => x.level === 70)!;
    expect(g70.y).toBeLessThan(g30.y); // 70 sits above 30
    expect(g.lines[0]!.d.startsWith('M')).toBe(true);
  });

  it('auto-fits the domain around zero for a histogram', () => {
    const g = buildOscillator(dims, {
      lines: [{ key: 'macd', values: [-1, 2] }],
      histogram: [-1, 1],
      guides: [0],
    });
    expect(g.min).toBeLessThanOrEqual(0);
    expect(g.max).toBeGreaterThanOrEqual(0);
    expect(g.bars).toHaveLength(2);
    expect(g.bars[0]!.positive).toBe(false);
    expect(g.bars[1]!.positive).toBe(true);
  });

  it('drops null histogram entries but keeps bar x-alignment', () => {
    const g = buildOscillator(dims, {
      lines: [{ key: 'macd', values: [null, 1, 2] }],
      histogram: [null, 1, -1],
    });
    expect(g.bars).toHaveLength(2);
    expect(g.bars[0]!.x).toBeGreaterThan(0); // first real bar is index 1, not 0
  });

  it('returns empty geometry for no data', () => {
    expect(buildOscillator(dims, { lines: [] }).lines).toEqual([]);
  });
});

describe('nearestIndex', () => {
  const coords = [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 100, y: 0 },
  ];

  it('snaps to the closest point', () => {
    expect(nearestIndex(coords, 0)).toBe(0);
    expect(nearestIndex(coords, 40)).toBe(1);
    expect(nearestIndex(coords, 90)).toBe(2);
  });

  it('returns -1 for empty coords', () => {
    expect(nearestIndex([], 10)).toBe(-1);
  });
});
