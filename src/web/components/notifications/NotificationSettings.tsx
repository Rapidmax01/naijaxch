'use client';

/**
 * Notification settings (proposal 0011): daily close digest opt-in + the
 * user's alerts. Opt-in is explicit and off by default (NDPA consent); the
 * consent time is recorded server-side. Every figure in the digest is computed
 * from data (G1) and is general information only (G2).
 */

import { useState } from 'react';
import type { AlertView, NotificationSettings as Settings } from '@/api/notifications';
import type { DigestSections } from '@/api/digest';
import { describeRule } from './alertCopy';
import s from './notifications.module.css';

const SECTION_LABELS: Record<keyof DigestSections, { label: string; help: string }> = {
  watchlist: { label: 'My watchlist', help: 'Close and day change for each name' },
  portfolio: { label: 'My portfolio', help: 'Day and year-to-date % change' },
  market: { label: 'Market movers', help: 'Top gainers, losers and most traded' },
  filings: { label: 'New filings', help: 'NGX disclosures from names I follow' },
  dates: { label: 'Upcoming dates', help: 'Bonus, split and rights ex-dates' },
};

interface Props {
  initial: Settings;
  initialAlerts: AlertView[];
  names: Record<string, string>;
  premium: boolean;
  freeLimit: number;
}

export function NotificationSettings({ initial, initialAlerts, names, premium, freeLimit }: Props) {
  const [settings, setSettings] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [alerts, setAlerts] = useState(initialAlerts);
  const [alertError, setAlertError] = useState<string | null>(null);

  const dirty = JSON.stringify({ ...settings, digestConsentAt: null }) !== JSON.stringify({ ...saved, digestConsentAt: null });
  const active = alerts.filter((a) => a.active).length;

  async function save() {
    setSaving(true);
    setStatus(null);
    const res = await fetch('/api/notifications/prefs', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        digestEnabled: settings.digestEnabled,
        sections: settings.sections,
        showPortfolioValues: settings.showPortfolioValues,
      }),
    }).catch(() => null);
    setSaving(false);
    const data = (await res?.json().catch(() => ({}))) as { settings?: Settings; error?: string } | undefined;
    if (res?.ok && data?.settings) {
      setSettings(data.settings);
      setSaved(data.settings);
      setStatus({ ok: true, text: data.settings.digestEnabled ? 'Saved. Your daily digest is on.' : 'Saved. Your daily digest is off.' });
    } else {
      setStatus({ ok: false, text: data?.error ?? 'Could not save — try again.' });
    }
  }

  async function toggleAlert(a: AlertView) {
    setAlertError(null);
    const res = await fetch(`/api/notifications/alerts/${a.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !a.active }),
    }).catch(() => null);
    if (res?.ok) setAlerts((xs) => xs.map((x) => (x.id === a.id ? { ...x, active: !a.active } : x)));
    else setAlertError(((await res?.json().catch(() => ({}))) as { error?: string } | undefined)?.error ?? 'Could not update the alert.');
  }

  async function removeAlert(a: AlertView) {
    setAlertError(null);
    const res = await fetch(`/api/notifications/alerts/${a.id}`, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) setAlerts((xs) => xs.filter((x) => x.id !== a.id));
    else setAlertError('Could not delete the alert.');
  }

  return (
    <div className={s.page}>
      <section className={s.card} aria-labelledby="digest-heading">
        <h2 id="digest-heading">Daily close digest</h2>
        <p className={s.lede}>One email after each NGX trading day, built from end-of-day data. Nothing on days the market is closed.</p>

        <label className={s.check}>
          <input
            type="checkbox"
            checked={settings.digestEnabled}
            onChange={(e) => setSettings({ ...settings, digestEnabled: e.target.checked })}
          />
          <span>
            Email me the daily close digest
            <small>
              I agree to receive this email at my account address. I can turn it off here or unsubscribe from any email.
              {saved.digestEnabled && saved.digestConsentAt && <> On since {new Date(saved.digestConsentAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}.</>}
            </small>
          </span>
        </label>

        <fieldset className={s.fieldset} disabled={!settings.digestEnabled}>
          <legend className="sr-only">Digest sections</legend>
          <div className={s.sections}>
            {(Object.keys(SECTION_LABELS) as (keyof DigestSections)[]).map((k) => (
              <label key={k} className={s.check}>
                <input
                  type="checkbox"
                  checked={settings.sections[k]}
                  onChange={(e) => setSettings({ ...settings, sections: { ...settings.sections, [k]: e.target.checked } })}
                />
                <span>
                  {SECTION_LABELS[k].label}
                  <small>{SECTION_LABELS[k].help}</small>
                </span>
              </label>
            ))}
          </div>
          <div style={{ margin: '1rem 0 0 1.6rem' }}>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={settings.showPortfolioValues}
                onChange={(e) => setSettings({ ...settings, showPortfolioValues: e.target.checked })}
              />
              <span>
                Show ₦ portfolio values in the email
                <small>Off by default — email isn’t a private channel, so we show percentages only unless you choose otherwise.</small>
              </span>
            </label>
          </div>
        </fieldset>

        <div className={s.actions} style={{ marginTop: '1.2rem' }}>
          <button type="button" className="btn btn--primary" onClick={save} disabled={saving || !dirty}>
            {saving ? 'Saving…' : 'Save settings'}
          </button>
          {status && <p className={status.ok ? s.ok : s.error} role="status">{status.text}</p>}
        </div>
      </section>

      <section className={s.card} aria-labelledby="alerts-heading">
        <h2 id="alerts-heading">Alerts</h2>
        <p className={s.lede}>Checked once a day on the end-of-day close and included in your daily email. Add them with “Alert me” on any stock page or in your watchlist.</p>
        <p className={s.meta}>
          {premium ? `${active} active` : `${active} of ${freeLimit} active alerts on the free plan`}
          {!premium && active >= freeLimit && <> · <a href="/pricing">Upgrade for more</a></>}
        </p>
        {alertError && <p className={s.error} role="alert">{alertError}</p>}
        {alerts.length === 0 ? (
          <p className={s.hint}>No alerts yet.</p>
        ) : (
          <table className={s.table}>
            <thead>
              <tr>
                <th>Stock</th>
                <th>Tell me when it…</th>
                <th>Status</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => (
                <tr key={a.id}>
                  <td className={s.stockCell}>
                    <a href={`/stocks/${a.rule.ticker}`}>{a.rule.ticker}</a>
                    {names[a.rule.ticker] && <small>{names[a.rule.ticker]}</small>}
                  </td>
                  <td>{describeRule(a.rule).replace(/^./, (c) => c.toLowerCase())}</td>
                  <td>
                    <span className={`${s.statusPill}${a.active ? '' : ` ${s.statusPaused}`}`}>{a.active ? 'Active' : 'Paused'}</span>
                  </td>
                  <td>
                    <span className={s.tableActions}>
                      <button type="button" className={s.linkBtn} onClick={() => toggleAlert(a)}>{a.active ? 'Pause' : 'Resume'}</button>
                      <button type="button" className={s.linkBtn} onClick={() => removeAlert(a)}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <p className={s.hint}>Automated, general information — not personalised advice. NGX data is delayed / end-of-day.</p>
    </div>
  );
}
