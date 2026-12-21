'use client';

/**
 * Watchlist view — shows the user's watched names with key computed metrics.
 * Rows are passed in from the server (already-computed figures, G1); this
 * component selects the watched subset from browser-local state (G4).
 */

import { useState } from 'react';
import { formatNaira, formatPct } from '@/series';
import type { ScreenerRow } from '../screener/types';
import { useWatchlist } from './useWatchlist';
import { AlertMeButton } from '../notifications/AlertMeButton';

/** Overlaying more than a handful of lines stops being readable (matches /compare). */
const MAX_COMPARE = 5;

export function WatchlistView({ rows }: { rows: ScreenerRow[] }) {
  const { list, ready, toggle } = useWatchlist();
  const [selected, setSelected] = useState<string[]>([]);

  if (!ready) {
    return <p className="watchlist__empty">Loading your watchlist…</p>;
  }

  const watched = rows.filter((r) => list.includes(r.ticker));

  if (watched.length === 0) {
    return (
      <p className="watchlist__empty">
        Your watchlist is empty. Add names from the <a href="/screener">screener</a> or any stock
        page.
      </p>
    );
  }

  // Keep selection to names still on the watchlist, in watchlist order.
  const chosen = watched.filter((r) => selected.includes(r.ticker)).map((r) => r.ticker);
  const canCompare = chosen.length >= 2;
  const compareHref = `/compare?symbols=${chosen.slice(0, MAX_COMPARE).join(',')}`;

  function toggleSelect(ticker: string) {
    setSelected((prev) =>
      prev.includes(ticker) ? prev.filter((t) => t !== ticker) : [...prev, ticker],
    );
  }

  return (
    <>
      <div className="watchlist__compare">
        {canCompare ? (
          <a className="compare-link" href={compareHref}>
            Compare selected ({Math.min(chosen.length, MAX_COMPARE)}) ↔
          </a>
        ) : (
          <button type="button" className="compare-link" disabled>
            Compare selected ↔
          </button>
        )}
        <span className="compare__hint">
          Tick 2–{MAX_COMPARE} names to overlay their trends.
        </span>
      </div>

      <table className="screener__table">
        <thead>
          <tr>
            <th className="is-select" aria-label="Select" />
            <th>Stock</th>
            <th className="is-numeric">Price</th>
            <th className="is-numeric">1Y</th>
            <th className="is-numeric">Yield</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {watched.map((r) => {
            const isChosen = chosen.includes(r.ticker);
            const atCap = chosen.length >= MAX_COMPARE;
            return (
              <tr key={r.ticker}>
                <td className="is-select">
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.ticker} to compare`}
                    checked={isChosen}
                    disabled={!isChosen && atCap}
                    onChange={() => toggleSelect(r.ticker)}
                  />
                </td>
                <td>
                  <a href={`/stocks/${r.ticker}`}>
                    <strong>{r.ticker}</strong>
                    <span className="screener__name">{r.name}</span>
                  </a>
                </td>
            <td className="is-numeric">{formatNaira(r.price)}</td>
            <td className="is-numeric">{r.changePct1Y == null ? '—' : formatPct(r.changePct1Y)}</td>
            <td className="is-numeric">
              {r.dividendYield == null ? '—' : `${r.dividendYield}%`}
            </td>
            <td className="is-numeric">
              <AlertMeButton ticker={r.ticker} price={r.price} compact />{' '}
              <button
                type="button"
                className="watchlist__remove"
                aria-label={`Remove ${r.ticker} from watchlist`}
                onClick={() => toggle(r.ticker)}
              >
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
