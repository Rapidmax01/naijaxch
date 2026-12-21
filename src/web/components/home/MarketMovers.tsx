'use client';

/**
 * MarketMovers — the homepage attention board. Top gainers / losers / most
 * active across NGX names, with a Day/Week/Month toggle.
 *
 * All figures are pre-computed server-side (G1); this component only picks the
 * selected window and renders. General information — movers are facts, not
 * recommendations (G2). Delayed / end-of-day data (G3), shown with an as-of date.
 */

import { useState } from 'react';
import { formatCompact, formatDate, formatNaira, formatPct } from '@/series';
import { sectorColor } from '@/web/lib/sectors';
import type { MarketMovers as MarketMoversData, Mover, MoverWindow } from '@/api';

const WINDOWS: { key: MoverWindow; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
];

export function MarketMovers({ data }: { data: MarketMoversData }) {
  const [window, setWindow] = useState<MoverWindow>('day');

  const gainers = data.gainers[window];
  const losers = data.losers[window];
  const hasAny = gainers.length > 0 || losers.length > 0 || data.mostActive.length > 0;
  if (!hasAny) return null;

  return (
    <section className="movers" aria-label="Market movers">
      <div className="movers__head">
        <h2 className="home__subtitle">Market movers</h2>
        <div className="movers__meta">
          <div className="movers__windows" role="group" aria-label="Movers window">
            {WINDOWS.map((w) => (
              <button
                key={w.key}
                type="button"
                className={`trendchart__tf${w.key === window ? ' is-active' : ''}`}
                aria-pressed={w.key === window}
                onClick={() => setWindow(w.key)}
              >
                {w.label}
              </button>
            ))}
          </div>
          {data.asOf && <span className="movers__asof">EOD · {formatDate(data.asOf)}</span>}
        </div>
      </div>

      <div className="movers__grid">
        <MoverColumn title="Top gainers" tone="up" rows={gainers} showChange />
        <MoverColumn title="Top losers" tone="down" rows={losers} showChange />
        <MoverColumn title="Most active" tone="neutral" rows={data.mostActive} showVolume />
      </div>
    </section>
  );
}

function MoverColumn({
  title,
  tone,
  rows,
  showChange = false,
  showVolume = false,
}: {
  title: string;
  tone: 'up' | 'down' | 'neutral';
  rows: Mover[];
  showChange?: boolean;
  showVolume?: boolean;
}) {
  return (
    <div className={`movers__col movers__col--${tone}`}>
      <h3 className="movers__col-title">{title}</h3>
      {rows.length === 0 ? (
        <p className="movers__empty">No names this window.</p>
      ) : (
        <ol className="movers__list">
          {rows.map((m) => (
            <li key={m.ticker}>
              <a className="movers__row" href={`/stocks/${m.ticker}`}>
                <span className="movers__id">
                  <span
                    className="dot"
                    aria-hidden
                    style={{ ['--sector' as string]: sectorColor(m.sector) }}
                  />
                  <strong className="movers__ticker">{m.ticker}</strong>
                  <span className="movers__name">{m.name}</span>
                </span>
                <span className="movers__figs">
                  <span className="movers__price">{formatNaira(m.price)}</span>
                  {showChange && (
                    <span
                      className="movers__change"
                      style={{ color: m.changePct >= 0 ? 'var(--up)' : 'var(--down)' }}
                    >
                      {formatPct(m.changePct)}
                    </span>
                  )}
                  {showVolume && (
                    <span className="movers__vol">{formatCompact(m.volume)} sh</span>
                  )}
                </span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
