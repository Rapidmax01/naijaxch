import { describe, expect, it } from 'vitest';
import { daysBetween, evaluateAlerts, type Alert, type AlertContext } from './alerts';
import type { CorporateAction, Disclosure } from '@/data/types';

const filing = (ticker: string, date: string, title = 'Q3 results'): Disclosure => ({
  ticker,
  title,
  type: 'results',
  publishedAt: `${date}T09:00:00.000Z`,
  sourceUrl: `https://example.test/${ticker}/${date}`,
});

const bonus = (ticker: string, exDate: string): CorporateAction => ({
  ticker,
  exDate,
  type: 'bonus',
  terms: { newShares: 1, perHeld: 10 },
});

function ctx(over: Partial<AlertContext> = {}): AlertContext {
  return {
    tradingDate: '2024-03-13',
    previousTradingDate: '2024-03-12',
    closes: new Map([['GTCO', { close: 41, prevClose: 39 }]]),
    disclosures: new Map(),
    corporateActions: new Map(),
    ...over,
  };
}

const alert = (rule: Alert['rule'], extra: Partial<Alert> = {}): Alert => ({ id: 'a1', active: true, rule, ...extra });

describe('price-level alerts', () => {
  it('fires price-above on the crossing', () => {
    const fired = evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level: '40' })], ctx());
    expect(fired).toEqual([{ alertId: 'a1', kind: 'price-above', ticker: 'GTCO', level: '40', close: 41, prevClose: 39 }]);
  });

  it('fires when the previous close sat exactly on the level', () => {
    const c = ctx({ closes: new Map([['GTCO', { close: 40.01, prevClose: 40 }]]) });
    expect(evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level: '40' })], c)).toHaveLength(1);
  });

  it('does not re-fire while the price stays above the level', () => {
    const c = ctx({ closes: new Map([['GTCO', { close: 42, prevClose: 41 }]]) });
    expect(evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level: '40' })], c)).toEqual([]);
  });

  it('fires price-below on a downward crossing only', () => {
    const down = ctx({ closes: new Map([['GTCO', { close: 38, prevClose: 40.5 }]]) });
    const rule = { kind: 'price-below' as const, ticker: 'GTCO', level: '40' };
    expect(evaluateAlerts([alert(rule)], down)).toHaveLength(1);
    expect(evaluateAlerts([alert(rule)], ctx())).toEqual([]); // went up
  });

  it('ignores tickers that did not trade, missing previous closes and invalid levels', () => {
    const rule = { kind: 'price-above' as const, ticker: 'ZENITHBANK', level: '40' };
    expect(evaluateAlerts([alert(rule)], ctx())).toEqual([]);
    const noPrev = ctx({ closes: new Map([['GTCO', { close: 41, prevClose: null }]]) });
    expect(evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level: '40' })], noPrev)).toEqual([]);
    for (const level of ['abc', '0', '-5', '']) {
      expect(evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level })], ctx())).toEqual([]);
    }
  });

  it('compares the displayed 2 dp close, so it never fires "above" a level it displays as equal', () => {
    const c = ctx({ closes: new Map([['GTCO', { close: 38.9501, prevClose: 38.9 }]]) });
    expect(evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level: '38.95' })], c)).toEqual([]);
    const c2 = ctx({ closes: new Map([['GTCO', { close: 38.9466, prevClose: 38.9261 }]]) });
    expect(evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level: '38.93' })], c2)).toEqual([
      { alertId: 'a1', kind: 'price-above', ticker: 'GTCO', level: '38.93', close: 38.95, prevClose: 38.93 },
    ]);
  });

  it('is not fooled by float artefacts (0.1 + 0.2 reads as ₦0.30, so ₦0.31 is a crossing)', () => {
    const c = ctx({ closes: new Map([['GTCO', { close: 0.31, prevClose: 0.1 + 0.2 }]]) });
    expect(evaluateAlerts([alert({ kind: 'price-above', ticker: 'GTCO', level: '0.3' })], c)).toHaveLength(1);
  });
});

describe('day-move alerts', () => {
  it('fires on an absolute move at or beyond the threshold, in either direction', () => {
    const up = evaluateAlerts([alert({ kind: 'day-move', ticker: 'GTCO', percent: '5' })], ctx()); // +5.13%
    expect(up).toEqual([{ alertId: 'a1', kind: 'day-move', ticker: 'GTCO', threshold: '5', changePct: 5.13, close: 41 }]);
    const down = ctx({ closes: new Map([['GTCO', { close: 95, prevClose: 100 }]]) }); // exactly -5%
    expect(evaluateAlerts([alert({ kind: 'day-move', ticker: 'GTCO', percent: '5' })], down)).toHaveLength(1);
  });

  it('does not fire below the threshold', () => {
    expect(evaluateAlerts([alert({ kind: 'day-move', ticker: 'GTCO', percent: '6' })], ctx())).toEqual([]);
  });
});

describe('new-filing alerts', () => {
  it('fires for filings after the previous trading day, up to today', () => {
    const c = ctx({
      tradingDate: '2024-03-11', // Monday
      previousTradingDate: '2024-03-08', // Friday
      disclosures: new Map([
        ['GTCO', [filing('GTCO', '2024-03-11'), filing('GTCO', '2024-03-09', 'Weekend notice'), filing('GTCO', '2024-03-08'), filing('GTCO', '2024-03-12')]],
      ]),
    });
    const fired = evaluateAlerts([alert({ kind: 'new-filing', ticker: 'GTCO' })], c);
    expect(fired.map((f) => (f.kind === 'new-filing' ? f.filing.publishedAt.slice(0, 10) : ''))).toEqual(['2024-03-11', '2024-03-09']);
  });
});

describe('corporate-action upcoming alerts', () => {
  const c = ctx({ corporateActions: new Map([['GTCO', [bonus('GTCO', '2024-03-20'), bonus('GTCO', '2024-03-12')]]]) });

  it('fires once when the ex-date enters the window', () => {
    const fired = evaluateAlerts([alert({ kind: 'ca-upcoming', ticker: 'GTCO', daysBefore: 7 })], c);
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({ kind: 'ca-upcoming', daysUntil: 7 });
  });

  it('does not fire again for the same action after it has fired in the window', () => {
    const later = { ...c, tradingDate: '2024-03-15', previousTradingDate: '2024-03-14' };
    const a = alert({ kind: 'ca-upcoming', ticker: 'GTCO', daysBefore: 7 }, { lastFiredOn: '2024-03-13' });
    expect(evaluateAlerts([a], later)).toEqual([]);
  });

  it('does not fire outside the window or for past ex-dates', () => {
    expect(evaluateAlerts([alert({ kind: 'ca-upcoming', ticker: 'GTCO', daysBefore: 6 })], c)).toEqual([]);
  });
});

describe('general behaviour', () => {
  it('skips inactive alerts and alerts already fired today (idempotent re-run)', () => {
    const rule = { kind: 'price-above' as const, ticker: 'GTCO', level: '40' };
    expect(evaluateAlerts([alert(rule, { active: false })], ctx())).toEqual([]);
    expect(evaluateAlerts([alert(rule, { lastFiredOn: '2024-03-13' })], ctx())).toEqual([]);
  });

  it('counts calendar days between ISO dates', () => {
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2); // leap year
    expect(daysBetween('2024-03-13', '2024-03-13')).toBe(0);
  });
});
