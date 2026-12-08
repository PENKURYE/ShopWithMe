import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';
import { usePreferences } from '../lib/PreferencesContext';

function destination(notification) {
  if (notification.resourceType === 'supportTicket') return `/support?ticket=${notification.resourceId}`;
  if (notification.resourceType === 'refundRequest') return '/refunds';
  if (notification.resourceType === 'warrantyClaim') return '/warranties';
  if (notification.resourceType === 'order') return '/orders';
  if (notification.resourceType === 'sale') return '/seller/orders';
  if (notification.resourceType === 'earnings') return '/seller/earnings';
  return '/notifications';
}

export default function NotificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const { t } = usePreferences();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    const { data } = await api.myNotifications();
    setNotifications(data.notifications);
    setUnreadCount(data.unreadCount);
  }

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    load()
      .catch((requestError) => setError(requestError?.response?.data?.error || t('notifications.loadError')))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  async function markAllRead() {
    setError('');
    try {
      await api.markAllNotificationsRead();
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('notifications.markAllError'));
    }
  }

  async function markRead(notification) {
    if (notification.readAt) return;
    try {
      await api.markNotificationRead(notification.id);
      setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item));
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('notifications.markOneError'));
    }
  }

  if (authLoading || loading) return <div className="commerce-page"><div className="utility-empty-state" role="status">{t('notifications.loading')}</div></div>;

  return (
    <div className="commerce-page notification-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">♧</span>
        <div><p className="commerce-eyebrow">{t('notifications.eyebrow')}</p><h1>{t('notifications.title')}</h1><p className="commerce-heading-copy">{t('notifications.unread', { count: unreadCount })}</p></div>
        {user && unreadCount > 0 && <button className="seller-button seller-button--quiet" type="button" onClick={markAllRead}>{t('notifications.markAll')}</button>}
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {!user ? (
        <section className="commerce-panel utility-empty-state"><h2>{t('notifications.signIn')}</h2><Link className="utility-action-link" href="/auth/login">{t('nav.login')}</Link></section>
      ) : notifications.length === 0 ? (
        <section className="commerce-panel utility-empty-state"><h2>{t('notifications.caughtUp')}</h2><p>{t('notifications.caughtUpHint')}</p></section>
      ) : (
        <section className="commerce-panel notification-list">
          {notifications.map((notification) => (
            <article className={`notification-item${notification.readAt ? '' : ' is-unread'}`} key={notification.id}>
              <span className="notification-dot" aria-hidden="true" />
              <div><h2>{notification.title}</h2><p>{notification.body}</p><time>{new Date(notification.createdAt).toLocaleString()}</time></div>
              <Link href={destination(notification)} onClick={() => markRead(notification)}>{t('notifications.open')}</Link>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
