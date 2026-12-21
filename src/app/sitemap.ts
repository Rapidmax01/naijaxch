/**
 * Dynamic sitemap — one entry per NGX name plus the key public routes, so search
 * engines discover and index every stock page (programmatic SEO). Absolute URLs
 * from the canonical site origin. Private/account/API routes are excluded here
 * and disallowed in robots.ts.
 */

import type { MetadataRoute } from 'next';
import { dataStore } from '@/data';
import { absUrl } from '@/web/lib/site';

// Read the source of truth at request time — don't bake the DB into the build.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const companies = await dataStore.listCompanies();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: absUrl('/'), changeFrequency: 'daily', priority: 1 },
    { url: absUrl('/screener'), changeFrequency: 'daily', priority: 0.9 },
    { url: absUrl('/compare'), changeFrequency: 'weekly', priority: 0.8 },
    { url: absUrl('/heatmap'), changeFrequency: 'daily', priority: 0.7 },
    { url: absUrl('/watchlist'), changeFrequency: 'weekly', priority: 0.5 },
    { url: absUrl('/portfolio'), changeFrequency: 'weekly', priority: 0.5 },
    { url: absUrl('/pricing'), changeFrequency: 'monthly', priority: 0.6 },
  ];

  const stockRoutes: MetadataRoute.Sitemap = companies.map((c) => ({
    url: absUrl(`/stocks/${c.ticker}`),
    changeFrequency: 'daily',
    priority: 0.8,
  }));

  return [...staticRoutes, ...stockRoutes];
}
