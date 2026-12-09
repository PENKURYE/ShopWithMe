import { useEffect, useState } from 'react';
import Link from 'next/link';
import { activeTotal, canCancel, formatAddress, groupSales, hasRefundRequest, sellerActions } from '@shopwithme/shared';
import { api } from '../lib/api';
import { usePreferences } from '../lib/PreferencesContext';
import OrderTracking from './OrderTracking';

function OrderCard({ sale, reload }) {
  const { t, statusLabel } = usePreferences();
  const [shipment, setShipment] = useState(null); // null = form closed
  const [correcting, setCorrecting] = useState(false); // the form edits tracking instead of shipping
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { orderId, buyer, address, items } = sale;
  const actions = sellerActions(items);
  const shipped = items.find((item) => item.status === 'SHIPPED');

  async function run(request) {
    setBusy(true);
    setError('');
    try {
      await request();
      setShipment(null);
      // The change is saved; a failed refresh must not read as a failed update.
      await reload().catch(() => setError(t('seller.orders.loadError')));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('delivery.updateError'));
      // Someone else changed the order: show its current state next to the message.
      if (requestError?.response?.status === 409) {
        setShipment(null);
        await reload().catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  }

  function openForm(isCorrection) {
    setCorrecting(isCorrection);
    setShipment(isCorrection
      ? { courier: shipped.courier || '', trackingNumber: shipped.trackingNumber || '', trackingUrl: shipped.trackingUrl || '' }
      : { courier: '', trackingNumber: '', trackingUrl: '' });
  }

  function submitShipment(event) {
    event.preventDefault();
    run(() => (correcting ? api.updateTracking(orderId, shipment) : api.updateOrderStatus(orderId, 'SHIPPED', shipment)));
  }

  function cancelItem(item) {
    if (!window.confirm(t('delivery.cancelSellerConfirm', { title: item.product.title }))) return;
    run(() => api.updateSaleStatus(item.id, 'CANCELLED'));
  }

  return (
    <article className="order-card" aria-label={`${t('seller.col.order')} #${orderId.slice(0, 8).toUpperCase()}`}>
      <div className="order-card-top">
        <div>
          <strong className="order-number">#{orderId.slice(0, 8).toUpperCase()}</strong>
          <time className="order-date" dateTime={sale.createdAt}> · {new Date(sale.createdAt).toLocaleDateString()}</time>
        </div>
        <span className={`order-status is-${sale.status.toLowerCase()}`}>{statusLabel(sale.status)}</span>
      </div>
      <div className="order-item-list">
        {items.map((item) => (
          <div className="order-line" key={item.id}>
            <div className="order-line-copy">
              <span>{item.product.title} × {item.quantity}</span>
              <OrderTracking item={item} />
              {hasRefundRequest(item) && <Link className="order-line-action" href="/seller/refunds">{t('delivery.refundRequested')}</Link>}
              {canCancel(item, 'seller', item.order) && (
                <button type="button" className="order-line-action is-danger" disabled={busy} onClick={() => cancelItem(item)}
                  aria-label={`${t('delivery.cancelItem')}: ${item.product.title}`}>{t('delivery.cancelItem')}</button>
              )}
            </div>
            <span className={`order-status is-${item.status.toLowerCase()}`}>{statusLabel(item.status)}</span>
            <strong>${(Number(item.unitPrice) * item.quantity).toFixed(2)}</strong>
          </div>
        ))}
      </div>
      <div className="order-deliver-to">
        <p className="commerce-eyebrow">{t('delivery.deliverTo')}</p>
        <p><strong>{buyer.fullName}</strong> · {address.phone ? <a href={`tel:${address.phone.replace(/[^\d+]/g, '')}`}>{address.phone}</a> : t('delivery.noPhone')}</p>
        <p>{formatAddress(address)}</p>
        <p>{buyer.email}</p>
      </div>
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {shipment ? (
        <form className="order-ship-form" onSubmit={submitShipment}>
          <label className="seller-field">
            <span className="seller-field-label">{t('delivery.courier')}</span>
            <input value={shipment.courier} maxLength="80" autoFocus onChange={(event) => setShipment({ ...shipment, courier: event.target.value })} />
          </label>
          <label className="seller-field">
            <span className="seller-field-label">{t('delivery.tracking')}</span>
            <input value={shipment.trackingNumber} maxLength="120" onChange={(event) => setShipment({ ...shipment, trackingNumber: event.target.value })} />
          </label>
          <label className="seller-field">
            <span className="seller-field-label">{t('delivery.trackingLink')}</span>
            <input type="url" inputMode="url" placeholder="https://" value={shipment.trackingUrl} maxLength="500" onChange={(event) => setShipment({ ...shipment, trackingUrl: event.target.value })} />
          </label>
          <div className="order-actions">
            <button type="button" className="seller-button seller-button--quiet" disabled={busy} onClick={() => setShipment(null)}>{t('delivery.back')}</button>
            <button type="submit" className="seller-button seller-button--primary" disabled={busy}>{busy ? t('common.saving') : t(correcting ? 'delivery.saveTracking' : 'delivery.markShipped')}</button>
          </div>
        </form>
      ) : (
        <div className="order-card-bottom">
          <strong>${activeTotal(items).toFixed(2)}</strong>
          <div className="order-actions">
            {actions.includes('PAID') && <button type="button" className="seller-button seller-button--quiet" disabled={busy} onClick={() => run(() => api.updateOrderStatus(orderId, 'PAID'))}>{t('delivery.markPaid')}</button>}
            {shipped && <button type="button" className="seller-button seller-button--quiet" disabled={busy} onClick={() => openForm(true)}>{t('delivery.editTracking')}</button>}
            {actions.includes('DELIVERED') && <button type="button" className="seller-button seller-button--primary" disabled={busy} onClick={() => run(() => api.updateOrderStatus(orderId, 'DELIVERED'))}>{t('delivery.markDelivered')}</button>}
            {actions.includes('SHIPPED') && <button type="button" className="seller-button seller-button--primary" disabled={busy} onClick={() => openForm(false)}>{t('delivery.ship')}</button>}
          </div>
        </div>
      )}
    </article>
  );
}

export default function SellerOrderCards() {
  const { t } = usePreferences();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = () => api.mySales().then(({ data }) => setItems(data.items));

  useEffect(() => {
    reload()
      .catch((requestError) => setError(requestError?.response?.data?.error || t('seller.orders.loadError')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <section className="seller-panel"><p role="status">{t('orders.loading')}</p></section>;
  if (error) return <p className="seller-alert seller-alert--error" role="alert">{error}</p>;
  if (!items.length) {
    return <section className="seller-panel"><div className="seller-empty-state"><span className="seller-empty-icon">▣</span><h2>{t('seller.orders.empty')}</h2><p>{t('seller.orders.emptyHint')}</p></div></section>;
  }
  return <div className="order-list">{groupSales(items).map((sale) => <OrderCard key={sale.orderId} sale={sale} reload={reload} />)}</div>;
}
