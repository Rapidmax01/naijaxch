/**
 * Market-movers service — homepage attention surface.
 *
 * Top gainers / losers / most-active across covered NGX names, from the
 * corporate-action-adjusted EOD series (G6 / TS1). Every figure is computed
 * deterministically here (G1) — this is general information (movers are facts,
 * not recommendations — G2), on delayed / end-of-day data (G3). Percent math in
 * decimal.js, rounded 2 dp (TS3).
 */

import Decimal from 'decimal.js';
import { dataStore } from '@/data';
import { getAdjustedSeries } from './series';
import type { PriceSeries } from '@/series/types';
import type { SampleCompany } from '@/data';

export type MoverWindow = 'day' | 'week' | 'month';

/** Trailing trading-day span per window (EOD daily). */
const WINDOW_DAYS: Record<MoverWindow, number> = { day: 1, week: 5, month: 22 };

export interface Mover {
  ticker: string;
  name: string;
  sector: string;
  /** Latest adjusted close (₦). */
  price: number;
  /** Signed % change over the selected window (already rounded). */
  changePct: number;
  /** Latest daily volume (shares). */
  volume: number;
}

export interface CompanyMove {
  ticker: string;
  name: string;
  sector: string;
  price: number;
  volume: number;
  changePct: Record<MoverWindow, number | null>;
}

export interface MarketMovers {
  gainers: Record<MoverWindow, Mover[]>;
  losers: Record<MoverWindow, Mover[]>;
  /** Most active by latest volume (window-independent). */
  mostActive: Mover[];
  /** Latest trading day represented (ISO), or null when there's no data. */
  asOf: string | null;
}

/** % change of the latest close vs the close `n` trading days earlier. */
export function changeOverDays(series: PriceSeries, n: number): number | null {
  const pts = series.points;
  if (pts.length <= n) return null;
  const latest = new Decimal(pts[pts.length - 1]!.adjClose);
  const prior = new Decimal(pts[pts.length - 1 - n]!.adjClose);
  if (prior.isZero()) return null;
  return latest.div(prior).minus(1).times(100).toDecimalPlaces(2).toNumber();
}

/** Assemble one company's move summary; null when the series has no data. */
export function buildCompanyMove(company: SampleCompany, series: PriceSeries): CompanyMove | null {
  const last = series.points.at(-1);
  if (!last) return null;
  return {
    ticker: company.ticker,
    name: company.name,
    sector: company.sector,
    price: last.adjClose,
    volume: last.volume,
    changePct: {
      day: changeOverDays(series, WINDOW_DAYS.day),
      week: changeOverDays(series, WINDOW_DAYS.week),
      month: changeOverDays(series, WINDOW_DAYS.month),
    },
  };
}

function toMover(m: CompanyMove, changePct: number): Mover {
  return {
    ticker: m.ticker,
    name: m.name,
    sector: m.sector,
    price: m.price,
    changePct,
    volume: m.volume,
  };
}

/** Top `limit` names by window change, descending (gainers) — positive only. */
export function topGainers(moves: CompanyMove[], window: MoverWindow, limit: number): Mover[] {
  return moves
    .filter((m) => m.changePct[window] != null && m.changePct[window]! > 0)
    .sort((a, b) => b.changePct[window]! - a.changePct[window]!)
    .slice(0, limit)
    .map((m) => toMover(m, m.changePct[window]!));
}

/** Bottom `limit` names by window change, ascending (losers) — negative only. */
export function topLosers(moves: CompanyMove[], window: MoverWindow, limit: number): Mover[] {
  return moves
    .filter((m) => m.changePct[window] != null && m.changePct[window]! < 0)
    .sort((a, b) => a.changePct[window]! - b.changePct[window]!)
    .slice(0, limit)
    .map((m) => toMover(m, m.changePct[window]!));
}

/** Top `limit` names by latest volume, descending; change shown for `window`. */
export function mostActive(moves: CompanyMove[], window: MoverWindow, limit: number): Mover[] {
  return [...moves]
    .sort((a, b) => b.volume - a.volume)
    .slice(0, limit)
    .map((m) => toMover(m, m.changePct[window] ?? 0));
}

/** Build the full movers payload across all covered companies. */
export async function getMarketMovers(limit = 5): Promise<MarketMovers> {
  const companies = await dataStore.listCompanies();

  const moves: CompanyMove[] = [];
  let asOf: string | null = null;
  await Promise.all(
    companies.map(async (c) => {
      const series = await getAdjustedSeries(c.ticker);
      const move = series ? buildCompanyMove(c, series) : null;
      if (!move || !series) return;
      moves.push(move);
      const lastDate = series.points.at(-1)!.date;
      if (asOf == null || lastDate > asOf) asOf = lastDate; // latest date across names
    }),
  );

  const windows: MoverWindow[] = ['day', 'week', 'month'];
  const gainers = {} as Record<MoverWindow, Mover[]>;
  const losers = {} as Record<MoverWindow, Mover[]>;
  for (const w of windows) {
    gainers[w] = topGainers(moves, w, limit);
    losers[w] = topLosers(moves, w, limit);
  }

  return { gainers, losers, mostActive: mostActive(moves, 'day', limit), asOf };
}
