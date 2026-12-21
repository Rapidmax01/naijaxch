import { describe, expect, it } from 'vitest';
import type { CorporateAction } from '@/data/types';
import type { PricePoint } from '@/series/types';
import { actionBadge, actionLabel, buildActionMarkers } from './markers';

function pts(dates: string[]): PricePoint[] {
  return dates.map((date) => ({
    ticker: 'DEMO',
    date,
    close: 10,
    adjClose: 10,
    adjOpen: 10,
    adjHigh: 10,
    adjLow: 10,
    volume: 1000,
    adjFactor: 1,
  }));
}

const bonus: CorporateAction = {
  ticker: 'DEMO',
  exDate: '2024-01-03',
  type: 'bonus',
  terms: { newShares: 1, perHeld: 10 },
};
const rights: CorporateAction = {
  ticker: 'DEMO',
  exDate: '2024-01-05',
  type: 'rights',
  terms: { newShares: 1, perHeld: 5, subscriptionPrice: 12, cumPrice: 20 },
};

describe('buildActionMarkers', () => {
  const points = pts(['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05']);

  it('snaps an action to its ex-date index', () => {
    const markers = buildActionMarkers(points, [bonus]);
    expect(markers).toHaveLength(1);
    expect(markers[0]!.index).toBe(2); // 2024-01-03
  });

  it('snaps to the nearest trading day at or before a non-trading ex-date', () => {
    const gapped = pts(['2024-01-01', '2024-01-02', '2024-01-04']); // no 01-03
    const markers = buildActionMarkers(gapped, [bonus]); // ex 01-03
    expect(markers[0]!.index).toBe(1); // carried back to 01-02
  });

  it('drops actions outside the visible window', () => {
    const early = pts(['2024-02-01', '2024-02-02']); // window after the actions
    expect(buildActionMarkers(early, [bonus, rights])).toHaveLength(0);
  });

  it('handles no actions / empty points', () => {
    expect(buildActionMarkers(points, undefined)).toEqual([]);
    expect(buildActionMarkers([], [bonus])).toEqual([]);
  });
});

describe('action labels', () => {
  it('badges by type', () => {
    expect(actionBadge('bonus')).toBe('B');
    expect(actionBadge('rights')).toBe('R');
    expect(actionBadge('split')).toBe('S');
  });

  it('describes the ratio, with subscription price for rights', () => {
    expect(actionLabel(bonus)).toBe('Bonus 1-for-10');
    expect(actionLabel(rights)).toBe('Rights 1-for-5 @ ₦12');
  });
});
