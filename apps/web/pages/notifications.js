import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../lib/AuthContext';
import { api } from '../lib/api';

function destination(notification) {
  if (notification.resourceType === 'supportTicket') return `/support?ticket=${notification.resourceId}`;
  if (notification.resourceType === 'refundRequest') return '/refunds';
  if (notification.resourceType === 'warrantyClaim') return '/warranties';
  return '/notifications';
}

export default function NotificationsPage() {
  const { user, loading: authLoading } = useAuth();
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
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load notifications.'))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  async function markAllRead() {
    setError('');
    try {
      await api.markAllNotificationsRead();
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not mark notifications as read.');
    }
  }

  async function markRead(notification) {
    if (notification.readAt) return;
    try {
      await api.markNotificationRead(notification.id);
      setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item));
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not mark this notification as read.');
    }
  }

  if (authLoading || loading) return <div className="commerce-page"><div className="utility-empty-state" role="status">Loading notifications…</div></div>;

  return (
    <div className="commerce-page notification-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">♧</span>
        <div><p className="commerce-eyebrow">YOUR UPDATES</p><h1>Notifications</h1><p className="commerce-heading-copy">{unreadCount} unread notification{unreadCount === 1 ? '' : 's'}.</p></div>
        {user && unreadCount > 0 && <button className="seller-button seller-button--quiet" type="button" onClick={markAllRead}>Mark all read</button>}
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {!user ? (
        <section className="commerce-panel utility-empty-state"><h2>Sign in to view notifications</h2><Link className="utility-action-link" href="/auth/login">Log in</Link></section>
      ) : notifications.length === 0 ? (
        <section className="commerce-panel utility-empty-state"><h2>You’re all caught up</h2><p>Warranty, refund, and support updates will appear here.</p></section>
      ) : (
        <section className="commerce-panel notification-list">
          {notifications.map((notification) => (
            <article className={`notification-item${notification.readAt ? '' : ' is-unread'}`} key={notification.id}>
              <span className="notification-dot" aria-hidden="true" />
              <div><h2>{notification.title}</h2><p>{notification.body}</p><time>{new Date(notification.createdAt).toLocaleString()}</time></div>
              <Link href={destination(notification)} onClick={() => markRead(notification)}>Open</Link>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
