import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { activeTotal, awaitingPayment, canCancel, formatAddress, hasRefundRequest, itemRefund, minutesLeft } from '@shopwithme/shared';
import OrderTracking from '../components/OrderTracking';
import OrderHistory from '../components/OrderHistory';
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

// Sellers never saw these orders, so there is nothing to ask them.
const neverPaid = (order) => Boolean(order.payBy) && !order.paidAt;

export default function OrdersPage() {
  const router = useRouter();
  const { user, ready } = useRequireAuth();
  const { t, statusLabel } = usePreferences();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [cancellingId, setCancellingId] = useState('');
  const [cancelError, setCancelError] = useState({}); // { orderId, message }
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

  function cancelItem(order, item) {
    if (!window.confirm(t('delivery.cancelBuyerConfirm', { title: item.product?.title || t('orders.product') }))) return;
    cancel(order, item.id, () => api.cancelOrderItem(item.id));
  }

  function cancelOrder(order) {
    if (window.confirm(t('pay.cancelConfirm'))) cancel(order, order.id, () => api.cancelOrder(order.id));
  }

  async function cancel(order, id, request) {
    setCancellingId(id);
    setCancelError({});
    try {
      await request();
    } catch (err) {
      setCancelError({ orderId: order.id, message: err?.response?.data?.error || t('delivery.updateError') });
    }
    // Reload after a refusal too: the seller may have shipped the item meanwhile.
    try {
      const { data } = await api.myOrders();
      setOrders(data.orders);
    } catch (err) {
      setLoadError(err?.response?.data?.error || t('orders.loadError'));
    } finally {
      setCancellingId('');
    }
  }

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
                    {statusLabel(awaitingPayment(order) ? 'AWAITING_PAYMENT' : order.status)}
                  </span>
                </div>
                <div className="order-item-list">
                  {order.items.map((item) => ({ item, refund: itemRefund(item) })).map(({ item, refund }) => (
                    <div className="order-line" key={item.id}>
                      <div className="order-line-copy">
                        <span>{item.product?.title || t('orders.product')} × {item.quantity}</span>
                        <OrderTracking item={item} />
                        {refund && <span>{t(refund.done ? 'pay.refunded' : 'pay.refundOnWay', { amount: refund.amount })}</span>}
                        {!refund && hasRefundRequest(item) && <Link className="order-line-action" href="/refunds">{t('delivery.refundRequested')}</Link>}
                        <span className="order-line-links">
                          {item.sellerId && !neverPaid(order) && <Link className="order-refund-link" href={{ pathname: '/support', query: { compose: '1', sellerId: item.sellerId, orderId: order.id, productId: item.productId, subject: t('product.questionAbout', { title: item.product?.title || t('orders.yourOrder') }) } }}>{t('product.contactSeller')}</Link>}
                          {item.status === 'DELIVERED' && <Link className="order-refund-link" href={`/products/${item.productId}#write-review`}>{t('reviews.write')}</Link>}
                          {item.status !== 'CANCELLED' && !neverPaid(order) && <Link className="order-refund-link" href={`/refunds?orderItem=${item.id}`}>{t('orders.requestRefund')}</Link>}
                          {canCancel(item, 'buyer', order) && (
                            <button type="button" className="order-line-action is-danger" disabled={Boolean(cancellingId)} onClick={() => cancelItem(order, item)}
                              aria-label={`${t('delivery.cancelItem')}: ${item.product?.title || t('orders.product')}`}>{t('delivery.cancelItem')}</button>
                          )}
                        </span>
                      </div>
                      {!awaitingPayment(order) && <span className={`order-status ${statusClass[item.status] || 'is-pending'}`}>{statusLabel(item.status)}</span>}
                      <strong>${(Number(item.unitPrice) * item.quantity).toFixed(2)}</strong>
                    </div>
                  ))}
                </div>
                {awaitingPayment(order) && (
                  <div className="order-payment">
                    <span>{minutesLeft(order) ? t('pay.timeLeft', { count: minutesLeft(order) }) : t('pay.timeUp')}</span>
                    <button type="button" className="order-line-action is-danger" disabled={Boolean(cancellingId)} onClick={() => cancelOrder(order)}>{t('pay.cancelOrder')}</button>
                    <Link className="commerce-primary-button" href={`/payment?order=${order.id}`}>{t('pay.payNow')}</Link>
                  </div>
                )}
                {cancelError.orderId === order.id && <p className="commerce-error" role="alert">{cancelError.message}</p>}
                {order.address && (
                  <p className="order-delivery-address">
                    {t('orders.deliveringTo', {
                      address: formatAddress(order.address),
                    })}
                  </p>
                )}
                <div className="order-card-bottom">
                  <span>{t('orders.items', { count: order.items.reduce((quantity, item) => (item.status === 'CANCELLED' ? quantity : quantity + item.quantity), 0) })}</span>
                  <strong>${activeTotal(order.items).toFixed(2)}</strong>
                </div>
                <OrderHistory order={order} />
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
