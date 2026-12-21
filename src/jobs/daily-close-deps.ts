/**
 * Real dependencies for the daily close job: Prisma (recipients, send log,
 * alert state) + Brevo. Kept apart from the pure orchestration in
 * ./daily-close.ts. G4: queries select only what a digest needs.
 */

import { Prisma } from '@prisma/client';
import { getPrismaClient } from '@/data/prisma-store';
import { loadDigestMarket } from '@/api/digest';
import { rowToRule, sectionsFromJson } from '@/api/notification-input';
import type { Alert } from '@/rules/alerts';
import { BrevoSender } from '@/notify/brevo';
import { createUnsubscribeToken } from '@/notify/unsubscribe';
import type { JobDeps, RecipientRecord, SendKind } from './daily-close';

/** A pending claim older than this is treated as a crashed run and may be retried. */
const STALE_CLAIM_MS = 15 * 60 * 1000;

const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function listRecipients(): Promise<RecipientRecord[]> {
  const users = await getPrismaClient().user.findMany({
    where: {
      emailVerified: { not: null }, // never email an unverified address
      OR: [{ notificationPref: { digestEnabled: true } }, { priceAlerts: { some: { active: true } } }],
    },
    select: {
      id: true,
      email: true,
      notificationPref: { select: { digestEnabled: true, sections: true, showPortfolioValues: true } },
      watchlist: { select: { ticker: true }, orderBy: { addedAt: 'asc' } },
      holdings: { select: { ticker: true, quantity: true } },
      priceAlerts: {
        where: { active: true },
        select: { id: true, kind: true, ticker: true, level: true, percent: true, daysBefore: true, lastFiredOn: true },
      },
    },
  });

  return users.map((u) => ({
    userId: u.id,
    email: u.email,
    digestEnabled: u.notificationPref?.digestEnabled ?? false,
    prefs: {
      sections: sectionsFromJson(u.notificationPref?.sections),
      showPortfolioValues: u.notificationPref?.showPortfolioValues ?? false,
    },
    watchlist: u.watchlist.map((w) => w.ticker),
    holdings: u.holdings.map((h) => ({ ticker: h.ticker, quantity: h.quantity.toNumber() })),
    alerts: u.priceAlerts.flatMap((a): Alert[] => {
      const rule = rowToRule(a);
      return rule ? [{ id: a.id, rule, active: true, lastFiredOn: a.lastFiredOn?.toISOString().slice(0, 10) }] : [];
    }),
  }));
}

export async function claim(userId: string, kind: SendKind, tradingDate: string, now = new Date()): Promise<boolean> {
  const db = getPrismaClient();
  const key = { userId, kind, tradingDate: asDate(tradingDate) };
  try {
    await db.notificationSend.create({ data: { ...key, status: 'pending', createdAt: now } });
    return true;
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
  }
  const existing = await db.notificationSend.findUnique({ where: { userId_kind_tradingDate: key } });
  if (!existing) return false;
  const retryable =
    existing.status === 'failed' || (existing.status === 'pending' && now.getTime() - existing.createdAt.getTime() > STALE_CLAIM_MS);
  if (!retryable) return false;
  // Compare-and-set on the row we saw, so two overlapping runs can't both take it.
  // createdAt doubles as "claimed at" for the stale-claim check.
  const res = await db.notificationSend.updateMany({
    where: { id: existing.id, status: existing.status, createdAt: existing.createdAt },
    data: { status: 'pending', createdAt: now, providerMessageId: null },
  });
  return res.count === 1;
}

export async function complete(
  userId: string,
  kind: SendKind,
  tradingDate: string,
  result: { status: 'sent' | 'failed'; messageId?: string | null },
): Promise<void> {
  await getPrismaClient().notificationSend.update({
    where: { userId_kind_tradingDate: { userId, kind, tradingDate: asDate(tradingDate) } },
    data: {
      status: result.status,
      providerMessageId: result.messageId ?? null,
      sentAt: result.status === 'sent' ? new Date() : null,
    },
  });
}

export async function markAlertsFired(alertIds: string[], tradingDate: string): Promise<void> {
  await getPrismaClient().priceAlert.updateMany({ where: { id: { in: alertIds } }, data: { lastFiredOn: asDate(tradingDate) } });
}

/** Wire real deps. `send: false` → no sender (dry run). */
export function realDeps(opts: { send: boolean; appUrl: string; log?: (m: string) => void }): JobDeps {
  return {
    loadMarket: (tradingDate) => loadDigestMarket({ tradingDate }),
    listRecipients,
    claim: (u, k, d) => claim(u, k, d),
    complete,
    markAlertsFired,
    sender: opts.send ? new BrevoSender(process.env.BREVO_API_KEY!, process.env.EMAIL_FROM!) : null,
    appUrl: opts.appUrl,
    unsubscribeUrl: (userId, stream) => `${opts.appUrl}/unsubscribe?t=${encodeURIComponent(createUnsubscribeToken(userId, stream))}`,
    now: () => new Date(),
    log: opts.log ?? ((m) => console.info(m)),
  };
}
