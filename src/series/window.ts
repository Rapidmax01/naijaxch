/**
 * Windowing + window statistics for the trend chart (spec §5.4, TS).
 *
 * Timeframes are counts of trading days (NGX trades ~252 days/year). Stats are
 * computed in decimal.js and rounded for display (₦ 2 dp, % 2 dp — TS3).
 */

import Decimal from 'decimal.js';
import type { PriceSeries } from './types';

export type Timeframe = '1M' | '3M' | '6M' | '1Y' | '5Y' | 'MAX';

export const TIMEFRAMES: readonly Timeframe[] = ['1M', '3M', '6M', '1Y', '5Y', 'MAX'] as const;

export const DEFAULT_TIMEFRAME: Timeframe = '1Y';

/** Approximate trading-day counts per window; `null` = entire series. */
const TIMEFRAME_DAYS: Record<Timeframe, number | null> = {
  '1M': 22,
  '3M': 66,
  '6M': 132,
  '1Y': 252,
  '5Y': 1260,
  MAX: null,
};

/** Trailing trading-day count for a timeframe; `null` = entire series (MAX). */
export function timeframeTradingDays(timeframe: Timeframe): number | null {
  return TIMEFRAME_DAYS[timeframe];
}

/** Slice the trailing window for a timeframe. Returns the whole series for MAX. */
export function windowSeries(series: PriceSeries, timeframe: Timeframe): PriceSeries {
  const n = TIMEFRAME_DAYS[timeframe];
  if (n == null || series.points.length <= n) return series;
  return { ticker: series.ticker, points: series.points.slice(-n) };
}

export interface WindowStats {
  /** Latest adjusted close in the window. */
  latest: number;
  /** First adjusted close in the window (the reference price). */
  first: number;
  /** Net change over the window in Naira, rounded 2 dp. */
  changeAbs: number;
  /** Net change over the window in %, rounded 2 dp. */
  changePct: number;
  /** Green when net change ≥ 0, else red. */
  isUp: boolean;
  /** Lowest window adjClose volume hint sum is available via `lowVolume`. */
  lowVolume: boolean;
  /** Mean daily volume over the window (rounded to a whole number of shares). */
  avgVolume: number;
}

/** Trading days in a 52-week lookback. */
const FIFTY_TWO_WEEK_DAYS = 252;

export interface FiftyTwoWeekStats {
  /** Highest adjusted high over the trailing 52 weeks (₦, 2 dp). */
  high: number;
  /** Lowest adjusted low over the trailing 52 weeks (₦, 2 dp). */
  low: number;
  /** How far the latest close sits below the 52-week high (%, ≥ 0). */
  pctBelowHigh: number;
  /** How far the latest close sits above the 52-week low (%, ≥ 0). */
  pctAboveLow: number;
}

/**
 * 52-week high/low over the trailing ~252 trading days and where the latest
 * close sits within that range. Computed from the adjusted series (G6 / TS1),
 * decimal math, rounded (TS3). Independent of the chart's selected timeframe.
 */
export function fiftyTwoWeekStats(series: PriceSeries): FiftyTwoWeekStats | null {
  const pts = series.points;
  if (pts.length === 0) return null;

  const window = pts.slice(-FIFTY_TWO_WEEK_DAYS);
  let high = -Infinity;
  let low = Infinity;
  for (const p of window) {
    if (p.adjHigh > high) high = p.adjHigh;
    if (p.adjLow < low) low = p.adjLow;
  }

  const latest = new Decimal(pts[pts.length - 1]!.adjClose);
  const h = new Decimal(high);
  const l = new Decimal(low);

  return {
    high: h.toDecimalPlaces(2).toNumber(),
    low: l.toDecimalPlaces(2).toNumber(),
    pctBelowHigh: h.isZero() ? 0 : h.minus(latest).div(h).times(100).toDecimalPlaces(2).toNumber(),
    pctAboveLow: l.isZero() ? 0 : latest.minus(l).div(l).times(100).toDecimalPlaces(2).toNumber(),
  };
}

/** Heuristic threshold (sum of window volume) below which we hint "thinly traded". */
const THIN_VOLUME_THRESHOLD = 1000;

/**
 * Stats vs the window's first point. Pass `atIndex` to compute against an
 * arbitrary point in the window (used by scrub — change recomputed vs window
 * start, per spec).
 */
export function windowStats(series: PriceSeries, atIndex?: number): WindowStats | null {
  const pts = series.points;
  if (pts.length === 0) return null;

  const idx = atIndex == null ? pts.length - 1 : Math.max(0, Math.min(atIndex, pts.length - 1));
  const first = new Decimal(pts[0]!.adjClose);
  const current = new Decimal(pts[idx]!.adjClose);

  const changeAbs = current.minus(first);
  const changePct = first.isZero() ? new Decimal(0) : changeAbs.div(first).times(100);
  const totalVolume = pts.reduce((acc, p) => acc + p.volume, 0);

  return {
    latest: current.toDecimalPlaces(2).toNumber(),
    first: first.toDecimalPlaces(2).toNumber(),
    changeAbs: changeAbs.toDecimalPlaces(2).toNumber(),
    changePct: changePct.toDecimalPlaces(2).toNumber(),
    isUp: changeAbs.greaterThanOrEqualTo(0),
    lowVolume: totalVolume < THIN_VOLUME_THRESHOLD,
    avgVolume: Math.round(totalVolume / pts.length),
  };
}
