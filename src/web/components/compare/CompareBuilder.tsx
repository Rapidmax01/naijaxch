'use client';

/**
 * CompareBuilder — pick NGX names and overlay their trends (spec §5.4).
 *
 * Fetches each selected name's full adjusted series once from /api/series/:t
 * and caches it; the CompareChart windows + rebases client-side so timeframe
 * switches are instant. Selection is reflected in a shareable ?symbols= URL —
 * only public tickers, nothing persisted or logged (G4).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PriceSeries } from '@/series/types';
import type { SampleCompany } from '@/data';
import { BENCHMARK_LABEL, BENCHMARK_TICKER } from '@/series';
import { CompareChart } from '@/web/components/CompareChart';

/** Overlaying more than a handful of lines stops being readable. */
const MAX_COMPARE = 5;

export function CompareBuilder({
  companies,
  premium = true,
  initialTickers = [],
}: {
  companies: SampleCompany[];
  premium?: boolean;
  initialTickers?: string[];
}) {
  const known = useMemo(() => new Set(companies.map((c) => c.ticker)), [companies]);
  const labels = useMemo(
    () => ({
      ...Object.fromEntries(companies.map((c) => [c.ticker, c.name])),
      [BENCHMARK_TICKER]: BENCHMARK_LABEL,
    }),
    [companies],
  );

  const seed = initialTickers.filter((t) => known.has(t)).slice(0, MAX_COMPARE);
  const [tickers, setTickers] = useState<string[]>(
    seed.length > 0 ? seed : companies[0] ? [companies[0].ticker] : [],
  );
  const [showBenchmark, setShowBenchmark] = useState(false);

  const cache = useRef<Map<string, PriceSeries>>(new Map());
  const [seriesByTicker, setSeriesByTicker] = useState<Map<string, PriceSeries>>(new Map());
  const [loading, setLoading] = useState(false);

  // Which lines the chart draws — selected names, plus the benchmark when on.
  const chartTickers = useMemo(
    () => (showBenchmark ? [...tickers, BENCHMARK_TICKER] : tickers),
    [tickers, showBenchmark],
  );

  // Fetch each line's series once (stocks via /api/series/:t, benchmark via
  // /api/benchmark); cache and reuse so timeframe/mode switches don't refetch.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const missing = chartTickers.filter((t) => !cache.current.has(t));
      if (missing.length > 0) {
        setLoading(true);
        await Promise.all(
          missing.map(async (t) => {
            try {
              const url = t === BENCHMARK_TICKER ? '/api/benchmark' : `/api/series/${t}`;
              const res = await fetch(url);
              if (res.ok) cache.current.set(t, (await res.json()) as PriceSeries);
            } catch {
              // skip a line that fails to load
            }
          }),
        );
      }
      if (!cancelled) {
        setSeriesByTicker(new Map(cache.current)); // new identity → CompareChart recomputes
        setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [chartTickers]);

  // Shareable URL (no navigation, no logging — public tickers only, G4).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const qs = tickers.length ? `?symbols=${tickers.join(',')}` : '';
    window.history.replaceState(null, '', `/compare${qs}`);
  }, [tickers]);

  const available = companies.filter((c) => !tickers.includes(c.ticker));
  const [toAdd, setToAdd] = useState('');
  const atCap = tickers.length >= MAX_COMPARE;

  const addTicker = useCallback(() => {
    const t = toAdd || available[0]?.ticker;
    if (!t) return;
    setTickers((prev) => (prev.includes(t) || prev.length >= MAX_COMPARE ? prev : [...prev, t]));
    setToAdd('');
  }, [toAdd, available]);

  function removeTicker(t: string) {
    setTickers((prev) => (prev.length <= 1 ? prev : prev.filter((x) => x !== t)));
  }

  return (
    <div className="compare">
      <div className="compare__picker">
        <ul className="compare__chips">
          {tickers.map((t) => (
            <li key={t} className="compare__chip">
              <span>{t}</span>
              <button
                type="button"
                aria-label={`Remove ${t}`}
                onClick={() => removeTicker(t)}
                disabled={tickers.length === 1}
              >
                ×
              </button>
            </li>
          ))}
        </ul>

        <div className="compare__add">
          <label className="sr-only" htmlFor="compare-add">
            Add a stock to compare
          </label>
          <select
            id="compare-add"
            value={toAdd}
            onChange={(e) => setToAdd(e.target.value)}
            disabled={atCap || available.length === 0}
          >
            <option value="">Add a stock…</option>
            {available.map((c) => (
              <option key={c.ticker} value={c.ticker}>
                {c.ticker} — {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="portfolio__add"
            onClick={addTicker}
            disabled={atCap || available.length === 0}
          >
            + Add
          </button>
          {atCap && <span className="compare__hint">Up to {MAX_COMPARE} stocks.</span>}
        </div>

        <div className="compare__benchmark">
          <button
            type="button"
            className={`trendchart__ind${showBenchmark ? ' is-on' : ''}`}
            aria-pressed={showBenchmark}
            style={{ ['--ma' as string]: 'var(--muted)' }}
            onClick={() => setShowBenchmark((v) => !v)}
          >
            <span className="trendchart__ind-dot" aria-hidden />
            {BENCHMARK_LABEL}
          </button>
          <span className="compare__hint">
            Equal-weight composite of covered names — general information, not the official NGX
            All-Share Index.
          </span>
        </div>
      </div>

      <div className="compare__chart" aria-busy={loading}>
        <CompareChart
          seriesByTicker={seriesByTicker}
          tickers={chartTickers}
          labels={labels}
          premium={premium}
        />
      </div>
    </div>
  );
}
