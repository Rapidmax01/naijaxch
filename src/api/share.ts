/**
 * Share-card data service — powers the auto-generated social/OG images.
 *
 * Every figure on a share card is computed here from the corporate-action-
 * adjusted series (G1 / G6): latest close + windowed change via the trend
 * engine, or rebased % for a compare card. The route handler only renders what
 * this returns — no numbers originate in the image layer or an LLM. Movers/
 * prices are general information on delayed / EOD data (G2 / G3).
 */

import { dataStore } from '@/data';
import { getAdjustedSeries } from './series';
import {
  buildCompareSeries,
  formatNaira,
  formatPct,
  windowSeries,
  windowStats,
  type Timeframe,
} from '@/series';
import type { PriceSeries } from '@/series/types';

/** Sparkline drawing box (shared with the OG route's SVG viewBox). */
export const SPARK_W = 560;
export const SPARK_H = 180;
const SPARK_PAD = 8;

/** Line palette for compare cards (mirrors the web COMPARE_COLORS). */
export const SHARE_PALETTE = ['#1c7ed6', '#e8590c', '#2f9e44', '#ae3ec9', '#f59f00', '#e64980'];

/** ₦ is unreliable in the default OG font — spell out NGN on the image. */
function nairaText(value: number): string {
  return formatNaira(value).replace('₦', 'NGN ');
}

/**
 * Build an SVG path `d` for a sparkline over a fixed box. Breaks at nulls.
 * Pass `domain` to share one y-scale across several lines (compare cards).
 */
export function sparklinePath(
  values: (number | null)[],
  w = SPARK_W,
  h = SPARK_H,
  domain?: { min: number; max: number },
): string {
  const present = values.filter((v): v is number => v != null);
  if (present.length === 0) return '';

  const min = domain ? domain.min : Math.min(...present);
  const max = domain ? domain.max : Math.max(...present);
  const span = max - min || 1;
  const innerW = w - SPARK_PAD * 2;
  const innerH = h - SPARK_PAD * 2;
  const n = values.length;

  const xAt = (i: number) => (n <= 1 ? w / 2 : SPARK_PAD + (i / (n - 1)) * innerW);
  const yAt = (v: number) => SPARK_PAD + innerH - ((v - min) / span) * innerH;

  let d = '';
  let move = true;
  values.forEach((v, i) => {
    if (v == null) {
      move = true;
      return;
    }
    d += `${d ? ' ' : ''}${move ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`;
    move = false;
  });
  return d;
}

export interface StockShareData {
  ticker: string;
  name: string;
  priceText: string;
  changeText: string;
  isUp: boolean;
  spark: string;
}

/** Assemble a single-stock share card. Null when the name has no series. */
export async function getStockShareData(
  rawTicker: string,
  timeframe: Timeframe = '1Y',
): Promise<StockShareData | null> {
  const ticker = rawTicker.toUpperCase();
  const [company, series] = await Promise.all([
    dataStore.getCompany(ticker),
    getAdjustedSeries(ticker),
  ]);
  if (!series || series.points.length === 0) return null;

  const windowed = windowSeries(series, timeframe);
  const stats = windowStats(windowed);
  if (!stats) return null;

  return {
    ticker,
    name: company?.name ?? ticker,
    priceText: nairaText(stats.latest),
    changeText: `${formatPct(stats.changePct)} · ${timeframe}`,
    isUp: stats.isUp,
    spark: sparklinePath(windowed.points.map((p) => p.adjClose)),
  };
}

export interface CompareShareLine {
  ticker: string;
  changeText: string;
  isUp: boolean;
  color: string;
  spark: string;
}

export interface CompareShareData {
  lines: CompareShareLine[];
  windowLabel: Timeframe;
}

/** Assemble a compare (rebased %) share card. Null when nothing is plottable. */
export async function getCompareShareData(
  symbols: string[],
  timeframe: Timeframe = '1Y',
): Promise<CompareShareData | null> {
  const tickers = [...new Set(symbols.map((s) => s.toUpperCase()))];

  const seriesByTicker = new Map<string, PriceSeries>();
  await Promise.all(
    tickers.map(async (t) => {
      const s = await getAdjustedSeries(t);
      if (s) seriesByTicker.set(t, s);
    }),
  );

  const cmp = buildCompareSeries(seriesByTicker, tickers, timeframe);
  if (cmp.lines.length === 0) return null;

  // Shared y-domain across all lines, keeping 0% in view (matches the chart).
  const all = [0];
  for (const l of cmp.lines) for (const v of l.pct) if (v != null) all.push(v);
  const domain = { min: Math.min(...all), max: Math.max(...all) };

  const lines = cmp.lines.map((l, i) => ({
    ticker: l.ticker,
    changeText: formatPct(l.changePct ?? 0),
    isUp: (l.changePct ?? 0) >= 0,
    color: SHARE_PALETTE[i % SHARE_PALETTE.length]!,
    spark: sparklinePath(l.pct, SPARK_W, SPARK_H, domain),
  }));

  return { lines, windowLabel: timeframe };
}
