/**
 * One alert (auth required): PATCH { active } pauses/resumes, DELETE removes.
 * Scoped by user in the service, so another user's id simply isn't found.
 */

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getTier } from '@/billing/access';
import { deleteAlert, notificationsAvailable, setAlertActive } from '@/api/notifications';

async function userId(): Promise<string | NextResponse> {
  if (!notificationsAvailable()) return NextResponse.json({ error: 'Notifications need the database.' }, { status: 503 });
  const session = await auth();
  return session?.user?.id ?? NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const uid = await userId();
  if (uid instanceof NextResponse) return uid;
  const body = (await request.json().catch(() => null)) as { active?: unknown } | null;
  if (typeof body?.active !== 'boolean') return NextResponse.json({ error: 'active must be true or false.' }, { status: 400 });
  const premium = (await getTier(uid)) === 'premium';
  const res = await setAlertActive(uid, params.id, body.active, premium);
  if (!res.ok) return NextResponse.json({ error: res.error, code: res.code }, { status: res.code === 'not-found' ? 404 : 403 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const uid = await userId();
  if (uid instanceof NextResponse) return uid;
  if (!(await deleteAlert(uid, params.id))) return NextResponse.json({ error: 'Alert not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
