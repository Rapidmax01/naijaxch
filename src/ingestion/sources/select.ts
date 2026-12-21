/**
 * Pick the market-data source: the real NGX adapter only when it's configured
 * AND the distribution licence is granted (G3); otherwise the fixture source
 * (labelled placeholder data) so ingestion still runs in dev.
 *
 * The licence gate lives in @/config/license: if a live feed is configured
 * without NGX_LICENSE=granted this throws (fails loudly) rather than silently
 * serving licensed data — see assertNgxDataCompliant.
 */

import type { MarketDataSource } from './types';
import { assertNgxDataCompliant, liveNgxDataEnabled } from '@/config/license';
import { FixtureMarketDataSource } from './fixture-source';
import { NgxMarketDataSource } from './ngx-source';

export function selectMarketDataSource(): { source: MarketDataSource; name: string } {
  assertNgxDataCompliant('ingestion source selection');
  if (liveNgxDataEnabled()) {
    return { source: new NgxMarketDataSource(), name: 'ngx' };
  }
  return { source: new FixtureMarketDataSource(), name: 'fixture' };
}
