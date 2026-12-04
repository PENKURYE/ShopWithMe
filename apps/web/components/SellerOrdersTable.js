import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '../lib/api';
import GlassSelect from './GlassSelect';
import { usePreferences } from '../lib/PreferencesContext';

const orderStatuses = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

export default function SellerOrdersTable({ salesMode = false }) {
  const { t, statusLabel } = usePreferences();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.mySales()
      .then(({ data }) => setItems(data.items))
      .catch((requestError) => setError(requestError?.response?.data?.error || t('seller.orders.loadError')))
      .finally(() => setLoading(false));
  }, []);

  async function changeStatus(item, status) {
    setSavingId(item.id);
    setError('');
    try {
      await api.updateSaleStatus(item.id, status);
      setItems((current) => current.map((sale) => sale.id === item.id ? { ...sale, status } : sale));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('seller.orders.updateError'));
    } finally {
      setSavingId('');
    }
  }

  const revenue = items.reduce((sum, item) => (
    item.status !== 'CANCELLED' && item.order.status !== 'CANCELLED'
      ? sum + Number(item.unitPrice) * item.quantity
      : sum
  ), 0);

  return (
    <>
      {salesMode && (
        <div className="seller-sales-summary">
          <div className="seller-panel"><small>{t('seller.sales.total')}</small><strong>${revenue.toFixed(2)}</strong><span>{t('seller.sales.totalHint')}</span></div>
          <div className="seller-panel"><small>{t('seller.sales.units')}</small><strong>{items.reduce((sum, item) => sum + (item.status === 'CANCELLED' ? 0 : item.quantity), 0)}</strong><span>{t('seller.sales.unitsHint')}</span></div>
          <div className="seller-panel"><small>{t('seller.sales.orders')}</small><strong>{new Set(items.map((item) => item.orderId)).size}</strong><span>{t('seller.sales.ordersHint')}</span></div>
        </div>
      )}
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>{t(salesMode ? 'seller.sales.activity' : 'seller.orders.title')}</h2><p>{t(salesMode ? 'seller.sales.activityHint' : 'seller.orders.hint')}</p></div></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr>{['order', 'date', 'customer', 'product', 'qty', 'amount', 'status', 'afterSales'].map((key) => <th key={key}>{t(`seller.col.${key}`)}</th>)}</tr></thead>
            <tbody>
              {loading ? Array.from({ length: 5 }, (_, index) => <tr className="seller-skeleton-row" key={index}><td colSpan="8"><span /></td></tr>)
                : items.map((item) => {
                  const status = item.status || item.order.status;
                  return (
                    <tr key={item.id}>
                      <td>#{item.orderId.slice(0, 8).toUpperCase()}</td>
                      <td>{new Date(item.order.createdAt).toLocaleDateString()}</td>
                      <td><span>{item.order.buyer.fullName}</span><small className="seller-table-secondary">{item.order.buyer.email}</small></td>
                      <td>{item.product.title}</td>
                      <td>{item.quantity}</td>
                      <td>${(Number(item.unitPrice) * item.quantity).toFixed(2)}</td>
                      <td>
                        <GlassSelect
                          className="seller-order-status"
                          triggerClassName={`seller-status--${status.toLowerCase()}`}
                          label={t('seller.orders.statusFor', { title: item.product.title })}
                          icon="status"
                          value={status}
                          onChange={(nextStatus) => changeStatus(item, nextStatus)}
                          options={orderStatuses.map((value) => ({
                            value,
                            label: statusLabel(value),
                          }))}
                          disabled={savingId === item.id}
                        />
                      </td>
                      <td><Link href="/seller/warranties">{t('seller.orders.warranty')}</Link> · <Link href="/seller/refunds">{t('seller.orders.refund')}</Link></td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {!loading && items.length === 0 && <div className="seller-empty-state"><span className="seller-empty-icon">▣</span><h2>{t('seller.orders.empty')}</h2><p>{t('seller.orders.emptyHint')}</p></div>}
        </div>
      </section>
    </>
  );
}
