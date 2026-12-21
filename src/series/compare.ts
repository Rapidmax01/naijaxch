/**
 * Compare engine — overlay several NGX names on one trend chart (spec §5.4).
 *
 * NGX names span very different ₦ price levels, so a shared price axis lies. We
 * rebase each series to % change from its first point IN THE SELECTED WINDOW
 * (0% at the window start) on a shared union-of-trading-days date axis, with
 * per-ticker forward-fill on days a name didn't trade. This plots
 * adjClose-derived values only (G6 / TS1), stays general information (G2), and
 * never sources a number from the LLM (G1 / TS4). Percent math uses decimal.js,
 * rounded to 2 dp (TS3).
 *
 * Like portfolio.ts, this does NOT adjust prices — it consumes ready adjusted
 * series from the trend engine (layering rule).
 */

import Decimal from 'decimal.js';
import type { Ticker } from '@/data/types';
import type { PriceSeries } from './types';
import { timeframeTradingDays, type Timeframe } from './window';

export interface CompareLine {
  ticker: Ticker;
  /**
   * % change vs the line's first available in-window point, one entry per
   * shared date. `null` before the line has any data (e.g. a later NGX listing).
   */
  pct: (number | null)[];
  /**
   * Absolute adjusted close (₦) per shared date, forward-filled; `null` before
   * the line has any data. Powers the optional absolute-₦ view.
   */
  values: (number | null)[];
  /** % change at the latest in-window point; `null` when the name has no data. */
  changePct: number | null;
  /** Green when the window change ≥ 0. */
  isUp: boolean;
}

export interface CompareSeries {
  /** Shared, ascending date axis (union of the compared names' trading days, windowed). */
  dates: string[];
  /** One rebased line per compared name, in the requested ticker order. */
  lines: CompareLine[];
}

/** adjClose on or before a date (forward-fill); `null` if the series has no such day. */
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
 * Build the rebased, date-aligned compare series for the given tickers.
 *
 * `tickers` order is preserved (it drives stable line colours in the UI).
 * Tickers with no series in the map (or an empty series) are skipped. Returns
 * empty `dates`/`lines` when nothing valid is supplied.
 */
export function buildCompareSeries(
  seriesByTicker: Map<Ticker, PriceSeries>,
  tickers: Ticker[],
  timeframe: Timeframe,
): CompareSeries {
  const present = tickers.filter((t) => {
    const s = seriesByTicker.get(t);
    return s != null && s.points.length > 0;
  });
  if (present.length === 0) return { dates: [], lines: [] };

  // Shared axis: the union of every compared name's trading days, then windowed
  // to the trailing N days of that axis (so all lines share one x-scale).
  const allDates = new Set<string>();
  for (const t of present) {
    for (const p of seriesByTicker.get(t)!.points) allDates.add(p.date);
  }
  const sorted = [...allDates].sort((a, b) => a.localeCompare(b));
  const n = timeframeTradingDays(timeframe);
  const dates = n == null || sorted.length <= n ? sorted : sorted.slice(-n);

  const lines: CompareLine[] = present.map((ticker) => {
    const fill = forwardFill(seriesByTicker.get(ticker)!);
    const filled = dates.map((d) => fill(d)); // (Decimal | null)[] aligned to dates
    const values = filled.map((v) => (v == null ? null : v.toDecimalPlaces(2).toNumber()));
    const base = filled.find((v) => v != null) ?? null;

    if (base == null || base.isZero()) {
      return { ticker, pct: dates.map(() => null), values, changePct: null, isUp: false };
    }

    const pct = filled.map((v) =>
      v == null ? null : v.div(base).minus(1).times(100).toDecimalPlaces(2).toNumber(),
    );

    let changePct: number | null = null;
    for (let i = pct.length - 1; i >= 0; i--) {
      if (pct[i] != null) {
        changePct = pct[i]!;
        break;
      }
    }

    return { ticker, pct, values, changePct, isUp: changePct != null && changePct >= 0 };
  });

  return { dates, lines };
}
