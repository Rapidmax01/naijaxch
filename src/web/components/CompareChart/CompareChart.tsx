'use client';

/**
 * CompareChart — overlay several NGX names on one trend chart (spec §5.4).
 *
 * Contract: receives ready adjusted series per ticker; it windows + rebases them
 * to % change client-side (instant timeframe switch — no refetch) via
 * buildCompareSeries. It plots adjClose-derived values only (G6 / TS1), never
 * fetches or adjusts, and all displayed numbers are rounded via src/series
 * formatters (TS3). Rebasing to % keeps this general information (G2) and never
 * sources a number from an LLM (G1 / TS4).
 */

import { useMemo, useRef, useState } from 'react';
import type { PriceSeries } from '@/series/types';
import {
  BENCHMARK_TICKER,
  DEFAULT_TIMEFRAME,
  TIMEFRAMES,
  buildCompareSeries,
  formatDate,
  formatNaira,
  formatPct,
  type Timeframe,
} from '@/series';
import { buildCompareGeometry, nearestDateIndex } from './geometry';

const VIEW_W = 720;
const VIEW_H = 260;

/** Timeframes gated behind Premium (full trend history — spec §7). */
const PREMIUM_TIMEFRAMES: Timeframe[] = ['5Y', 'MAX'];

/** How overlaid lines are scaled. Default rebases to % so price levels compare fairly. */
type CompareMode = 'percent' | 'naira';

/** Distinct line palette; assigned by the ticker's position in the selection. */
export const COMPARE_COLORS = [
  '#1c7ed6',
  '#e8590c',
  '#2f9e44',
  '#ae3ec9',
  '#f59f00',
  '#e64980',
];

export interface CompareChartProps {
  seriesByTicker: Map<string, PriceSeries>;
  tickers: string[];
  /** ticker → company name for the legend. */
  labels: Record<string, string>;
  /** When false, 5Y/Max are shown as a blurred teaser with an upgrade CTA. */
  premium?: boolean;
}

export function CompareChart({ seriesByTicker, tickers, labels, premium = true }: CompareChartProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>(DEFAULT_TIMEFRAME);
  const [mode, setMode] = useState<CompareMode>('percent');
  const [scale, setScale] = useState<'linear' | 'log'>('linear');
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const locked = !premium && PREMIUM_TIMEFRAMES.includes(timeframe);
  const isPercent = mode === 'percent';

  const compare = useMemo(
    () => buildCompareSeries(seriesByTicker, tickers, timeframe),
    [seriesByTicker, tickers, timeframe],
  );

  const geometry = useMemo(
    () =>
      buildCompareGeometry(
        compare.dates.length,
        compare.lines.map((l) => ({ key: l.ticker, values: isPercent ? l.pct : l.values })),
        { width: VIEW_W, height: VIEW_H, padding: 14 },
        { zeroBaseline: isPercent, scale: isPercent ? 'linear' : scale },
      ),
    [compare, isPercent, scale],
  );

  const colorOf = (ticker: string) => {
    if (ticker === BENCHMARK_TICKER) return 'var(--muted)'; // neutral: it's a reference line
    const i = tickers.indexOf(ticker);
    return COMPARE_COLORS[i % COMPARE_COLORS.length]!;
  };

  if (compare.lines.length === 0 || compare.dates.length === 0) {
    return (
      <section className="compare-chart compare-chart--empty" aria-label="Compare stocks by trend">
        <p className="trendchart__empty">Add at least one stock with price data to compare.</p>
      </section>
    );
  }

  const atIndex = scrubIndex ?? compare.dates.length - 1;
  const cursorDate = compare.dates[atIndex]!;
  const cursorX = geometry.xs[atIndex] ?? null;

  function pointerToIndex(clientX: number): number {
    const svg = svgRef.current;
    if (!svg) return -1;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * VIEW_W;
    return nearestDateIndex(geometry.xs, x);
  }

  function handleMove(clientX: number) {
    if (locked) return; // no scrub on the teaser
    const i = pointerToIndex(clientX);
    if (i >= 0) setScrubIndex(i);
  }

  return (
    <section className="compare-chart" aria-label="Compare stocks by trend">
      <div className="compare-chart__caption">
        {isPercent
          ? `Rebased to % change from the start of the ${timeframe} window`
          : 'Adjusted closing price (₦)'}
        {scrubIndex != null ? ` · ${formatDate(cursorDate)}` : ''}
      </div>

      <div className="trendchart__plot">
        <svg
          ref={svgRef}
          className={`compare-chart__svg${locked ? ' is-locked' : ''}`}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Compare ${tickers.join(', ')}: % change over the ${timeframe} window.`}
          onMouseMove={(e) => handleMove(e.clientX)}
          onMouseLeave={() => setScrubIndex(null)}
          onTouchStart={(e) => handleMove(e.touches[0]!.clientX)}
          onTouchMove={(e) => handleMove(e.touches[0]!.clientX)}
          onTouchEnd={() => setScrubIndex(null)}
        >
          {/* 0% reference line (faint dashed) — only in the rebased % view. */}
          {geometry.zeroY != null && (
            <line
              x1={0}
              x2={VIEW_W}
              y1={geometry.zeroY}
              y2={geometry.zeroY}
              stroke="currentColor"
              strokeOpacity={0.3}
              strokeDasharray="3 5"
            />
          )}
          {geometry.lines.map((l) => (
            <path
              key={l.key}
              d={l.d}
              fill="none"
              stroke={colorOf(l.key)}
              strokeWidth={l.key === BENCHMARK_TICKER ? 1.5 : 2}
              strokeOpacity={0.95}
              strokeDasharray={l.key === BENCHMARK_TICKER ? '5 4' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {cursorX != null && !locked && (
            <g className="compare-chart__crosshair">
              <line x1={cursorX} x2={cursorX} y1={0} y2={VIEW_H} stroke="currentColor" strokeOpacity={0.3} />
              {geometry.lines.map((l) => {
                const c = l.coords[atIndex];
                return c ? <circle key={l.key} cx={c.x} cy={c.y} r={3.5} fill={colorOf(l.key)} /> : null;
              })}
            </g>
          )}
        </svg>
        {locked && (
          <div className="trendchart__lock">
            <p>Full history (5Y / Max) is a Premium feature.</p>
            <a href="/pricing" className="upgrade-prompt__cta">
              See plans →
            </a>
          </div>
        )}
      </div>

      <ul className="compare-legend">
        {compare.lines.map((l) => {
          const pctShown = l.pct[atIndex] ?? l.changePct;
          const nairaShown = l.values[atIndex] ?? l.values.filter((v) => v != null).at(-1) ?? null;
          const up = (pctShown ?? 0) >= 0;
          return (
            <li key={l.ticker} className="compare-legend__item">
              <span className="compare-legend__dot" style={{ background: colorOf(l.ticker) }} aria-hidden />
              <span className="compare-legend__ticker">{l.ticker}</span>
              {labels[l.ticker] && <span className="compare-legend__name">{labels[l.ticker]}</span>}
              {isPercent ? (
                <span
                  className="compare-legend__pct"
                  style={{ color: up ? 'var(--up)' : 'var(--down)' }}
                >
                  {pctShown == null ? '—' : formatPct(pctShown)}
                </span>
              ) : (
                <span className="compare-legend__pct">
                  {nairaShown == null ? '—' : formatNaira(nairaShown)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="compare-chart__controls">
        <div className="trendchart__timeframes" role="group" aria-label="Timeframe">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              className={`trendchart__tf${tf === timeframe ? ' is-active' : ''}`}
              aria-pressed={tf === timeframe}
              onClick={() => {
                setTimeframe(tf);
                setScrubIndex(null);
              }}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="trendchart__timeframes" role="group" aria-label="Value mode">
          {(['percent', 'naira'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`trendchart__tf${m === mode ? ' is-active' : ''}`}
              aria-pressed={m === mode}
              onClick={() => setMode(m)}
            >
              {m === 'percent' ? '%Δ' : '₦'}
            </button>
          ))}
        </div>

        {!isPercent && (
          <div className="trendchart__timeframes" role="group" aria-label="Price scale">
            {(['linear', 'log'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`trendchart__tf${s === scale ? ' is-active' : ''}`}
                aria-pressed={s === scale}
                onClick={() => setScale(s)}
              >
                {s === 'linear' ? 'Lin' : 'Log'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Screen-reader summary (accessibility, spec §5.4). */}
      <p className="sr-only">
        Comparing{' '}
        {compare.lines
          .map((l) => {
            if (isPercent) {
              return `${l.ticker} ${l.changePct == null ? 'no data' : formatPct(l.changePct)}`;
            }
            const latest = l.values.filter((v) => v != null).at(-1) ?? null;
            return `${l.ticker} ${latest == null ? 'no data' : formatNaira(latest)}`;
          })
          .join(', ')}{' '}
        over the {timeframe} window,{' '}
        {isPercent
          ? 'rebased to percent change from the window start'
          : 'as absolute adjusted closing prices in naira'}
        . Lines plot corporate-action-adjusted end-of-day prices.
      </p>
    </section>
  );
}
