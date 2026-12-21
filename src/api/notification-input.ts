/**
 * Notification input validation + row mapping (proposal 0011) — pure, tested.
 *
 * Everything a user submits for digest settings or alerts passes through here
 * before it reaches the database. Money/percent values stay decimal strings
 * (never float, CLAUDE.md conventions). The DB CHECK constraint is the second
 * line of defence; this is the first, with friendly error messages.
 */

import Decimal from 'decimal.js';
import type { AlertRule } from '@/rules/alerts';
import type { DigestSections } from './digest';

export const ALERT_KINDS = ['price-above', 'price-below', 'day-move', 'new-filing', 'ca-upcoming'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** Active alerts on the free tier (D-G suggestion; Premium is unlimited up to MAX_ALERTS). */
export const FREE_ALERT_LIMIT = 3;
/** Hard cap per account, any tier (abuse guard). */
export const MAX_ALERTS = 50;
export const DEFAULT_DAYS_BEFORE = 7;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const SECTION_KEYS: (keyof DigestSections)[] = ['watchlist', 'portfolio', 'market', 'filings', 'dates'];

function decimalIn(v: unknown, opts: { max: Decimal; dp: number }): Decimal | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim().replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const d = new Decimal(s);
  if (d.lte(0) || d.gt(opts.max) || d.decimalPlaces() > opts.dp) return null;
  return d;
}

export function normaliseTicker(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().toUpperCase();
  return /^[A-Z0-9.]{1,20}$/.test(t) ? t : null;
}

/** Validate an "Alert me" submission into an AlertRule. */
export function parseAlertInput(body: unknown): Result<AlertRule> {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'Invalid request.' };
  const b = body as Record<string, unknown>;
  const ticker = normaliseTicker(b.ticker);
  if (!ticker) return { ok: false, error: 'Unknown stock.' };
  const kind = b.kind as AlertKind;
  if (!ALERT_KINDS.includes(kind)) return { ok: false, error: 'Choose an alert type.' };

  switch (kind) {
    case 'price-above':
    case 'price-below': {
      const level = decimalIn(b.level, { max: new Decimal('1e9'), dp: 4 });
      if (!level) return { ok: false, error: 'Enter a price above ₦0, e.g. 42.50.' };
      return { ok: true, value: { kind, ticker, level: level.toString() } };
    }
    case 'day-move': {
      const percent = decimalIn(b.percent, { max: new Decimal(100), dp: 2 });
      if (!percent) return { ok: false, error: 'Enter a move between 0 and 100%, e.g. 5.' };
      return { ok: true, value: { kind, ticker, percent: percent.toString() } };
    }
    case 'new-filing':
      return { ok: true, value: { kind, ticker } };
    case 'ca-upcoming': {
      const raw = b.daysBefore ?? DEFAULT_DAYS_BEFORE;
      const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 60) {
        return { ok: false, error: 'Choose between 1 and 60 days.' };
      }
      return { ok: true, value: { kind, ticker, daysBefore: n } };
    }
  }
}

export interface PrefsInput {
  digestEnabled: boolean;
  sections: DigestSections;
  showPortfolioValues: boolean;
}

/** Validate a settings-page save. Missing sections default to on. */
export function parsePrefsInput(body: unknown): Result<PrefsInput> {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'Invalid request.' };
  const b = body as Record<string, unknown>;
  if (typeof b.digestEnabled !== 'boolean') return { ok: false, error: 'digestEnabled must be true or false.' };
  if (b.showPortfolioValues !== undefined && typeof b.showPortfolioValues !== 'boolean') {
    return { ok: false, error: 'showPortfolioValues must be true or false.' };
  }
  const rawSections = (typeof b.sections === 'object' && b.sections !== null ? b.sections : {}) as Record<string, unknown>;
  const sections = {} as DigestSections;
  for (const k of SECTION_KEYS) {
    const v = rawSections[k];
    if (v !== undefined && typeof v !== 'boolean') return { ok: false, error: `sections.${k} must be true or false.` };
    sections[k] = v === undefined ? true : v;
  }
  return { ok: true, value: { digestEnabled: b.digestEnabled, sections, showPortfolioValues: b.showPortfolioValues === true } };
}

/** Read stored sections JSON defensively (unknown/missing keys → on). */
export function sectionsFromJson(json: unknown): DigestSections {
  const o = (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>;
  const s = {} as DigestSections;
  for (const k of SECTION_KEYS) s[k] = o[k] !== false;
  return s;
}

export interface AlertRow {
  kind: string;
  ticker: string;
  level: { toString(): string } | string | null;
  percent: { toString(): string } | string | null;
  daysBefore: number | null;
}

/** DB row → AlertRule; null for rows that don't make sense (never fire them). */
export function rowToRule(row: AlertRow): AlertRule | null {
  const s = (v: AlertRow['level']) => (v == null ? null : new Decimal(v.toString()).toString());
  switch (row.kind) {
    case 'price-above':
    case 'price-below': {
      const level = s(row.level);
      return level ? { kind: row.kind, ticker: row.ticker, level } : null;
    }
    case 'day-move': {
      const percent = s(row.percent);
      return percent ? { kind: 'day-move', ticker: row.ticker, percent } : null;
    }
    case 'new-filing':
      return { kind: 'new-filing', ticker: row.ticker };
    case 'ca-upcoming':
      return row.daysBefore != null ? { kind: 'ca-upcoming', ticker: row.ticker, daysBefore: row.daysBefore } : null;
    default:
      return null;
  }
}

/** AlertRule → DB columns (exactly the params its kind uses; matches the CHECK). */
export function ruleToRow(rule: AlertRule): { kind: AlertKind; ticker: string; level: string | null; percent: string | null; daysBefore: number | null } {
  return {
    kind: rule.kind,
    ticker: rule.ticker,
    level: rule.kind === 'price-above' || rule.kind === 'price-below' ? rule.level : null,
    percent: rule.kind === 'day-move' ? rule.percent : null,
    daysBefore: rule.kind === 'ca-upcoming' ? rule.daysBefore : null,
  };
}

/** Same rule (kind, ticker, params)? Used to stop duplicate alerts. */
export function sameRule(a: AlertRule, b: AlertRule): boolean {
  const ra = ruleToRow(a);
  const rb = ruleToRow(b);
  const eq = (x: string | null, y: string | null) => (x == null || y == null ? x === y : new Decimal(x).eq(y));
  return ra.kind === rb.kind && ra.ticker === rb.ticker && eq(ra.level, rb.level) && eq(ra.percent, rb.percent) && ra.daysBefore === rb.daysBefore;
}

/** May this account have one more ACTIVE alert? */
export function alertAllowance(activeCount: number, totalCount: number, premium: boolean): { ok: true } | { ok: false; code: 'limit' | 'max'; error: string } {
  if (totalCount >= MAX_ALERTS) return { ok: false, code: 'max', error: `You can keep up to ${MAX_ALERTS} alerts. Delete one to add another.` };
  if (!premium && activeCount >= FREE_ALERT_LIMIT) {
    return { ok: false, code: 'limit', error: `The free plan includes ${FREE_ALERT_LIMIT} active alerts. Pause one, or upgrade for more.` };
  }
  return { ok: true };
}
