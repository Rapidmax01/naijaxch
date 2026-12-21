/**
 * Daily close digest email (proposal 0011) — HTML + plain-text rendering.
 *
 * Presentation only: every figure arrives pre-computed in the DigestModel
 * (G1) and is formatted with the site's formatters (TS3). Copy is factual —
 * "your alert level", never "time to buy/sell" (G2). Every email carries the
 * mandatory disclaimer and the data-provenance note (sample vs licensed, G3).
 * No user PII is rendered beyond the user's own watchlist/portfolio figures.
 */

import { formatCompact, formatDate, formatNaira, formatPct } from '@/series/format';
import type { DigestModel } from '@/api/digest';
import type { FiredAlert } from '@/rules/alerts';
import type { CorporateAction } from '@/data/types';

export const DIGEST_DISCLAIMER = 'Automated, general information — not personalised advice.';

export function dataNote(sampleData: boolean): string {
  return sampleData
    ? 'Sample data only — placeholder figures until the licensed NGX delayed/EOD feed is wired.'
    : 'NGX end-of-day data, shown under licence.';
}

export interface RenderOptions {
  /** Absolute app URL, e.g. https://naijaxch.com (no trailing slash). */
  appUrl: string;
  /** One-click unsubscribe link (signed token — D-F). */
  unsubscribeUrl: string;
  /** 'alerts' = alerts-only email for users who haven't turned on the digest. */
  kind?: 'digest' | 'alerts';
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const UP = '#047857';
const DOWN = '#b91c1c';
const MUTED = '#64748b';
const INK = '#0f172a';

function pctColor(p: number | null): string {
  if (p == null || p === 0) return MUTED;
  return p > 0 ? UP : DOWN;
}

function pctText(p: number | null): string {
  return p == null ? 'no trade' : formatPct(p);
}

function actionLabel(a: CorporateAction): string {
  const { newShares, perHeld } = a.terms;
  if (a.type === 'split') return `share split (${newShares} new for every ${perHeld} held)`;
  if (a.type === 'bonus') return `bonus issue (${newShares} new for every ${perHeld} held)`;
  return `rights issue (${newShares} new for every ${perHeld} held)`;
}

/** One factual sentence per fired alert. */
export function alertSentence(a: FiredAlert, name: (t: string) => string): string {
  switch (a.kind) {
    case 'price-above':
      return `${a.ticker} closed at ${formatNaira(a.close)}, above your alert level of ${formatNaira(Number(a.level))}.`;
    case 'price-below':
      return `${a.ticker} closed at ${formatNaira(a.close)}, below your alert level of ${formatNaira(Number(a.level))}.`;
    case 'day-move':
      return `${a.ticker} moved ${formatPct(a.changePct)} today to ${formatNaira(a.close)} (your alert: moves of ${a.threshold}% or more).`;
    case 'new-filing':
      return `New filing from ${name(a.ticker)}: ${a.filing.title}.`;
    case 'ca-upcoming':
      return `${name(a.ticker)}: ${actionLabel(a.action)} — ex-date ${formatDate(a.action.exDate)}, in ${a.daysUntil} day${a.daysUntil === 1 ? '' : 's'}.`;
  }
}

export function digestSubject(m: DigestModel, kind: 'digest' | 'alerts' = 'digest'): string {
  if (kind === 'alerts') {
    return `NaijaXch · ${m.alerts.length} alert${m.alerts.length === 1 ? '' : 's'} at the close, ${formatDate(m.tradingDate)}`;
  }
  const parts = [`NaijaXch · Market close, ${formatDate(m.tradingDate)}`];
  if (m.watchlist?.avgPct != null) parts[0] += `: your watchlist ${formatPct(m.watchlist.avgPct)}`;
  if (m.alerts.length > 0) parts.push(`${m.alerts.length} alert${m.alerts.length === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

export function renderDigestEmail(m: DigestModel, opts: RenderOptions): RenderedEmail {
  const name = (t: string) => m.names[t] ?? t;
  const stockUrl = (t: string) => `${opts.appUrl}/stocks/${encodeURIComponent(t)}`;
  const kind = opts.kind ?? 'digest';
  const subject = digestSubject(m, kind);

  const html: string[] = [];
  const text: string[] = [];

  const h2 = (title: string) => {
    html.push(`<h2 style="font-size:15px;margin:28px 0 8px;color:${INK};letter-spacing:.02em;text-transform:uppercase">${esc(title)}</h2>`);
    text.push('', title.toUpperCase());
  };
  const pctSpan = (p: number | null) =>
    `<span style="color:${pctColor(p)};font-weight:600">${esc(pctText(p))}</span>`;
  const tickerLink = (t: string) =>
    `<a href="${esc(stockUrl(t))}" style="color:${INK};font-weight:600;text-decoration:none">${esc(t)}</a>`;

  // Alerts first — they're what the user explicitly asked for.
  if (m.alerts.length > 0) {
    h2('Your alerts');
    html.push('<ul style="padding-left:18px;margin:0">');
    for (const a of m.alerts) {
      const s = alertSentence(a, name);
      html.push(`<li style="margin:4px 0">${esc(s)}</li>`);
      text.push(`- ${s}`);
    }
    html.push('</ul>');
  }

  if (m.watchlist) {
    const w = m.watchlist;
    h2('Your watchlist today');
    const summary = `${w.up} up, ${w.down} down${w.flat ? `, ${w.flat} unchanged` : ''}${w.avgPct != null ? ` · average ${formatPct(w.avgPct)}` : ''}`;
    html.push(`<p style="margin:0 0 8px;color:${MUTED}">${esc(summary)}</p>`);
    text.push(summary);
    html.push('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">');
    for (const r of w.rows) {
      html.push(
        `<tr style="border-top:1px solid #e2e8f0"><td style="padding:6px 0">${tickerLink(r.ticker)}<br><span style="color:${MUTED};font-size:12px">${esc(r.name)}</span></td>` +
          `<td style="padding:6px 0;text-align:right">${esc(formatNaira(r.close))}</td>` +
          `<td style="padding:6px 0 6px 12px;text-align:right;width:80px">${pctSpan(r.changePct)}</td></tr>`,
      );
      text.push(`  ${r.ticker.padEnd(12)} ${formatNaira(r.close).padStart(12)}  ${pctText(r.changePct)}`);
    }
    html.push('</table>');
  }

  if (m.portfolio) {
    const p = m.portfolio;
    h2('Your portfolio');
    const lines = [
      `Today: ${pctText(p.dayPct)}${p.dayChange != null ? ` (${p.dayChange >= 0 ? '+' : ''}${formatNaira(p.dayChange)})` : ''}`,
      `Year to date: ${p.ytdPct == null ? '—' : formatPct(p.ytdPct)}`,
      ...(p.value != null ? [`Value: ${formatNaira(p.value)}`] : []),
      `${p.holdings} holding${p.holdings === 1 ? '' : 's'}`,
    ];
    html.push(
      `<p style="margin:0">Today: ${pctSpan(p.dayPct)}${p.dayChange != null ? ` <span style="color:${MUTED}">(${esc((p.dayChange >= 0 ? '+' : '') + formatNaira(p.dayChange))})</span>` : ''}` +
        ` &nbsp;·&nbsp; Year to date: ${p.ytdPct == null ? '—' : pctSpan(p.ytdPct)}</p>` +
        (p.value != null ? `<p style="margin:4px 0 0">Value: <strong>${esc(formatNaira(p.value))}</strong></p>` : '') +
        `<p style="margin:4px 0 0;color:${MUTED};font-size:12px">${p.holdings} holding${p.holdings === 1 ? '' : 's'} · <a href="${esc(opts.appUrl)}/portfolio" style="color:${MUTED}">open portfolio</a></p>`,
    );
    text.push(...lines);
  }

  // Items the user's own alerts already reported aren't repeated below.
  const alertedFilings = new Set(m.alerts.flatMap((a) => (a.kind === 'new-filing' ? [a.filing.sourceUrl] : [])));
  const alertedActions = new Set(m.alerts.flatMap((a) => (a.kind === 'ca-upcoming' ? [`${a.ticker}|${a.action.exDate}`] : [])));
  const filings = (m.filings ?? []).filter((f) => !alertedFilings.has(f.sourceUrl));
  const upcoming = (m.upcoming ?? []).filter((a) => !alertedActions.has(`${a.ticker}|${a.exDate}`));

  if (filings.length > 0) {
    h2('New filings');
    html.push('<ul style="padding-left:18px;margin:0">');
    for (const f of filings) {
      html.push(`<li style="margin:4px 0"><strong>${esc(f.ticker)}</strong> — <a href="${esc(f.sourceUrl)}" style="color:${INK}">${esc(f.title)}</a></li>`);
      text.push(`- ${f.ticker}: ${f.title} — ${f.sourceUrl}`);
    }
    html.push('</ul>');
  }

  if (upcoming.length > 0) {
    h2('Coming up (next 7 days)');
    html.push('<ul style="padding-left:18px;margin:0">');
    for (const a of upcoming) {
      const s = `${a.ticker}: ${actionLabel(a)} — ex-date ${formatDate(a.exDate)} (in ${a.daysUntil} day${a.daysUntil === 1 ? '' : 's'})`;
      html.push(`<li style="margin:4px 0">${esc(s)}</li>`);
      text.push(`- ${s}`);
    }
    html.push('</ul>');
  }

  if (m.market) {
    const mk = m.market;
    h2('Market today');
    if (mk.benchmarkDayPct != null) {
      html.push(`<p style="margin:0 0 8px">NGX sample average (equal-weight, not the official ASI): ${pctSpan(mk.benchmarkDayPct)}</p>`);
      text.push(`NGX sample average (equal-weight, not the official ASI): ${formatPct(mk.benchmarkDayPct)}`);
    }
    const list = (title: string, rows: typeof mk.gainers, showVolume = false) => {
      if (rows.length === 0) return;
      html.push(`<p style="margin:10px 0 4px;color:${MUTED};font-size:12px;text-transform:uppercase">${esc(title)}</p>`);
      text.push(`${title}:`);
      for (const r of rows) {
        const extra = showVolume ? ` · ${formatCompact(r.volume)} shares` : '';
        html.push(`<div style="margin:2px 0">${tickerLink(r.ticker)} ${esc(formatNaira(r.price))} ${pctSpan(r.changePct)}<span style="color:${MUTED}">${esc(extra)}</span></div>`);
        text.push(`  ${r.ticker} ${formatNaira(r.price)} ${formatPct(r.changePct)}${extra}`);
      }
    };
    list('Top gainers', mk.gainers);
    list('Top losers', mk.losers);
    list('Most traded', mk.mostActive, true);
  }

  const footer = [
    DIGEST_DISCLAIMER,
    dataNote(m.sampleData),
    kind === 'alerts'
      ? 'You get this email because you set alerts on NaijaXch. Unsubscribing pauses all your alerts.'
      : 'You get this email because you turned on the daily close digest.',
  ];
  text.push('', '—', ...footer, `Unsubscribe: ${opts.unsubscribeUrl}`, `Email settings: ${opts.appUrl}/account`);

  const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f7f5ef;font-family:Helvetica,Arial,sans-serif;color:${INK};font-size:14px;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;padding:28px">
<tr><td>
<div style="font-size:12px;color:${UP};font-weight:700;letter-spacing:.08em">NAIJAXCH · ${kind === 'alerts' ? 'YOUR ALERTS' : 'MARKET CLOSE'}</div>
<h1 style="font-size:22px;margin:4px 0 0">${esc(formatDate(m.tradingDate))}</h1>
${m.sampleData ? `<p style="margin:8px 0 0;padding:6px 10px;background:#fef3c7;border-radius:6px;font-size:12px;color:#92400e">${esc(dataNote(true))}</p>` : ''}
${html.join('\n')}
<hr style="border:none;border-top:1px solid #e2e8f0;margin:28px 0 12px">
<p style="margin:0;color:${MUTED};font-size:12px">${footer.map(esc).join('<br>')}</p>
<p style="margin:8px 0 0;font-size:12px"><a href="${esc(opts.unsubscribeUrl)}" style="color:${MUTED}">Unsubscribe</a> · <a href="${esc(opts.appUrl)}/account" style="color:${MUTED}">Email settings</a></p>
</td></tr></table></td></tr></table>
</body></html>`;

  return { subject, html: body, text: [`${subject}`, ...text].join('\n') };
}
