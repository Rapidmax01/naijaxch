import { dataStore } from '@/data';
import { getMarketMovers, getNewsFeed } from '@/api';
import { sectorColor } from '@/web/lib/sectors';
import { MarketMovers } from '@/web/components/home/MarketMovers';
import { NgxNewsFeed } from '@/web/components/home/NgxNewsFeed';
import { JsonLd } from '@/web/components/common/JsonLd';
import { SITE_URL } from '@/web/lib/site';
import { usingSampleData } from '@/config/license';

const HOME_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      name: 'NaijaXch',
      url: SITE_URL,
      description:
        'Fluid NGX (Nigerian Exchange) trend analysis — interactive charts, research, tools and community for Nigerian stocks. Delayed / end-of-day data.',
    },
    {
      '@type': 'Organization',
      name: 'NaijaXch',
      url: SITE_URL,
      description: 'Fluid NGX trend analysis — research, tools and community for Nigerian stocks.',
    },
  ],
};

// Reads the source of truth at request time (live movers) — don't prerender
// against the DB, and avoid fanning out a build-time query per company.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [companies, news, movers] = await Promise.all([
    dataStore.listCompanies(),
    getNewsFeed(10),
    getMarketMovers(5),
  ]);

  return (
    <div className="home">
      <JsonLd data={HOME_JSON_LD} />
      <section className="home__hero">
        <span className="eyebrow">NGX · delayed / end-of-day</span>
        <h1 className="home__title">
          Make NGX trend analysis <em>fluid.</em>
        </h1>
        <p className="home__lede">
          Robinhood-grade interactive charts for Nigerian stocks — built on a clean,
          corporate-action-adjusted, end-of-day price series. Tap a timeframe, drag to read any
          point.
        </p>
        <div className="home__cta">
          <a className="btn btn--primary" href="/screener">
            Screen NGX stocks →
          </a>
          <a className="btn btn--ghost" href="/heatmap">
            Market heatmap
          </a>
          <a className="btn btn--ghost" href="/pricing">
            Pricing
          </a>
        </div>
      </section>

      <MarketMovers data={movers} />

      <NgxNewsFeed items={news} />

      <div className="home__section-head">
        <h2 className="home__subtitle">Markets</h2>
        <span className="pill">{companies.length} NGX names</span>
      </div>
      <ul className="home__companies">
        {companies.map((c) => (
          <li key={c.ticker}>
            <a
              href={`/stocks/${c.ticker}`}
              className="mkt"
              style={{ ['--sector' as string]: sectorColor(c.sector) }}
            >
              <span className="mkt__row">
                <span className="mkt__id">
                  <span className="dot" aria-hidden />
                  <strong className="mkt__ticker">{c.ticker}</strong>
                </span>
                <span className="mkt__sector">{c.sector}</span>
              </span>
              <span className="mkt__name">{c.name}</span>
            </a>
          </li>
        ))}
      </ul>

      <p className="home__note">
        {usingSampleData()
          ? 'Sample data only — placeholder figures until the licensed NGX delayed/EOD feed is wired.'
          : 'NGX delayed / end-of-day data, shown under licence.'}
      </p>
    </div>
  );
}
