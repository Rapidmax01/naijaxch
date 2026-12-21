/**
 * Daily close job (proposal 0011): build and send the digest / alert emails
 * for one trading day. Pure orchestration — every side effect comes in through
 * `JobDeps`, so the logic is tested with fakes (see daily-close.test.ts) and the
 * Prisma/Brevo wiring lives in ./daily-close-deps.ts.
 *
 * Guarantees:
 * - No data for today (weekend, public holiday, failed ingest) → send nothing.
 * - Idempotent: one email per (user, kind, trading day). A retried or
 *   overlapping run can't double-send; failed sends are retried next run.
 * - Dry run builds everything and sends nothing.
 * - Logs carry counts and reasons only — never addresses or holdings (G4).
 */

import { buildDigest, type DigestMarket, type DigestPrefs } from '@/api/digest';
import type { Holding } from '@/series/portfolio';
import type { Alert } from '@/rules/alerts';
import { renderDigestEmail, type RenderedEmail } from '@/web/email/digest';
import type { Sender } from '@/notify/brevo';
import type { UnsubscribeStream } from '@/notify/unsubscribe';

export type SendKind = 'digest' | 'alert';

export interface RecipientRecord {
  userId: string;
  email: string;
  digestEnabled: boolean;
  prefs: DigestPrefs;
  watchlist: string[];
  holdings: Holding[];
  /** Active alerts only. */
  alerts: Alert[];
}

export interface JobDeps {
  loadMarket(tradingDate?: string): Promise<DigestMarket | null>;
  listRecipients(): Promise<RecipientRecord[]>;
  /** Claim the (user, kind, day) send slot. false = already sent / in flight elsewhere. */
  claim(userId: string, kind: SendKind, tradingDate: string): Promise<boolean>;
  complete(userId: string, kind: SendKind, tradingDate: string, result: { status: 'sent' | 'failed'; messageId?: string | null }): Promise<void>;
  markAlertsFired(alertIds: string[], tradingDate: string): Promise<void>;
  /** null in a dry run. */
  sender: Sender | null;
  appUrl: string;
  unsubscribeUrl(userId: string, stream: UnsubscribeStream): string;
  now(): Date;
  log(message: string): void;
  /** Dry-run hook (e.g. write previews to disk). */
  onPreview?(email: RenderedEmail, kind: SendKind, index: number): void | Promise<void>;
}

export interface JobOptions {
  /** Build for a specific trading day (bypasses the "today" check). */
  tradingDate?: string;
  dryRun: boolean;
}

export interface JobSummary {
  status: 'ok' | 'skipped';
  reason?: 'no-data' | 'no-data-today';
  tradingDate: string | null;
  dryRun: boolean;
  recipients: number;
  /** Emails built (dry run) or attempted (live). */
  built: number;
  sent: number;
  /** Recipients with nothing to say today (e.g. alerts-only users, no alert fired). */
  nothingToSend: number;
  alreadySent: number;
  failed: number;
}

/** Today's date in Lagos (WAT, UTC+1, no DST) — the NGX trading calendar day. */
export function lagosToday(now: Date): string {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

const NO_SECTIONS = { watchlist: false, portfolio: false, market: false, filings: false, dates: false };

export async function runDailyClose(deps: JobDeps, opts: JobOptions): Promise<JobSummary> {
  const summary: JobSummary = {
    status: 'ok',
    tradingDate: null,
    dryRun: opts.dryRun,
    recipients: 0,
    built: 0,
    sent: 0,
    nothingToSend: 0,
    alreadySent: 0,
    failed: 0,
  };

  const market = await deps.loadMarket(opts.tradingDate);
  if (!market) return { ...summary, status: 'skipped', reason: 'no-data' };
  summary.tradingDate = market.tradingDate;

  // Only send for TODAY's close unless a date was asked for explicitly: a stale
  // latest day means the market was closed or ingestion failed (G3: never stale numbers as new).
  if (!opts.tradingDate && market.tradingDate !== lagosToday(deps.now())) {
    deps.log(`daily-close: latest data is ${market.tradingDate}, not today — nothing sent`);
    return { ...summary, status: 'skipped', reason: 'no-data-today' };
  }

  const recipients = await deps.listRecipients();
  summary.recipients = recipients.length;
  const date = market.tradingDate;

  for (const r of recipients) {
    const kind: SendKind = r.digestEnabled ? 'digest' : 'alert';
    const prefs: DigestPrefs = r.digestEnabled ? r.prefs : { ...r.prefs, sections: NO_SECTIONS };
    const model = buildDigest({ watchlist: r.watchlist, holdings: r.holdings, alerts: r.alerts, prefs }, market);
    if (!model || (kind === 'alert' && model.alerts.length === 0)) {
      summary.nothingToSend++;
      continue;
    }

    const stream: UnsubscribeStream = kind === 'digest' ? 'digest' : 'alerts';
    const email = renderDigestEmail(model, {
      appUrl: deps.appUrl,
      unsubscribeUrl: deps.unsubscribeUrl(r.userId, stream),
      kind: kind === 'digest' ? 'digest' : 'alerts',
    });
    summary.built++;

    if (opts.dryRun || !deps.sender) {
      await deps.onPreview?.(email, kind, summary.built);
      continue;
    }

    if (!(await deps.claim(r.userId, kind, date))) {
      summary.alreadySent++;
      continue;
    }
    try {
      const { messageId } = await deps.sender.send({
        to: r.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        unsubscribeUrl: deps.unsubscribeUrl(r.userId, stream),
        tag: kind === 'digest' ? 'daily-digest' : 'daily-alerts',
      });
      await deps.complete(r.userId, kind, date, { status: 'sent', messageId });
      summary.sent++;
      const fired = [...new Set(model.alerts.map((a) => a.alertId))];
      if (fired.length > 0) await deps.markAlertsFired(fired, date);
    } catch (err) {
      summary.failed++;
      await deps.complete(r.userId, kind, date, { status: 'failed' }).catch(() => {});
      deps.log(`daily-close: one send failed — ${err instanceof Error ? err.message : 'unknown error'}`); // no address (G4)
    }
  }

  deps.log(
    `daily-close ${date}${opts.dryRun ? ' (dry run)' : ''}: ${summary.recipients} recipients, ${summary.built} built, ${summary.sent} sent, ` +
      `${summary.alreadySent} already sent, ${summary.nothingToSend} nothing to send, ${summary.failed} failed`,
  );
  return summary;
}
