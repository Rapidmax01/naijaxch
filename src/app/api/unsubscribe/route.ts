/**
 * POST /api/unsubscribe?t=<signed token> — no login needed (proposal 0011).
 * Handles both RFC 8058 one-click (mail client POSTs "List-Unsubscribe=One-Click")
 * and the confirm button on /unsubscribe (form POST → redirect back).
 * GET never unsubscribes: link scanners/prefetchers must not opt people out.
 */

import { NextResponse } from 'next/server';
import { verifyUnsubscribeToken } from '@/notify/unsubscribe';
import { unsubscribe } from '@/api/notifications';

export async function POST(request: Request) {
  const url = new URL(request.url);
  let token = url.searchParams.get('t') ?? '';
  const form = await request.formData().catch(() => null);
  if (!token && form) token = String(form.get('t') ?? '');
  const isOneClick = form?.get('List-Unsubscribe') === 'One-Click';

  const parsed = verifyUnsubscribeToken(token);
  if (!parsed) {
    return isOneClick
      ? new NextResponse('Invalid unsubscribe link.', { status: 400 })
      : NextResponse.redirect(new URL('/unsubscribe?error=1', url.origin), 303);
  }
  await unsubscribe(parsed.userId, parsed.stream);
  return isOneClick
    ? new NextResponse('Unsubscribed.', { status: 200 })
    : NextResponse.redirect(new URL(`/unsubscribe?done=${parsed.stream}`, url.origin), 303);
}
