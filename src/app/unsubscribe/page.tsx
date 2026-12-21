import { verifyUnsubscribeToken } from '@/notify/unsubscribe';
import s from '@/web/components/notifications/notifications.module.css';

export const metadata = { title: 'Unsubscribe — NaijaXch', robots: { index: false } };
export const dynamic = 'force-dynamic';

const LABEL = { digest: 'the daily close digest', alerts: 'alert emails (this pauses all your alerts)' } as const;

/** Confirm page for unsubscribe links. Viewing it changes nothing; the button does. */
export default function UnsubscribePage({ searchParams }: { searchParams: { t?: string; done?: string; error?: string } }) {
  const done = searchParams.done === 'digest' || searchParams.done === 'alerts' ? searchParams.done : null;
  const parsed = !done && searchParams.t ? verifyUnsubscribeToken(searchParams.t) : null;

  return (
    <div className="account-page">
      <h1 className="stock-page__title">Email preferences</h1>
      <div className={s.card} style={{ maxWidth: 560, marginTop: '1rem' }}>
        {done ? (
          <p className={s.ok} role="status" style={{ fontSize: '1rem' }}>
            Done — you’re unsubscribed from {LABEL[done]}. You can turn it back on any time in{' '}
            <a href="/account/notifications">Email &amp; alerts</a>.
          </p>
        ) : parsed ? (
          <form method="post" action={`/api/unsubscribe?t=${encodeURIComponent(searchParams.t!)}`}>
            <p className={s.lede}>Unsubscribe from {LABEL[parsed.stream]}?</p>
            <button type="submit" className="btn btn--primary">Unsubscribe</button>
          </form>
        ) : (
          <p className={s.lede}>
            This unsubscribe link isn’t valid. Sign in and use <a href="/account/notifications">Email &amp; alerts</a> to change
            your emails.
          </p>
        )}
      </div>
    </div>
  );
}
