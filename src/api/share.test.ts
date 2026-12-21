import { describe, expect, it } from 'vitest';
import { getCompareShareData, getStockShareData, sparklinePath } from './share';

describe('sparklinePath', () => {
  it('maps rising values to a path (min bottom, max top)', () => {
    const d = sparklinePath([0, 10], 100, 100);
    expect(d.startsWith('M')).toBe(true);
    // First point is the min (bottom, larger y), last is the max (top, smaller y).
    const [first, last] = d.split(' ');
    const y0 = Number(first!.split(',')[1]);
    const y1 = Number(last!.split(',')[1]);
    expect(y1).toBeLessThan(y0);
  });

  it('breaks the path at nulls (later-listing line)', () => {
    const d = sparklinePath([null, 0, 5], 100, 100);
    expect(d.split('M')).toHaveLength(2); // exactly one move command (after the null)
  });

  it('shares a domain when provided', () => {
    const a = sparklinePath([0, 5], 100, 100, { min: -10, max: 10 });
    const b = sparklinePath([0, 5], 100, 100); // auto-domain 0..5
    expect(a).not.toBe(b); // shared domain places points differently
  });

  it('returns empty for all-null input', () => {
    expect(sparklinePath([null, null])).toBe('');
  });
});

describe('getStockShareData', () => {
  it('assembles a card for a known sample name (computed figures, G1)', async () => {
    const card = await getStockShareData('GTCO');
    expect(card).not.toBeNull();
    expect(card!.ticker).toBe('GTCO');
    expect(card!.priceText).toContain('NGN'); // ₦ spelled out for the OG font
    expect(card!.changeText).toMatch(/%/);
    expect(card!.spark.startsWith('M')).toBe(true);
  });

  it('returns null for an unknown ticker', async () => {
    expect(await getStockShareData('NOTREAL')).toBeNull();
  });
});

describe('getCompareShareData', () => {
  it('preserves order and colours lines for each symbol', async () => {
    const card = await getCompareShareData(['GTCO', 'ZENITHBANK']);
    expect(card).not.toBeNull();
    expect(card!.lines.map((l) => l.ticker)).toEqual(['GTCO', 'ZENITHBANK']);
    expect(card!.lines[0]!.color).not.toBe(card!.lines[1]!.color);
    expect(card!.lines[0]!.changeText).toMatch(/%/);
  });

  it('returns null when no symbol resolves', async () => {
    expect(await getCompareShareData(['NOTREAL'])).toBeNull();
  });
});
