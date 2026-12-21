/**
 * Digest settings API (auth required). Thin handlers — validation in
 * src/api/notification-input.ts, persistence in src/api/notifications.ts.
 */

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getNotificationSettings, notificationsAvailable, saveNotificationSettings } from '@/api/notifications';
import { parsePrefsInput } from '@/api/notification-input';

async function userId(): Promise<string | NextResponse> {
  if (!notificationsAvailable()) return NextResponse.json({ error: 'Notifications need the database.' }, { status: 503 });
  const session = await auth();
  return session?.user?.id ?? NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function GET() {
  const uid = await userId();
  if (uid instanceof NextResponse) return uid;
  return NextResponse.json({ settings: await getNotificationSettings(uid) });
}

export async function PUT(request: Request) {
  const uid = await userId();
  if (uid instanceof NextResponse) return uid;
  const parsed = parsePrefsInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json({ settings: await saveNotificationSettings(uid, parsed.value) });
}
