import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '../lib/api';
import GlassSelect from './GlassSelect';

const orderStatuses = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

export default function SellerOrdersTable({ salesMode = false }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.mySales()
      .then(({ data }) => setItems(data.items))
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load your orders.'))
      .finally(() => setLoading(false));
  }, []);

  async function changeStatus(item, status) {
    setSavingId(item.id);
    setError('');
    try {
      await api.updateSaleStatus(item.id, status);
      setItems((current) => current.map((sale) => sale.id === item.id ? { ...sale, status } : sale));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not update order status.');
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
          <div className="seller-panel"><small>Total sales</small><strong>${revenue.toFixed(2)}</strong><span>Excluding cancelled items</span></div>
          <div className="seller-panel"><small>Units sold</small><strong>{items.reduce((sum, item) => sum + (item.status === 'CANCELLED' ? 0 : item.quantity), 0)}</strong><span>Across all orders</span></div>
          <div className="seller-panel"><small>Orders</small><strong>{new Set(items.map((item) => item.orderId)).size}</strong><span>Containing your products</span></div>
        </div>
      )}
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>{salesMode ? 'Sales activity' : 'Customer orders'}</h2><p>{salesMode ? 'Update the fulfillment status for each item you sold.' : 'Each row represents one of your products in a customer order.'}</p></div></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Product</th><th>Qty</th><th>Amount</th><th>Status</th><th>After-sales</th></tr></thead>
            <tbody>
              {loading ? Array.from({ length: 5 }, (_, index) => <tr className="seller-skeleton-row" key={index}>              <td colSpan="8"><span /></td></tr>)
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
                          label={`Order status for ${item.product.title}`}
                          icon="status"
                          value={status}
                          onChange={(nextStatus) => changeStatus(item, nextStatus)}
                          options={orderStatuses.map((value) => ({
                            value,
                            label: `${value[0]}${value.slice(1).toLowerCase()}`,
                          }))}
                          disabled={savingId === item.id}
                        />
                      </td>
                      <td><Link href="/seller/warranties">Warranty</Link> · <Link href="/seller/refunds">Refund</Link></td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {!loading && items.length === 0 && <div className="seller-empty-state"><span className="seller-empty-icon">▣</span><h2>No orders yet</h2><p>Orders containing your products will appear here.</p></div>}
        </div>
      </section>
    </>
  );
}
