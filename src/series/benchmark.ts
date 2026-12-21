/**
 * Synthetic equal-weight benchmark ("NGX sample average").
 *
 * NaijaXch cannot show the official NGX All-Share Index without a distribution
 * licence (G3 — same class as a real-time feed). So for a "beating the market?"
 * overlay we compute our OWN equal-weight composite from the adjusted series we
 * already cover: rebase each name to 1.0 at a common start date, average across
 * names, express as an index level (base 100). It is a general-information
 * composite of covered names — NOT the licensed ASI — and must be labelled as
 * such in the UI.
 *
 * Deterministic, decimal math, built from adjClose only (G1 / G6). Like
 * portfolio.ts it consumes ready adjusted series; it never adjusts.
 */

import Decimal from 'decimal.js';
import type { Ticker } from '@/data/types';
import type { PriceSeries } from './types';

/** Reserved pseudo-ticker for the synthetic benchmark line. */
export const BENCHMARK_TICKER = 'NGX:AVG';

/** Display name — must make the synthetic, non-official nature explicit (G3). */
export const BENCHMARK_LABEL = 'NGX sample avg';

const INDEX_BASE = 100;

/** adjClose on or before a date (forward-fill); null if the series has no such day. */
function forwardFill(series: PriceSeries) {
  const pts = series.points; // ascending by date
  return (date: string): Decimal | null => {
    let value: Decimal | null = null;
    for (const p of pts) {
      if (p.date <= date) value = new Decimal(p.adjClose);
      else break;
    }
    return value;
  };
}

/**
 * Build the equal-weight index series from a set of constituents. Each name is
 * rebased to 1.0 at the common start (the latest first-date across constituents,
 * so every name has data), averaged equally, and scaled to base 100. Returns an
 * empty series if there are no usable constituents.
 */
export function buildEqualWeightIndex(seriesByTicker: Map<Ticker, PriceSeries>): PriceSeries {
  const empty: PriceSeries = { ticker: BENCHMARK_TICKER, points: [] };

  const constituents = [...seriesByTicker.values()].filter((s) => s.points.length > 0);
  if (constituents.length === 0) return empty;

  const lookups = constituents.map((s) => forwardFill(s));
  const startDate = constituents
    .map((s) => s.points[0]!.date)
    .reduce((max, d) => (d > max ? d : max));

  const allDates = new Set<string>();
  for (const s of constituents) for (const p of s.points) allDates.add(p.date);
  const dates = [...allDates].filter((d) => d >= startDate).sort((a, b) => a.localeCompare(b));

  // Base price per constituent at the common start (all defined by construction).
  const bases = lookups.map((ff) => ff(startDate));

  const points = dates.map((date) => {
    let sum = new Decimal(0);
    let n = 0;
    lookups.forEach((ff, i) => {
      const base = bases[i];
      const price = ff(date);
      if (base && !base.isZero() && price != null) {
        sum = sum.plus(price.div(base));
        n += 1;
      }
    });
    const level = n === 0 ? INDEX_BASE : sum.div(n).times(INDEX_BASE).toDecimalPlaces(2).toNumber();
    return {
      ticker: BENCHMARK_TICKER,
      date,
      close: level,
      adjClose: level,
      adjOpen: level,
      adjHigh: level,
      adjLow: level,
      volume: 0,
      adjFactor: 1,
    };
  });

  return { ticker: BENCHMARK_TICKER, points };
}
