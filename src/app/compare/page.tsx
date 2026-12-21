import type { Metadata } from 'next';
import { dataStore } from '@/data';
import { isPremium } from '@/billing';
import { CompareBuilder } from '@/web/components/compare/CompareBuilder';
import { Disclaimer } from '@/web/components/common/Disclaimer';
import { ShareButton } from '@/web/components/common/ShareButton';

// Reads the source of truth at request time — don't prerender against the DB.
export const dynamic = 'force-dynamic';

/** Parse ?symbols=DANGCEM,MTNN into a de-duped, upper-cased, capped list. */
function parseSymbols(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const joined = Array.isArray(raw) ? raw.join(',') : raw;
  return [
    ...new Set(
      joined
        .split(',')
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean),
    ),
  ].slice(0, 5);
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: { symbols?: string | string[] };
}): Promise<Metadata> {
  const symbols = parseSymbols(searchParams.symbols);
  const title = symbols.length
    ? `Compare ${symbols.join(' vs ')} — NGX trends | NaijaXch`
    : 'Compare NGX stocks by trend | NaijaXch';
  const description =
    'Overlay NGX names on one trend chart, rebased to % change so different price levels compare fairly. General information — not personalised advice.';
  const image = symbols.length ? `/api/og/compare?symbols=${symbols.join(',')}` : '/api/og/compare';

  return {
    title,
    description,
    openGraph: { title, description, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function ComparePage({
  searchParams,
}: {
  searchParams: { symbols?: string | string[] };
}) {
  const [companies, premium] = await Promise.all([dataStore.listCompanies(), isPremium()]);
  const initial = parseSymbols(searchParams.symbols);

  return (
    <div className="compare-page">
      <nav className="stock-page__back">
        <a href="/">← Home</a>
      </nav>

      <div className="stock-page__heading">
        <h1 className="stock-page__title">Compare stocks</h1>
        <ShareButton title="Compare NGX stocks by trend" />
      </div>
      <p className="stock-page__sector">
        Overlay NGX names on one trend chart, rebased to % change so different price levels compare
        fairly. Tap a timeframe, scrub to read any day. General information — not personalised
        advice.
      </p>

      <CompareBuilder companies={companies} premium={premium} initialTickers={initial} />

      <Disclaimer />
    </div>
  );
}
