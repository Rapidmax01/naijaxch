/**
 * Notification settings + alerts service (proposal 0011). Reads/writes the
 * notification_pref and price_alert tables. Route handlers stay thin and
 * delegate here (layering rule).
 *
 * G4: user data, never logged. Every query is scoped by userId, so one user can
 * never read or change another's alerts. Consent: turning the digest on stamps
 * digest_consent_at (NDPA record); turning it off clears it.
 */

import { getPrismaClient } from '@/data/prisma-store';
import { dataStore } from '@/data';
import type { AlertRule } from '@/rules/alerts';
import type { DigestSections } from './digest';
import {
  alertAllowance,
  rowToRule,
  ruleToRow,
  sameRule,
  sectionsFromJson,
  type PrefsInput,
} from './notification-input';

export interface NotificationSettings {
  digestEnabled: boolean;
  digestConsentAt: string | null;
  sections: DigestSections;
  showPortfolioValues: boolean;
}

export interface AlertView {
  id: string;
  rule: AlertRule;
  active: boolean;
  createdAt: string;
}

export type CreateAlertResult =
  | { ok: true; alert: AlertView }
  | { ok: false; code: 'unknown-ticker' | 'duplicate' | 'limit' | 'max'; error: string };

/** Notifications need the database (accounts); the fixture store has none. */
export function notificationsAvailable(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

const DEFAULTS: NotificationSettings = {
  digestEnabled: false,
  digestConsentAt: null,
  sections: { watchlist: true, portfolio: true, market: true, filings: true, dates: true },
  showPortfolioValues: false,
};

export async function getNotificationSettings(userId: string): Promise<NotificationSettings> {
  const row = await getPrismaClient().notificationPref.findUnique({ where: { userId } });
  if (!row) return DEFAULTS;
  return {
    digestEnabled: row.digestEnabled,
    digestConsentAt: row.digestConsentAt?.toISOString() ?? null,
    sections: sectionsFromJson(row.sections),
    showPortfolioValues: row.showPortfolioValues,
  };
}

export async function saveNotificationSettings(userId: string, input: PrefsInput): Promise<NotificationSettings> {
  const db = getPrismaClient();
  const current = await db.notificationPref.findUnique({ where: { userId }, select: { digestEnabled: true, digestConsentAt: true } });
  // Stamp consent on the off→on transition; keep the original stamp while it stays on; clear on opt-out.
  const digestConsentAt = input.digestEnabled
    ? current?.digestEnabled && current.digestConsentAt
      ? current.digestConsentAt
      : new Date()
    : null;
  const data = {
    digestEnabled: input.digestEnabled,
    digestConsentAt,
    sections: { ...input.sections },
    showPortfolioValues: input.showPortfolioValues,
  };
  await db.notificationPref.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return getNotificationSettings(userId);
}

function toView(row: {
  id: string;
  kind: string;
  ticker: string;
  level: { toString(): string } | null;
  percent: { toString(): string } | null;
  daysBefore: number | null;
  active: boolean;
  createdAt: Date;
}): AlertView | null {
  const rule = rowToRule(row);
  return rule ? { id: row.id, rule, active: row.active, createdAt: row.createdAt.toISOString() } : null;
}

export async function listAlerts(userId: string, ticker?: string): Promise<AlertView[]> {
  const rows = await getPrismaClient().priceAlert.findMany({
    where: { userId, ...(ticker ? { ticker } : {}) },
    orderBy: [{ ticker: 'asc' }, { createdAt: 'asc' }],
  });
  return rows.map(toView).filter((a): a is AlertView => a != null);
}

async function counts(userId: string): Promise<{ active: number; total: number }> {
  const db = getPrismaClient();
  const [active, total] = await Promise.all([
    db.priceAlert.count({ where: { userId, active: true } }),
    db.priceAlert.count({ where: { userId } }),
  ]);
  return { active, total };
}

export async function createAlert(userId: string, rule: AlertRule, premium: boolean): Promise<CreateAlertResult> {
  if (!(await dataStore.getCompany(rule.ticker))) {
    return { ok: false, code: 'unknown-ticker', error: 'Unknown stock.' };
  }
  const existing = await listAlerts(userId, rule.ticker);
  if (existing.some((a) => sameRule(a.rule, rule))) {
    return { ok: false, code: 'duplicate', error: 'You already have this alert.' };
  }
  const c = await counts(userId);
  const allowed = alertAllowance(c.active, c.total, premium);
  if (!allowed.ok) return allowed;

  const row = await getPrismaClient().priceAlert.create({ data: { userId, ...ruleToRow(rule) } });
  return { ok: true, alert: toView(row)! };
}

/** Pause/resume. Resuming counts against the active-alert allowance. */
export async function setAlertActive(
  userId: string,
  id: string,
  active: boolean,
  premium: boolean,
): Promise<{ ok: true } | { ok: false; code: 'not-found' | 'limit' | 'max'; error: string }> {
  const db = getPrismaClient();
  const alert = await db.priceAlert.findFirst({ where: { id, userId }, select: { active: true } });
  if (!alert) return { ok: false, code: 'not-found', error: 'Alert not found.' };
  if (active && !alert.active) {
    const c = await counts(userId);
    const allowed = alertAllowance(c.active, 0, premium); // total unchanged by a resume
    if (!allowed.ok) return allowed;
  }
  await db.priceAlert.updateMany({ where: { id, userId }, data: { active } });
  return { ok: true };
}

/**
 * One-click unsubscribe (signed link, no login). 'digest' turns the digest off
 * and clears the consent stamp; 'alerts' pauses every alert. Idempotent; a
 * deleted account is simply a no-op.
 */
export async function unsubscribe(userId: string, stream: 'digest' | 'alerts'): Promise<void> {
  const db = getPrismaClient();
  if (stream === 'alerts') {
    await db.priceAlert.updateMany({ where: { userId, active: true }, data: { active: false } });
    return;
  }
  await db.notificationPref.updateMany({ where: { userId }, data: { digestEnabled: false, digestConsentAt: null } });
}

export async function deleteAlert(userId: string, id: string): Promise<boolean> {
  const res = await getPrismaClient().priceAlert.deleteMany({ where: { id, userId } });
  return res.count > 0;
}
