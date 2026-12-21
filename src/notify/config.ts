/**
 * Is real digest sending allowed? Every condition must hold, or the job runs
 * as a dry run / refuses. Off by default: sending real email to users is an
 * explicit switch, not a side effect of configuring Brevo.
 *
 * Licence (G3, proposal 0011 D-H): emailing NGX prices is redistribution too.
 * Once real (licensed) data is live, sending also needs
 * NGX_EMAIL_REDISTRIBUTION=granted, set only when the NGX agreement covers email.
 */

import { usingSampleData } from '@/config/license';
import { unsubscribeConfigured } from './unsubscribe';

export function digestSendingBlockers(): string[] {
  const env = process.env;
  const blockers: string[] = [];
  if (env.DIGEST_SEND_ENABLED !== 'true') blockers.push('DIGEST_SEND_ENABLED is not "true"');
  if (!env.DATABASE_URL) blockers.push('DATABASE_URL is not set (recipients live in the database)');
  if (!env.BREVO_API_KEY) blockers.push('BREVO_API_KEY is not set');
  if (!env.EMAIL_FROM) blockers.push('EMAIL_FROM is not set');
  if (!unsubscribeConfigured()) blockers.push('UNSUBSCRIBE_SECRET is not set (min 32 characters)');
  if (!appUrl()) blockers.push('NEXT_PUBLIC_APP_URL is not an absolute http(s) URL');
  if (!usingSampleData() && env.NGX_EMAIL_REDISTRIBUTION !== 'granted') {
    blockers.push('live NGX data: NGX_EMAIL_REDISTRIBUTION is not "granted" (licence must cover email)');
  }
  return blockers;
}

/** Absolute app URL for links in emails, without trailing slash; null if unusable. */
export function appUrl(): string | null {
  const raw = (process.env.NEXT_PUBLIC_APP_URL ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+/.test(raw) ? raw : null;
}
