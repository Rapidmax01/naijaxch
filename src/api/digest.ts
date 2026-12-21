/**
 * Daily close digest (proposal 0011) — gathers ALREADY-COMPUTED values from the
 * series/rules/movers services into one model per recipient. No figure is
 * invented here: day/YTD changes use the same adjusted series (G6) and decimal
 * math as the site (G1), on EOD data only (G3). No AI anywhere in this path.
 *
 * `buildDigest` is pure (fixture-tested); `getDigest` only fetches inputs.
 * Returns null when there is nothing to send — including when there is no
 * market data for the trading date (weekend, public holiday, failed ingest):
 * we send nothing rather than stale numbers.
 */

import Decimal from 'decimal.js';
import { dataStore } from '@/data';
import type { Company, CorporateAction, Disclosure, Ticker } from '@/data/types';
import type { PriceSeries } from '@/series/types';
import { buildEqualWeightIndex } from '@/series/benchmark';
import { buildPortfolioSeries, type Holding } from '@/series/portfolio';
import { addDays, daysBetween, evaluateAlerts, isNewFiling, type Alert, type DayClose, type FiredAlert } from '@/rules/alerts';
import { usingSampleData } from '@/config/license';
import { buildCompanyMove, changeOverDays, mostActive, topGainers, topLosers, type CompanyMove, type Mover } from './movers';
import { getAdjustedSeries } from './series';

export interface DigestSections {
  watchlist: boolean;
  portfolio: boolean;
  market: boolean;
  filings: boolean;
  dates: boolean;
}

export interface DigestPrefs {
  sections: DigestSections;
  /** Show ₦ portfolio values in email (D-D) — off by default; % only. */
  showPortfolioValues: boolean;
}

export const DEFAULT_DIGEST_PREFS: DigestPrefs = {
  sections: { watchlist: true, portfolio: true, market: true, filings: true, dates: true },
  showPortfolioValues: false,
};

/** What we know about one recipient. No email address here — the sender adds it. */
export interface DigestRecipient {
  watchlist: Ticker[];
  holdings: Holding[];
  alerts: Alert[];
  prefs: DigestPrefs;
}

export interface DigestInputs {
  tradingDate: string;
  companies: Map<Ticker, Company>;
  /** Full adjusted series for covered names (truncated to tradingDate here). */
  series: Map<Ticker, PriceSeries>;
  disclosures: Map<Ticker, Disclosure[]>;
  corporateActions: Map<Ticker, CorporateAction[]>;
  sampleData: boolean;
}

export interface WatchRow {
  ticker: Ticker;
  name: string;
  close: number;
  /** Day % change; null when it didn't trade on the trading date. */
  changePct: number | null;
}

export interface DigestModel {
  tradingDate: string;
  sampleData: boolean;
  names: Record<Ticker, string>;
  watchlist?: { rows: WatchRow[]; up: number; down: number; flat: number; avgPct: number | null };
  portfolio?: { holdings: number; dayPct: number | null; ytdPct: number | null; value?: number; dayChange?: number };
  market?: { gainers: Mover[]; losers: Mover[]; mostActive: Mover[]; benchmarkDayPct: number | null };
  filings?: (Disclosure & { name: string })[];
  upcoming?: (CorporateAction & { name: string; daysUntil: number })[];
  alerts: FiredAlert[];
}

/** How far ahead "upcoming dates" looks (calendar days). */
export const UPCOMING_DAYS = 7;

function truncate(series: PriceSeries, date: string): PriceSeries {
  const idx = series.points.findIndex((p) => p.date > date);
  return idx === -1 ? series : { ticker: series.ticker, points: series.points.slice(0, idx) };
}

function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

/** Equal-weight average of the given % changes, 2 dp. */
function averagePct(values: number[]): number | null {
  if (values.length === 0) return null;
  return values
    .reduce((acc, v) => acc.plus(v), new Decimal(0))
    .div(values.length)
    .toDecimalPlaces(2)
    .toNumber();
}

export function buildDigest(recipient: DigestRecipient, inputs: DigestInputs): DigestModel | null {
  const { tradingDate, companies } = inputs;
  const { sections } = recipient.prefs;

  // Truncate every series to the trading date; bail if nobody traded that day.
  const series = new Map<Ticker, PriceSeries>();
  let hasDay = false;
  let previousTradingDate: string | null = null;
  for (const [t, s] of inputs.series) {
    const cut = truncate(s, tradingDate);
    if (cut.points.length === 0) continue;
    series.set(t, cut);
    const last = cut.points.at(-1)!;
    const prior = last.date === tradingDate ? cut.points.at(-2) : last;
    if (last.date === tradingDate) hasDay = true;
    if (prior && prior.date < tradingDate && (previousTradingDate == null || prior.date > previousTradingDate)) {
      previousTradingDate = prior.date;
    }
  }
  if (!hasDay) return null;

  const nameOf = (t: Ticker) => companies.get(t)?.name ?? t;
  const tradedToday = (t: Ticker) => series.get(t)?.points.at(-1)?.date === tradingDate;
  const watch = uniq(recipient.watchlist).filter((t) => companies.has(t));
  const held = uniq(recipient.holdings.filter((h) => h.quantity > 0).map((h) => h.ticker)).filter((t) => companies.has(t));
  const followed = uniq([...watch, ...held]);

  const model: DigestModel = { tradingDate, sampleData: inputs.sampleData, names: {}, alerts: [] };

  // --- Watchlist
  if (sections.watchlist && watch.length > 0) {
    const rows: WatchRow[] = [];
    for (const t of watch) {
      const s = series.get(t);
      const last = s?.points.at(-1);
      if (!s || !last) continue;
      rows.push({ ticker: t, name: nameOf(t), close: last.adjClose, changePct: tradedToday(t) ? changeOverDays(s, 1) : null });
    }
    rows.sort((a, b) => {
      if (a.changePct == null) return b.changePct == null ? 0 : 1;
      if (b.changePct == null) return -1;
      return Math.abs(b.changePct) - Math.abs(a.changePct);
    });
    const pcts = rows.map((r) => r.changePct).filter((p): p is number => p != null);
    if (rows.length > 0) {
      model.watchlist = {
        rows,
        up: pcts.filter((p) => p > 0).length,
        down: pcts.filter((p) => p < 0).length,
        flat: pcts.filter((p) => p === 0).length,
        avgPct: averagePct(pcts),
      };
    }
  }

  // --- Portfolio (% by default; ₦ only if opted in — D-D)
  if (sections.portfolio && held.length > 0) {
    const holdings = recipient.holdings.filter((h) => h.quantity > 0 && companies.has(h.ticker));
    const ps = buildPortfolioSeries(holdings, series);
    const last = ps.points.at(-1);
    if (last) {
      const dayPct = last.date === tradingDate ? changeOverDays(ps, 1) : null;
      const yearStart = `${tradingDate.slice(0, 4)}-01-01`;
      const base = [...ps.points].reverse().find((p) => p.date < yearStart);
      const ytdPct =
        base && !new Decimal(base.adjClose).isZero()
          ? new Decimal(last.adjClose).div(base.adjClose).minus(1).times(100).toDecimalPlaces(2).toNumber()
          : null;
      model.portfolio = { holdings: holdings.length, dayPct, ytdPct };
      if (recipient.prefs.showPortfolioValues) {
        model.portfolio.value = new Decimal(last.adjClose).toDecimalPlaces(2).toNumber();
        const prev = ps.points.at(-2);
        if (prev && dayPct != null) {
          model.portfolio.dayChange = new Decimal(last.adjClose).minus(prev.adjClose).toDecimalPlaces(2).toNumber();
        }
      }
    }
  }

  // --- Market (reuses the homepage movers logic)
  if (sections.market) {
    const moves: CompanyMove[] = [];
    for (const [t, s] of series) {
      const c = companies.get(t);
      if (!c || !tradedToday(t)) continue;
      const m = buildCompanyMove(c, s);
      if (m) moves.push(m);
    }
    const bench = buildEqualWeightIndex(series);
    model.market = {
      gainers: topGainers(moves, 'day', 3),
      losers: topLosers(moves, 'day', 3),
      mostActive: mostActive(moves, 'day', 3),
      benchmarkDayPct: bench.points.at(-1)?.date === tradingDate ? changeOverDays(bench, 1) : null,
    };
  }

  // --- New filings for followed names
  if (sections.filings && followed.length > 0) {
    const filings = followed
      .flatMap((t) => (inputs.disclosures.get(t) ?? []).map((d) => ({ ...d, name: nameOf(t) })))
      .filter((d) => isNewFiling(d, tradingDate, previousTradingDate))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    if (filings.length > 0) model.filings = filings;
  }

  // --- Upcoming corporate-action dates (next UPCOMING_DAYS calendar days)
  if (sections.dates && followed.length > 0) {
    const horizon = addDays(tradingDate, UPCOMING_DAYS);
    const upcoming = followed
      .flatMap((t) => inputs.corporateActions.get(t) ?? [])
      .filter((a) => a.exDate > tradingDate && a.exDate <= horizon)
      .map((a) => ({
        ...a,
        name: nameOf(a.ticker),
        daysUntil: daysBetween(tradingDate, a.exDate),
      }))
      .sort((a, b) => a.exDate.localeCompare(b.exDate));
    if (upcoming.length > 0) model.upcoming = upcoming;
  }

  // --- Alerts (bundled into the digest, never one email each)
  const closes = new Map<Ticker, DayClose>();
  for (const a of recipient.alerts) {
    const t = a.rule.ticker;
    const s = series.get(t);
    if (!s || !tradedToday(t) || closes.has(t)) continue;
    const pts = s.points;
    closes.set(t, { close: pts.at(-1)!.adjClose, prevClose: pts.at(-2)?.adjClose ?? null });
  }
  model.alerts = evaluateAlerts(recipient.alerts, {
    tradingDate,
    previousTradingDate,
    closes,
    disclosures: inputs.disclosures,
    corporateActions: inputs.corporateActions,
  });

  const nothingToSay =
    !model.watchlist && !model.portfolio && !model.market && !model.filings && !model.upcoming && model.alerts.length === 0;
  if (nothingToSay) return null;

  const mentioned = new Set<Ticker>([
    ...followed,
    ...model.alerts.map((a) => a.ticker),
    ...(model.market ? [...model.market.gainers, ...model.market.losers, ...model.market.mostActive].map((m) => m.ticker) : []),
  ]);
  for (const t of mentioned) model.names[t] = nameOf(t);
  return model;
}

/** Market-wide inputs for one trading day, shared by every recipient. */
export type DigestMarket = Omit<DigestInputs, 'sampleData'> & { sampleData: boolean };

/**
 * Load everything a digest needs from the source of truth ONCE (all covered
 * names' adjusted series, disclosures and corporate actions). The daily job
 * reuses it for every recipient; `tradingDate` defaults to the latest day in
 * the data. Returns null when there is no data at all.
 */
export async function loadDigestMarket(opts: { tradingDate?: string } = {}): Promise<DigestMarket | null> {
  const companyList = await dataStore.listCompanies();
  const companies = new Map(companyList.map((c) => [c.ticker, c]));
  const series = new Map<Ticker, PriceSeries>();
  const disclosures = new Map<Ticker, Disclosure[]>();
  const corporateActions = new Map<Ticker, CorporateAction[]>();
  await Promise.all(
    companyList.map(async (c) => {
      const [s, d, a] = await Promise.all([
        getAdjustedSeries(c.ticker),
        dataStore.getDisclosures(c.ticker),
        dataStore.getCorporateActions(c.ticker),
      ]);
      if (s && s.points.length > 0) series.set(c.ticker, s);
      disclosures.set(c.ticker, d);
      corporateActions.set(c.ticker, a);
    }),
  );

  let tradingDate = opts.tradingDate;
  if (!tradingDate) {
    for (const s of series.values()) {
      const last = s.points.at(-1)!.date;
      if (!tradingDate || last > tradingDate) tradingDate = last;
    }
  }
  if (!tradingDate) return null;
  return { tradingDate, companies, series, disclosures, corporateActions, sampleData: usingSampleData() };
}

/** Build one recipient's digest (loads market data; use loadDigestMarket + buildDigest for many). */
export async function getDigest(
  recipient: DigestRecipient,
  opts: { tradingDate?: string } = {},
): Promise<DigestModel | null> {
  const market = await loadDigestMarket(opts);
  return market ? buildDigest(recipient, market) : null;
}
