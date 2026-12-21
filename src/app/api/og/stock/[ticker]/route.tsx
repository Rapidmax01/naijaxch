/**
 * Dynamic OG share-card for a stock page. All figures come from the share-data
 * service (computed from the adjusted series — G1); this route only renders.
 */

import { ImageResponse } from 'next/og';
import { getStockShareData } from '@/api';
import {
  ACCENT,
  BRAND_BG,
  DOWN,
  FAINT,
  INK,
  LINE,
  MUTED,
  OG_DISCLAIMER,
  OG_H,
  OG_W,
  UP,
  sparkDataUri,
} from '../../shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { ticker: string } }) {
  const data = await getStockShareData(params.ticker);

  if (!data) {
    return new ImageResponse(<FallbackCard />, { width: OG_W, height: OG_H });
  }

  const accent = data.isUp ? UP : DOWN;
  const spark = sparkDataUri([{ d: data.spark, color: accent }]);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 56,
          background: BRAND_BG,
          color: INK,
          fontFamily: 'sans-serif',
        }}
      >
        <Header />

        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 76, fontWeight: 700, letterSpacing: -1 }}>
              {data.ticker}
            </div>
            <div style={{ display: 'flex', fontSize: 30, color: MUTED, marginTop: 4 }}>
              {data.name}
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, marginTop: 28 }}>
              <div style={{ display: 'flex', fontSize: 52, fontWeight: 700 }}>{data.priceText}</div>
              <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, color: accent }}>
                {data.changeText}
              </div>
            </div>
          </div>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={spark} width={OG_W - 112} height={210} alt="" style={{ marginTop: 8 }} />

        <Footer />
      </div>
    ),
    { width: OG_W, height: OG_H },
  );
}

function Header() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ display: 'flex', width: 30, height: 30, borderRadius: 8, background: ACCENT }} />
        <div style={{ display: 'flex', fontSize: 30, fontWeight: 700 }}>NaijaXch</div>
      </div>
      <div style={{ display: 'flex', fontSize: 22, color: FAINT, letterSpacing: 2 }}>
        NGX · FLUID TREND ANALYSIS
      </div>
    </div>
  );
}

function Footer() {
  return (
    <div
      style={{
        display: 'flex',
        borderTop: `1px solid ${LINE}`,
        paddingTop: 18,
        fontSize: 22,
        color: FAINT,
      }}
    >
      {OG_DISCLAIMER}
    </div>
  );
}

function FallbackCard() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 16,
        padding: 56,
        background: BRAND_BG,
        color: INK,
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}>NaijaXch</div>
      <div style={{ display: 'flex', fontSize: 28, color: MUTED }}>
        Fluid NGX trend analysis · delayed / EOD
      </div>
    </div>
  );
}
