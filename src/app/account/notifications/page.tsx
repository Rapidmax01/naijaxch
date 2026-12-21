import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { dataStore } from '@/data';
import { getTier } from '@/billing/access';
import { getNotificationSettings, listAlerts, notificationsAvailable } from '@/api/notifications';
import { FREE_ALERT_LIMIT } from '@/api/notification-input';
import { NotificationSettings } from '@/web/components/notifications/NotificationSettings';
import s from '@/web/components/notifications/notifications.module.css';

export const metadata = { title: 'Email & alerts — NaijaXch' };
export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/login');

  if (!notificationsAvailable()) {
    return (
      <div className="account-page">
        <h1 className="stock-page__title">Email &amp; alerts</h1>
        <p className={s.notice}>Email settings and alerts need the database, which isn’t connected in this environment.</p>
      </div>
    );
  }

  const userId = session.user.id;
  const [settings, alerts, tier, companies] = await Promise.all([
    getNotificationSettings(userId),
    listAlerts(userId),
    getTier(userId),
    dataStore.listCompanies(),
  ]);
  const names = Object.fromEntries(companies.map((c) => [c.ticker, c.name]));

  return (
    <div className="account-page">
      <nav className="stock-page__back">
        <a href="/account">← Account</a>
      </nav>
      <h1 className="stock-page__title">Email &amp; alerts</h1>
      <NotificationSettings
        initial={settings}
        initialAlerts={alerts}
        names={names}
        premium={tier === 'premium'}
        freeLimit={FREE_ALERT_LIMIT}
      />
    </div>
  );
}
