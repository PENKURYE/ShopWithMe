import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '../lib/api';
import { useRequireAuth } from '../lib/useRequireAuth';
import { usePreferences } from '../lib/PreferencesContext';

function OrderIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12v8.5" />
    </svg>
  );
}

const statusClass = {
  PENDING: 'is-pending',
  PAID: 'is-paid',
  SHIPPED: 'is-shipped',
  DELIVERED: 'is-delivered',
  CANCELLED: 'is-cancelled',
};

export default function OrdersPage() {
  const router = useRouter();
  const { user, ready } = useRequireAuth();
  const { t, statusLabel } = usePreferences();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const orderPlaced = typeof router.query.placed === 'string'
    && orders.some((order) => order.id === router.query.placed);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setLoadError('');
    api.myOrders()
      .then(({ data }) => setOrders(data.orders))
      .catch((err) => {
        if (err.response && err.response.status === 401) {
          setOrders([]);
        } else {
          setLoadError(err?.response?.data?.error || t('orders.loadError'));
          console.error('Failed to load orders:', err);
        }
      })
      .finally(() => setLoading(false));
  }, [user?.id]);

  if (!ready) {
    return <div className="commerce-page"><div className="utility-empty-state" role="status">{t('orders.loading')}</div></div>;
  }

  return (
    <div className="commerce-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon"><OrderIcon /></span>
        <div>
          <p className="commerce-eyebrow">{t('orders.eyebrow')}</p>
          <h1>{t('orders.title')}</h1>
          <p className="commerce-heading-copy">{t('orders.subtitle')}</p>
        </div>
      </header>

      <section className="commerce-panel orders-panel" aria-label={t('orders.listLabel')}>
        {loading && <p role="status">{t('orders.loading')}</p>}
        {!loading && loadError && <p className="commerce-error" role="alert">{loadError}</p>}
        {orderPlaced && (
          <p className="order-success-message" role="status">{t('orders.placed')}</p>
        )}
        {!loading && orders.length === 0 ? (
          <div className="utility-empty-state">
            <span className="utility-empty-icon"><OrderIcon /></span>
            <h2>{t('orders.empty')}</h2>
            <p>{t('orders.emptyHint')}</p>
            <Link href="/" className="utility-action-link">{t('orders.explore')}</Link>
          </div>
        ) : !loading && (
          <div className="order-list">
            {orders.map((order) => (
              <article className="order-card" key={order.id}>
                <div className="order-card-top">
                  <div>
                    <p className="commerce-eyebrow">{t('orders.orderPlaced')}</p>
                    <time className="order-date" dateTime={order.createdAt}>
                      {new Date(order.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                    </time>
                  </div>
                  <span className={`order-status ${statusClass[order.status] || 'is-pending'}`}>
                    {statusLabel(order.status)}
                  </span>
                </div>
                <div className="order-item-list">
                  {order.items.map((item) => (
                    <div className="order-item-row" key={item.id}>
                      <span>{item.product?.title || t('orders.product')} × {item.quantity}{item.sellerId && <Link className="order-refund-link" href={{ pathname: '/support', query: { compose: '1', sellerId: item.sellerId, orderId: order.id, productId: item.productId, subject: t('product.questionAbout', { title: item.product?.title || t('orders.yourOrder') }) } }}>{t('product.contactSeller')}</Link>}</span>
                      <span className="order-item-price">${(Number(item.unitPrice) * item.quantity).toFixed(2)}{order.status !== 'CANCELLED' && item.status !== 'CANCELLED' && <Link className="order-refund-link" href={`/refunds?orderItem=${item.id}`}>{t('orders.requestRefund')}</Link>}</span>
                    </div>
                  ))}
                </div>
                {order.address && (
                  <p className="order-delivery-address">
                    {t('orders.deliveringTo', {
                      address: [order.address.line1, order.address.line2, order.address.city, order.address.state, order.address.zip, order.address.country]
                        .filter(Boolean)
                        .join(', '),
                    })}
                  </p>
                )}
                <div className="order-card-bottom">
                  <span>{t('orders.items', { count: order.items.reduce((quantity, item) => quantity + item.quantity, 0) })}</span>
                  <strong>${Number(order.totalAmount).toFixed(2)}</strong>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
