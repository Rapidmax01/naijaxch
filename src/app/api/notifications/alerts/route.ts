/**
 * Alerts API (auth required). GET lists the user's alerts (optionally for one
 * ticker); POST creates one. Thin handlers delegating to src/api.
 */

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getTier } from '@/billing/access';
import { createAlert, listAlerts, notificationsAvailable } from '@/api/notifications';
import { normaliseTicker, parseAlertInput } from '@/api/notification-input';

async function userId(): Promise<string | NextResponse> {
  if (!notificationsAvailable()) return NextResponse.json({ error: 'Notifications need the database.' }, { status: 503 });
  const session = await auth();
  return session?.user?.id ?? NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function GET(request: Request) {
  const uid = await userId();
  if (uid instanceof NextResponse) return uid;
  const raw = new URL(request.url).searchParams.get('ticker');
  const ticker = raw ? normaliseTicker(raw) : undefined;
  if (raw && !ticker) return NextResponse.json({ error: 'Unknown stock.' }, { status: 400 });
  return NextResponse.json({ alerts: await listAlerts(uid, ticker ?? undefined) });
}

export async function POST(request: Request) {
  const uid = await userId();
  if (uid instanceof NextResponse) return uid;
  const parsed = parseAlertInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const premium = (await getTier(uid)) === 'premium';
  const res = await createAlert(uid, parsed.value, premium);
  if (!res.ok) {
    const status = res.code === 'unknown-ticker' ? 400 : res.code === 'duplicate' ? 409 : 403;
    return NextResponse.json({ error: res.error, code: res.code }, { status });
  }
  return NextResponse.json({ alert: res.alert }, { status: 201 });
}
