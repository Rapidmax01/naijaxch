/**
 * GET /dev/digest — DEV-ONLY preview of the daily close digest email (0011).
 * Thin handler: all logic lives in src/notify/preview.ts. 404 in production.
 *   ?date=YYYY-MM-DD   build for a past trading day
 *   ?values=1          show ₦ portfolio values (opt-in, D-D)
 *   ?format=text       plain-text version
 */

import { previewDigest } from '@/notify/preview';

export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  if (process.env.NODE_ENV === 'production') return new Response('Not found', { status: 404 });

  const url = new URL(req.url);
  const date = url.searchParams.get('date') ?? undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Response('Bad date', { status: 400 });

  const email = await previewDigest({
    tradingDate: date,
    showValues: url.searchParams.get('values') === '1',
    appUrl: url.origin,
  });
  if (!email) {
    return new Response('No digest for that date — no market data (weekend, holiday or failed ingest), so nothing would be sent.', {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  if (url.searchParams.get('format') === 'text') {
    return new Response(email.text, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  return new Response(email.html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
