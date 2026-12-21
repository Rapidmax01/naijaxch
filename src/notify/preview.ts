/**
 * DEV-ONLY digest preview (proposal 0011, build step 5 "dry run").
 *
 * Builds a digest for a fictional sample recipient against the current data
 * store and renders it — nothing is sent, nothing is stored. Used by the
 * /dev/digest route so the email can be reviewed in a browser. The recipient
 * below is a fixture, not a real user (G4).
 */

import { getDigest, DEFAULT_DIGEST_PREFS, type DigestRecipient } from '@/api/digest';
import { getAdjustedSeries } from '@/api/series';
import { renderDigestEmail, type RenderedEmail } from '@/web/email/digest';
import type { Alert } from '@/rules/alerts';
import Decimal from 'decimal.js';

const WATCHLIST = ['DANGCEM', 'GTCO', 'MTNN', 'ZENITHBANK', 'NESTLE', 'SEPLAT'];

/** A price-level alert placed between yesterday's and today's close, so the preview shows one firing. */
async function demoPriceAlert(ticker: string, tradingDate?: string): Promise<Alert | null> {
  const s = await getAdjustedSeries(ticker);
  if (!s) return null;
  const pts = tradingDate ? s.points.filter((p) => p.date <= tradingDate) : s.points;
  const [prev, last] = [pts.at(-2), pts.at(-1)];
  if (!prev || !last || prev.adjClose === last.adjClose) return null;
  const up = last.adjClose > prev.adjClose;
  // Fixture level: the previous close, rounded toward today's close (display-only demo).
  const level = new Decimal(prev.adjClose).toDecimalPlaces(2, up ? Decimal.ROUND_UP : Decimal.ROUND_DOWN).toFixed(2);
  return { id: 'demo-price', active: true, rule: { kind: up ? 'price-above' : 'price-below', ticker, level } };
}

export async function sampleRecipient(opts: { tradingDate?: string; showValues?: boolean }): Promise<DigestRecipient> {
  const price = await demoPriceAlert('GTCO', opts.tradingDate);
  const alerts: Alert[] = [
    ...(price ? [price] : []),
    { id: 'demo-move-mtnn', active: true, rule: { kind: 'day-move', ticker: 'MTNN', percent: '0.5' } },
    { id: 'demo-ca-gtco', active: true, rule: { kind: 'ca-upcoming', ticker: 'GTCO', daysBefore: 14 } },
    ...WATCHLIST.map((t, i): Alert => ({ id: `demo-filing-${i}`, active: true, rule: { kind: 'new-filing', ticker: t } })),
  ];
  return {
    watchlist: WATCHLIST,
    holdings: [
      { ticker: 'GTCO', quantity: 1000 },
      { ticker: 'MTNN', quantity: 200 },
      { ticker: 'ZENITHBANK', quantity: 1500 },
    ],
    alerts,
    prefs: { ...DEFAULT_DIGEST_PREFS, showPortfolioValues: Boolean(opts.showValues) },
  };
}

export async function previewDigest(opts: {
  tradingDate?: string;
  showValues?: boolean;
  appUrl: string;
}): Promise<RenderedEmail | null> {
  const recipient = await sampleRecipient(opts);
  const model = await getDigest(recipient, { tradingDate: opts.tradingDate });
  if (!model) return null;
  return renderDigestEmail(model, { appUrl: opts.appUrl, unsubscribeUrl: `${opts.appUrl}/dev/digest?unsubscribed=1` });
}
