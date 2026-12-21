import { describe, expect, it } from 'vitest';
import { buildCompareGeometry, nearestDateIndex } from './geometry';

const DIMS = { width: 100, height: 100, padding: 0 };

describe('buildCompareGeometry', () => {
  it('keeps 0% in the domain (zeroBaseline) so the baseline is drawable', () => {
    // A line entirely above zero should still leave the 0% baseline visible.
    const g = buildCompareGeometry(2, [{ key: 'A', values: [10, 20] }], DIMS, { zeroBaseline: true });
    expect(g.min).toBe(0);
    expect(g.max).toBe(20);
    expect(g.zeroY).toBe(100); // 0% maps to the bottom of a [0,20] domain
  });

  it('auto-fits to the data with no baseline in the ₦ view', () => {
    // Absolute prices far from zero should not be squashed toward the top.
    const g = buildCompareGeometry(2, [{ key: 'A', values: [400, 450] }], DIMS);
    expect(g.min).toBe(400);
    expect(g.max).toBe(450);
    expect(g.zeroY).toBeNull();
    expect(g.lines[0]!.coords[0]!.y).toBe(100); // 400 at the bottom
    expect(g.lines[0]!.coords[1]!.y).toBe(0); // 450 at the top
  });

  it('shares one domain across all lines', () => {
    const g = buildCompareGeometry(2, [
      { key: 'A', values: [0, 5] },
      { key: 'B', values: [0, -10] },
    ], DIMS, { zeroBaseline: true });
    expect(g.min).toBe(-10);
    expect(g.max).toBe(5);
    // Both lines start at 0% → same starting y.
    expect(g.lines[0]!.coords[0]!.y).toBe(g.lines[1]!.coords[0]!.y);
  });

  it('breaks the path and coords at nulls', () => {
    const g = buildCompareGeometry(3, [{ key: 'A', values: [null, 0, 10] }], DIMS, { zeroBaseline: true });
    const line = g.lines[0]!;
    expect(line.coords[0]).toBeNull();
    expect(line.d.startsWith('M')).toBe(true);
    // First real point (index 1) begins the path with a move command.
    expect(line.d).toContain('M50.00');
  });

  it('applies log scale to a positive ₦ domain', () => {
    // Domain 1..100: log puts the geometric midpoint (10) at the middle.
    const g = buildCompareGeometry(3, [{ key: 'A', values: [1, 10, 100] }], DIMS, { scale: 'log' });
    expect(g.lines[0]!.coords[0]!.y).toBeCloseTo(100, 6); // 1 → bottom
    expect(g.lines[0]!.coords[2]!.y).toBeCloseTo(0, 6); // 100 → top
    expect(g.lines[0]!.coords[1]!.y).toBeCloseTo(50, 6); // 10 → middle
  });

  it('ignores log in the % view (domain includes 0/negatives)', () => {
    const g = buildCompareGeometry(2, [{ key: 'A', values: [0, -10] }], DIMS, {
      zeroBaseline: true,
      scale: 'log',
    });
    // Falls back to linear: 0 at top, -10 at bottom of a [-10,0] domain.
    expect(g.lines[0]!.coords[0]!.y).toBeCloseTo(0, 6);
    expect(g.lines[0]!.coords[1]!.y).toBeCloseTo(100, 6);
  });

  it('spreads x evenly and snaps to the nearest index', () => {
    const g = buildCompareGeometry(3, [{ key: 'A', values: [0, 1, 2] }], DIMS);
    expect(g.xs).toEqual([0, 50, 100]);
    expect(nearestDateIndex(g.xs, 24)).toBe(0);
    expect(nearestDateIndex(g.xs, 26)).toBe(1);
    expect(nearestDateIndex(g.xs, 99)).toBe(2);
  });
});
