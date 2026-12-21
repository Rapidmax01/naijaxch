/**
 * Alert evaluation (proposal 0011) — pure, deterministic rules.
 *
 * Alerts are user-defined and evaluated ONCE per trading day on the EOD close
 * (G3 / TS2 — never intraday). Every figure is computed here with decimal.js
 * (G1); the email only narrates the facts returned. Wording elsewhere frames a
 * fired alert as "your alert level", never as advice (G2).
 *
 * Prices: the closes passed in are the adjusted EOD series' adjClose (the same
 * figure the site shows), so a corporate-action ex-date never fires a fake
 * "price-below" alert.
 */

import Decimal from 'decimal.js';
import type { CorporateAction, Disclosure, Ticker } from '@/data/types';

export type AlertRule =
  | { kind: 'price-above'; ticker: Ticker; /** ₦ level as a decimal string */ level: string }
  | { kind: 'price-below'; ticker: Ticker; level: string }
  | { kind: 'day-move'; ticker: Ticker; /** absolute % threshold, decimal string, e.g. "5" */ percent: string }
  | { kind: 'new-filing'; ticker: Ticker }
  | { kind: 'ca-upcoming'; ticker: Ticker; /** calendar days before the ex-date */ daysBefore: number };

export interface Alert {
  id: string;
  rule: AlertRule;
  active: boolean;
  /** Trading date this alert last fired (ISO), if ever. */
  lastFiredOn?: string;
}

/** One ticker's close on the evaluated trading day, plus the previous close. */
export interface DayClose {
  close: number;
  prevClose: number | null;
}

export interface AlertContext {
  /** The trading day being evaluated (ISO YYYY-MM-DD). */
  tradingDate: string;
  /** The previous trading day, or null when unknown (first day of data). */
  previousTradingDate: string | null;
  /** Closes for tickers that TRADED on tradingDate (absent = no trade → no price alert). */
  closes: Map<Ticker, DayClose>;
  disclosures: Map<Ticker, Disclosure[]>;
  corporateActions: Map<Ticker, CorporateAction[]>;
}

export type FiredAlert =
  | {
      alertId: string;
      kind: 'price-above' | 'price-below';
      ticker: Ticker;
      level: string;
      close: number;
      prevClose: number;
    }
  | { alertId: string; kind: 'day-move'; ticker: Ticker; threshold: string; changePct: number; close: number }
  | { alertId: string; kind: 'new-filing'; ticker: Ticker; filing: Disclosure }
  | { alertId: string; kind: 'ca-upcoming'; ticker: Ticker; action: CorporateAction; daysUntil: number };

/** Parse a positive decimal string; null when invalid (bad alerts never fire). */
function positiveDecimal(s: string): Decimal | null {
  try {
    const d = new Decimal(s);
    return d.isFinite() && d.gt(0) ? d : null;
  } catch {
    return null;
  }
}

/** Whole calendar days from `from` to `to` (ISO dates); positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** Shift an ISO date by `days` calendar days. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Signed day % change, rounded 2 dp (TS3); null when prev is missing/zero. */
export function dayChangePct(prevClose: number | null, close: number): number | null {
  if (prevClose == null) return null;
  const prev = new Decimal(prevClose);
  if (prev.isZero()) return null;
  return new Decimal(close).div(prev).minus(1).times(100).toDecimalPlaces(2).toNumber();
}

/** True when a filing was published after the previous trading day, up to and including today. */
export function isNewFiling(d: Disclosure, tradingDate: string, previousTradingDate: string | null): boolean {
  const day = d.publishedAt.slice(0, 10);
  const after = previousTradingDate ?? addDays(tradingDate, -1);
  return day > after && day <= tradingDate;
}

function evaluateOne(alert: Alert, ctx: AlertContext): FiredAlert[] {
  if (!alert.active) return [];
  if (alert.lastFiredOn === ctx.tradingDate) return []; // idempotent re-run
  const { rule } = alert;

  switch (rule.kind) {
    case 'price-above':
    case 'price-below': {
      const dc = ctx.closes.get(rule.ticker);
      const level = positiveDecimal(rule.level);
      if (!dc || dc.prevClose == null || !level) return [];
      // Compare the DISPLAYED (2 dp, TS3) closes so the email never reads
      // "closed at ₦38.95, above your level of ₦38.95".
      const prev = new Decimal(dc.prevClose).toDecimalPlaces(2);
      const close = new Decimal(dc.close).toDecimalPlaces(2);
      // Fire on the CROSSING only — not every day the price stays beyond the level.
      const crossed =
        rule.kind === 'price-above'
          ? prev.lte(level) && close.gt(level)
          : prev.gte(level) && close.lt(level);
      return crossed
        ? [{ alertId: alert.id, kind: rule.kind, ticker: rule.ticker, level: rule.level, close: close.toNumber(), prevClose: prev.toNumber() }]
        : [];
    }

    case 'day-move': {
      const dc = ctx.closes.get(rule.ticker);
      const threshold = positiveDecimal(rule.percent);
      if (!dc || !threshold) return [];
      const pct = dayChangePct(dc.prevClose, dc.close);
      if (pct == null || new Decimal(pct).abs().lt(threshold)) return [];
      return [{ alertId: alert.id, kind: 'day-move', ticker: rule.ticker, threshold: rule.percent, changePct: pct, close: dc.close }];
    }

    case 'new-filing': {
      const filings = ctx.disclosures.get(rule.ticker) ?? [];
      return filings
        .filter((f) => isNewFiling(f, ctx.tradingDate, ctx.previousTradingDate))
        .map((filing) => ({ alertId: alert.id, kind: 'new-filing' as const, ticker: rule.ticker, filing }));
    }

    case 'ca-upcoming': {
      if (!Number.isInteger(rule.daysBefore) || rule.daysBefore < 0) return [];
      const actions = ctx.corporateActions.get(rule.ticker) ?? [];
      const fired: FiredAlert[] = [];
      for (const action of actions) {
        const daysUntil = daysBetween(ctx.tradingDate, action.exDate);
        if (daysUntil <= 0 || daysUntil > rule.daysBefore) continue;
        // Once per action: skip if it already fired inside this action's window.
        const windowStart = addDays(action.exDate, -rule.daysBefore);
        if (alert.lastFiredOn && alert.lastFiredOn >= windowStart) continue;
        fired.push({ alertId: alert.id, kind: 'ca-upcoming', ticker: rule.ticker, action, daysUntil });
      }
      return fired;
    }
  }
}

/** Evaluate every alert against one trading day's facts. */
export function evaluateAlerts(alerts: Alert[], ctx: AlertContext): FiredAlert[] {
  return alerts.flatMap((a) => evaluateOne(a, ctx));
}
