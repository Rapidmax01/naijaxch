import { describe, expect, it } from 'vitest';
import { describeRule } from './alertCopy';

describe('describeRule', () => {
  it('describes each alert factually', () => {
    expect(describeRule({ kind: 'price-above', ticker: 'GTCO', level: '1250.5' })).toBe('Closes above ₦1,250.50');
    expect(describeRule({ kind: 'price-below', ticker: 'GTCO', level: '40' })).toBe('Closes below ₦40.00');
    expect(describeRule({ kind: 'day-move', ticker: 'GTCO', percent: '5' })).toBe('Moves ±5% or more in a day');
    expect(describeRule({ kind: 'new-filing', ticker: 'GTCO' })).toBe('Publishes a new filing');
    expect(describeRule({ kind: 'ca-upcoming', ticker: 'GTCO', daysBefore: 1 })).toBe('Bonus, split or rights ex-date within 1 day');
  });
});
