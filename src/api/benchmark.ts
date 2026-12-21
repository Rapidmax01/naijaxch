/**
 * Benchmark series service. Builds the synthetic equal-weight "NGX sample
 * average" from every covered name's adjusted series (source of truth), then
 * asks the trend engine to compose the index. Business logic lives here, not in
 * the route handler (layering rule). This is a general-information composite of
 * covered names — NOT the licensed NGX All-Share Index (G3).
 */

import { dataStore } from '@/data';
import { getAdjustedSeries } from './series';
import { buildEqualWeightIndex } from '@/series';
import type { PriceSeries } from '@/series/types';

/** Build the equal-weight benchmark index across all covered companies. */
export async function getBenchmarkSeries(): Promise<PriceSeries> {
  const companies = await dataStore.listCompanies();

  const seriesByTicker = new Map<string, PriceSeries>();
  await Promise.all(
    companies.map(async (c) => {
      const series = await getAdjustedSeries(c.ticker);
      if (series && series.points.length > 0) seriesByTicker.set(c.ticker, series);
    }),
  );

  return buildEqualWeightIndex(seriesByTicker);
}
