import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dataStore } from '@/data';
import {
  communityEnabled,
  getAdjustedSeries,
  getDisclosures,
  getGrowthReport,
  getPeHistory,
  getReportCard,
  getStoredSummary,
} from '@/api';
import { priceContext } from '@/series';
import { TrendChart } from '@/web/components/TrendChart';
import { ReportCard } from '@/web/components/reportcard/ReportCard';
import { AiSummary } from '@/web/components/ai/AiSummary';
import { CommunityThread } from '@/web/components/community/CommunityThread';
import { CompanyFilings } from '@/web/components/company/CompanyFilings';
import { CorporateActions } from '@/web/components/company/CorporateActions';
import { DelayedQuoteBadge } from '@/web/components/company/DelayedQuoteBadge';
import { SectorContext } from '@/web/components/company/SectorContext';
import { WatchButton } from '@/web/components/watchlist/WatchButton';
import { AlertMeButton } from '@/web/components/notifications/AlertMeButton';
import { ShareButton } from '@/web/components/common/ShareButton';
import { UpgradePrompt } from '@/web/components/billing/UpgradePrompt';
import { Disclaimer } from '@/web/components/common/Disclaimer';
import { JsonLd } from '@/web/components/common/JsonLd';
import { isPremium } from '@/billing';
import { sectorColor, sectorWash } from '@/web/lib/sectors';
import { absUrl } from '@/web/lib/site';

export async function generateMetadata({
  params,
}: {
  params: { ticker: string };
}): Promise<Metadata> {
  const ticker = params.ticker.toUpperCase();
  const company = await dataStore.getCompany(ticker);
  if (!company) return {};

  const title = `${company.name} (${ticker}) Share Price & Trend — NGX | NaijaXch`;
  const description = `Track ${company.name} (${ticker}) on the Nigerian Exchange (NGX): corporate-action-adjusted end-of-day share price, an interactive multi-year trend chart, fundamentals, dividends and an automated report card. General information — not personalised advice.`;
  const url = `/stocks/${ticker}`;
  const image = `/api/og/stock/${ticker}`;

  return {
    title,
    description,
    keywords: [
      ticker,
      company.name,
      `${ticker} share price`,
      `${ticker} stock price`,
      `${company.name} share price`,
      'NGX',
      'Nigerian Exchange',
      `${company.sector} stocks`,
    ],
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function StockPage({ params }: { params: { ticker: string } }) {
  const ticker = params.ticker.toUpperCase();
  const [company, series, reportCard, growth, valuation, actions, disclosures, aiSummary, premium] =
    await Promise.all([
      dataStore.getCompany(ticker),
      getAdjustedSeries(ticker),
      getReportCard(ticker),
      getGrowthReport(ticker),
      getPeHistory(ticker),
      dataStore.getCorporateActions(ticker),
      getDisclosures(ticker),
      getStoredSummary(ticker),
      isPremium(),
    ]);

  if (!company || !series) notFound();

  const canonical = absUrl(`/stocks/${company.ticker}`);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'NaijaXch', item: absUrl('/') },
          {
            '@type': 'ListItem',
            position: 2,
            name: `${company.name} (${company.ticker})`,
            item: canonical,
          },
        ],
      },
      {
        '@type': 'Corporation',
        name: company.name,
        tickerSymbol: company.ticker,
        industry: company.sector,
        url: canonical,
        subjectOf: { '@type': 'WebPage', url: canonical },
      },
    ],
  };

  return (
    <div className="stock-page">
      <JsonLd data={jsonLd} />
      <nav className="stock-page__back">
        <a href="/">← All companies</a>
      </nav>

      <div className="stock-page__heading">
        <div>
          <h1 className="stock-page__title">
            {company.name} <span className="stock-page__ticker">{company.ticker}</span>
          </h1>
          <p className="stock-page__sector">
            <span
              className="sector-chip"
              style={{
                ['--sector' as string]: sectorColor(company.sector),
                background: sectorWash(company.sector),
              }}
            >
              <span className="dot" aria-hidden />
              {company.sector}
            </span>
          </p>
          <DelayedQuoteBadge ticker={company.ticker} />
        </div>
        <div className="stock-page__actions">
          <ShareButton title={`${company.name} (${company.ticker}) — NGX trend`} />
          <a className="compare-link" href={`/compare?symbols=${company.ticker}`}>
            Compare ↔
          </a>
          <WatchButton ticker={company.ticker} />
          <AlertMeButton ticker={company.ticker} price={series.points.at(-1)?.adjClose} />
        </div>
      </div>

      <p className="stock-page__intro">
        {company.name} ({company.ticker}) trades on the Nigerian Exchange (NGX) in the{' '}
        {company.sector} sector. This page shows its corporate-action-adjusted end-of-day share
        price, an interactive price-trend chart across multiple timeframes, key fundamentals,
        dividend history and an automated report card — general information on delayed / end-of-day
        data.
      </p>

      <TrendChart series={series} label={company.name} premium={premium} actions={actions} />

      {aiSummary &&
        (premium ? <AiSummary data={aiSummary} /> : <UpgradePrompt feature="AI summaries" />)}

      {reportCard && (
        <ReportCard
          card={reportCard}
          premium={premium}
          context={priceContext(series, '1Y')}
          growth={growth}
          valuation={valuation}
        />
      )}

      <SectorContext ticker={company.ticker} />

      <CorporateActions actions={actions} />

      <CompanyFilings disclosures={disclosures} />

      {communityEnabled() && <CommunityThread ticker={company.ticker} company={company.name} />}

      <Disclaimer />
    </div>
  );
}
