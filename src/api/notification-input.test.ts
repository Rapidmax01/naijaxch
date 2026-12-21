import { describe, expect, it } from 'vitest';
import {
  FREE_ALERT_LIMIT,
  MAX_ALERTS,
  alertAllowance,
  parseAlertInput,
  parsePrefsInput,
  rowToRule,
  ruleToRow,
  sameRule,
  sectionsFromJson,
} from './notification-input';

describe('parseAlertInput', () => {
  it('accepts each alert kind and normalises the ticker', () => {
    expect(parseAlertInput({ ticker: ' gtco ', kind: 'price-above', level: '42.50' })).toEqual({
      ok: true,
      value: { kind: 'price-above', ticker: 'GTCO', level: '42.5' },
    });
    expect(parseAlertInput({ ticker: 'GTCO', kind: 'price-below', level: 1234 })).toMatchObject({ ok: true, value: { level: '1234' } });
    expect(parseAlertInput({ ticker: 'GTCO', kind: 'price-above', level: '1,250.75' })).toMatchObject({ ok: true, value: { level: '1250.75' } });
    expect(parseAlertInput({ ticker: 'GTCO', kind: 'day-move', percent: '5' })).toMatchObject({ ok: true, value: { percent: '5' } });
    expect(parseAlertInput({ ticker: 'GTCO', kind: 'new-filing' })).toEqual({ ok: true, value: { kind: 'new-filing', ticker: 'GTCO' } });
    expect(parseAlertInput({ ticker: 'GTCO', kind: 'ca-upcoming' })).toMatchObject({ ok: true, value: { daysBefore: 7 } });
    expect(parseAlertInput({ ticker: 'GTCO', kind: 'ca-upcoming', daysBefore: '14' })).toMatchObject({ ok: true, value: { daysBefore: 14 } });
  });

  it('rejects bad input with a friendly message', () => {
    const bad = [
      null,
      { ticker: 'GT CO', kind: 'new-filing' },
      { ticker: 'GTCO', kind: 'realtime' },
      { ticker: 'GTCO', kind: 'price-above' },
      { ticker: 'GTCO', kind: 'price-above', level: '0' },
      { ticker: 'GTCO', kind: 'price-above', level: '-5' },
      { ticker: 'GTCO', kind: 'price-above', level: 'abc' },
      { ticker: 'GTCO', kind: 'price-above', level: '1.23456' },
      { ticker: 'GTCO', kind: 'price-above', level: '1e5' },
      { ticker: 'GTCO', kind: 'day-move', percent: '150' },
      { ticker: 'GTCO', kind: 'day-move', percent: '0' },
      { ticker: 'GTCO', kind: 'ca-upcoming', daysBefore: 0 },
      { ticker: 'GTCO', kind: 'ca-upcoming', daysBefore: 61 },
      { ticker: 'GTCO', kind: 'ca-upcoming', daysBefore: 2.5 },
    ];
    for (const b of bad) {
      const r = parseAlertInput(b);
      expect(r.ok, JSON.stringify(b)).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
    }
  });
});

describe('row mapping', () => {
  it('round-trips every kind and sets only the columns the DB CHECK allows', () => {
    const rules = [
      { kind: 'price-above' as const, ticker: 'GTCO', level: '42.5' },
      { kind: 'price-below' as const, ticker: 'GTCO', level: '40' },
      { kind: 'day-move' as const, ticker: 'GTCO', percent: '5' },
      { kind: 'new-filing' as const, ticker: 'GTCO' },
      { kind: 'ca-upcoming' as const, ticker: 'GTCO', daysBefore: 7 },
    ];
    for (const r of rules) expect(rowToRule(ruleToRow(r))).toEqual(r);
    expect(ruleToRow(rules[3]!)).toEqual({ kind: 'new-filing', ticker: 'GTCO', level: null, percent: null, daysBefore: null });
  });

  it('reads Prisma Decimal-like values without trailing zeros, and drops nonsense rows', () => {
    expect(rowToRule({ kind: 'price-above', ticker: 'GTCO', level: { toString: () => '42.5000' }, percent: null, daysBefore: null })).toEqual({
      kind: 'price-above',
      ticker: 'GTCO',
      level: '42.5',
    });
    expect(rowToRule({ kind: 'price-above', ticker: 'GTCO', level: null, percent: null, daysBefore: null })).toBeNull();
    expect(rowToRule({ kind: 'mystery', ticker: 'GTCO', level: null, percent: null, daysBefore: null })).toBeNull();
  });

  it('treats 42.5 and 42.50 as the same rule (duplicate guard)', () => {
    expect(sameRule({ kind: 'price-above', ticker: 'GTCO', level: '42.5' }, { kind: 'price-above', ticker: 'GTCO', level: '42.50' })).toBe(true);
    expect(sameRule({ kind: 'price-above', ticker: 'GTCO', level: '42.5' }, { kind: 'price-below', ticker: 'GTCO', level: '42.5' })).toBe(false);
  });
});

describe('alertAllowance', () => {
  it('caps free accounts at the active limit and everyone at the hard max', () => {
    expect(alertAllowance(FREE_ALERT_LIMIT - 1, 5, false)).toEqual({ ok: true });
    expect(alertAllowance(FREE_ALERT_LIMIT, 5, false)).toMatchObject({ ok: false, code: 'limit' });
    expect(alertAllowance(FREE_ALERT_LIMIT, 5, true)).toEqual({ ok: true });
    expect(alertAllowance(0, MAX_ALERTS, true)).toMatchObject({ ok: false, code: 'max' });
  });
});

describe('prefs', () => {
  it('validates booleans and defaults missing sections to on', () => {
    expect(parsePrefsInput({ digestEnabled: true, sections: { market: false } })).toEqual({
      ok: true,
      value: {
        digestEnabled: true,
        sections: { watchlist: true, portfolio: true, market: false, filings: true, dates: true },
        showPortfolioValues: false,
      },
    });
    expect(parsePrefsInput({ digestEnabled: 'yes' }).ok).toBe(false);
    expect(parsePrefsInput({ digestEnabled: true, sections: { market: 'no' } }).ok).toBe(false);
    expect(parsePrefsInput({ digestEnabled: true, showPortfolioValues: 1 }).ok).toBe(false);
  });

  it('reads stored sections defensively', () => {
    expect(sectionsFromJson(null)).toEqual({ watchlist: true, portfolio: true, market: true, filings: true, dates: true });
    expect(sectionsFromJson({ dates: false, junk: 1 })).toMatchObject({ dates: false, market: true });
  });
});
