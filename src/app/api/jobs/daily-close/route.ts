/**
 * POST /api/jobs/daily-close — run the daily close job (proposal 0011).
 * Called by the scheduler with `Authorization: Bearer <CRON_SECRET>`.
 *   ?dryRun=1          build everything, send nothing (always allowed)
 *   ?date=YYYY-MM-DD   run for a specific trading day (bypasses the "today" check)
 * A live run is refused (503) unless every sending switch is on — see
 * src/notify/config.ts. Responds with counts only (G4).
 */

import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { runDailyClose } from '@/jobs/daily-close';
import { realDeps } from '@/jobs/daily-close-deps';
import { appUrl, digestSendingBlockers } from '@/notify/config';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? '';
  if (secret.length < 32) return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const dryRun = url.searchParams.get('dryRun') === '1';
  const date = url.searchParams.get('date') ?? undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'Bad date' }, { status: 400 });

  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'No database configured.' }, { status: 503 });
  const base = appUrl();
  if (!base) return NextResponse.json({ error: 'NEXT_PUBLIC_APP_URL is not set.' }, { status: 503 });
  if (!dryRun) {
    const blockers = digestSendingBlockers();
    if (blockers.length > 0) return NextResponse.json({ error: 'Sending is not enabled.', blockers }, { status: 503 });
  }

  const summary = await runDailyClose(realDeps({ send: !dryRun, appUrl: base }), { tradingDate: date, dryRun });
  return NextResponse.json(summary);
}
