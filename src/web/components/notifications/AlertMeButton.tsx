'use client';

/**
 * "Alert me" — create an end-of-day alert for one stock (proposal 0011).
 * Signed out: links to sign-in (alerts live on the account, G4).
 * Alerts are checked once a day after the NGX close (G3) and reported in the
 * user's daily email. Copy is factual — the user's own level, never advice (G2).
 */

import { useCallback, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import type { AlertView } from '@/api/notifications';
import { ALERT_KINDS, DEFAULT_DAYS_BEFORE, type AlertKind } from '@/api/notification-input';
import { formatNaira } from '@/series/format';
import { KIND_LABELS, describeRule } from './alertCopy';
import s from './notifications.module.css';

interface Props {
  ticker: string;
  /** Latest close (₦), used to pre-fill price levels. */
  price?: number;
  compact?: boolean;
}

export function AlertMeButton({ ticker, price, compact = false }: Props) {
  const { status } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<AlertKind>('price-above');
  const [level, setLevel] = useState(price != null ? price.toFixed(2) : '');
  const [percent, setPercent] = useState('5');
  const [daysBefore, setDaysBefore] = useState(String(DEFAULT_DAYS_BEFORE));
  const [alerts, setAlerts] = useState<AlertView[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; upgrade?: boolean } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/notifications/alerts?ticker=${encodeURIComponent(ticker)}`);
    if (res.status === 503) {
      setMessage({ ok: false, text: 'Alerts need the database, which isn’t connected right now.' });
      setAlerts([]);
      return;
    }
    const data = (await res.json().catch(() => ({}))) as { alerts?: AlertView[] };
    setAlerts(data.alerts ?? []);
  }, [ticker]);

  const triggerClass = `${s.trigger}${compact ? ` ${s.triggerCompact}` : ''}`;
  const label = compact ? '🔔' : '🔔 Alert me';

  if (status === 'unauthenticated') {
    return (
      <a className={triggerClass} href="/login" title="Sign in to set alerts" aria-label={`Sign in to set an alert for ${ticker}`}>
        {label}
      </a>
    );
  }

  function open() {
    setMessage(null);
    dialog.current?.showModal();
    void load();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const body: Record<string, unknown> = { ticker, kind };
    if (kind === 'price-above' || kind === 'price-below') body.level = level;
    if (kind === 'day-move') body.percent = percent;
    if (kind === 'ca-upcoming') body.daysBefore = daysBefore;
    const res = await fetch('/api/notifications/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(false);
    if (!res) return setMessage({ ok: false, text: 'Network error — try again.' });
    const data = (await res.json().catch(() => ({}))) as { alert?: AlertView; error?: string; code?: string };
    if (res.ok && data.alert) {
      setAlerts((a) => [...(a ?? []), data.alert!]);
      setMessage({ ok: true, text: `Alert set: ${describeRule(data.alert.rule)}.` });
    } else {
      setMessage({ ok: false, text: data.error ?? 'Could not set the alert.', upgrade: data.code === 'limit' });
    }
  }

  async function remove(id: string) {
    const res = await fetch(`/api/notifications/alerts/${id}`, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) setAlerts((a) => (a ?? []).filter((x) => x.id !== id));
  }

  return (
    <>
      <button type="button" className={triggerClass} onClick={open} disabled={status === 'loading'} aria-label={`Set an alert for ${ticker}`}>
        {label}
      </button>
      <dialog ref={dialog} className={s.dialog} aria-labelledby={`alert-title-${ticker}`}>
        <div className={s.dialogHead}>
          <h2 id={`alert-title-${ticker}`} className={s.dialogTitle}>Alert me about {ticker}</h2>
          <button type="button" className={s.close} onClick={() => dialog.current?.close()} aria-label="Close">×</button>
        </div>

        <form className={s.form} onSubmit={submit}>
          <label className={s.field}>
            <span>Tell me when {ticker}…</span>
            <select className={s.select} value={kind} onChange={(e) => setKind(e.target.value as AlertKind)}>
              {ALERT_KINDS.map((k) => (
                <option key={k} value={k}>{KIND_LABELS[k]}</option>
              ))}
            </select>
          </label>

          {(kind === 'price-above' || kind === 'price-below') && (
            <label className={s.field}>
              <span>Price (₦)</span>
              <input className={s.input} inputMode="decimal" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="e.g. 42.50" required />
              {price != null && <p className={s.hint}>Latest close: {formatNaira(price)}. Checked on the end-of-day close.</p>}
            </label>
          )}
          {kind === 'day-move' && (
            <label className={s.field}>
              <span>Daily move of at least</span>
              <div className={s.inputRow}>
                <input className={s.input} inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} required />
                <span>% up or down</span>
              </div>
            </label>
          )}
          {kind === 'ca-upcoming' && (
            <label className={s.field}>
              <span>Remind me this many days before the ex-date</span>
              <input className={s.input} type="number" min={1} max={60} value={daysBefore} onChange={(e) => setDaysBefore(e.target.value)} required />
            </label>
          )}
          {kind === 'new-filing' && <p className={s.hint}>You’ll hear about each new NGX filing from {ticker}.</p>}

          <div className={s.actions}>
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Set alert'}</button>
            {message && (
              <p className={message.ok ? s.ok : s.error} role="status">
                {message.text} {message.upgrade && <a href="/pricing">See Premium</a>}
              </p>
            )}
          </div>
        </form>

        {alerts && alerts.length > 0 && (
          <div className={s.existing}>
            <h3>Your alerts for {ticker}</h3>
            <ul className={s.list}>
              {alerts.map((a) => (
                <li key={a.id} className={s.item}>
                  <span className={a.active ? undefined : s.paused}>{describeRule(a.rule)}{a.active ? '' : ' (paused)'}</span>
                  <button type="button" className={s.linkBtn} onClick={() => remove(a.id)}>Remove</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className={s.footer}>
          Checked once a day after the NGX close and included in your daily email. Not personalised advice.{' '}
          <a href="/account/notifications">Manage all alerts</a>
        </p>
      </dialog>
    </>
  );
}
