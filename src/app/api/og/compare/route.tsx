/**
 * Dynamic OG share-card for a compare view. Reads ?symbols=, renders each name's
 * rebased-% sparkline on a shared axis plus a legend. Figures come from the
 * share-data service (computed — G1); rebasing keeps it general information (G2).
 */

import { ImageResponse } from 'next/og';
import { getCompareShareData } from '@/api';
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
} from '../shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseSymbols(raw: string | null): string[] {
  if (!raw) return [];
  return [
    ...new Set(
      raw
        .split(',')
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean),
    ),
  ].slice(0, 5);
}

export async function GET(req: Request) {
  const symbols = parseSymbols(new URL(req.url).searchParams.get('symbols'));
  const data = symbols.length > 0 ? await getCompareShareData(symbols) : null;

  if (!data) {
    return new ImageResponse(<FallbackCard />, { width: OG_W, height: OG_H });
  }

  const spark = sparkDataUri(data.lines.map((l) => ({ d: l.spark, color: l.color })));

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

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 54, fontWeight: 700, letterSpacing: -1 }}>
            {data.lines.map((l) => l.ticker).join('  vs  ')}
          </div>
          <div style={{ display: 'flex', fontSize: 26, color: MUTED, marginTop: 4 }}>
            % change · {data.windowLabel}
          </div>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={spark} width={OG_W - 112} height={200} alt="" />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28 }}>
          {data.lines.map((l) => (
            <div key={l.ticker} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', width: 16, height: 16, borderRadius: 8, background: l.color }} />
              <div style={{ display: 'flex', fontSize: 28, fontWeight: 700 }}>{l.ticker}</div>
              <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, color: l.isUp ? UP : DOWN }}>
                {l.changeText}
              </div>
            </div>
          ))}
        </div>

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
        NGX · COMPARE TRENDS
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
      <div style={{ display: 'flex', fontSize: 28, color: MUTED }}>Compare NGX stocks by trend</div>
    </div>
  );
}
