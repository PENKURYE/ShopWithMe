import { useEffect, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';

export default function SellerCustomersPage() {
  const { t } = usePreferences();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.mySales().then(({ data }) => {
      const byCustomer = new Map();
      data.items.forEach((item) => {
        const buyer = item.order.buyer;
        const customer = byCustomer.get(buyer.id) || {
          ...buyer,
          orders: new Set(),
          units: 0,
          lastOrder: item.order.createdAt,
        };
        customer.orders.add(item.orderId);
        customer.units += item.status === 'CANCELLED' ? 0 : item.quantity;
        byCustomer.set(buyer.id, customer);
      });
      setCustomers([...byCustomer.values()]
        .map((customer) => ({ ...customer, orders: customer.orders.size }))
        .sort((a, b) => new Date(b.lastOrder) - new Date(a.lastOrder)));
    }).catch((requestError) => {
      setError(requestError?.response?.data?.error || t('customers.loadError'));
    }).finally(() => setLoading(false));
  }, []);

  return (
    <SellerShell title={t('customers.title')} description={t('customers.subtitle')}>
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>{t('customers.yours')}</h2><p>{t('customers.yoursHint')}</p></div></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr>{['customer', 'email', 'orders', 'itemsPurchased', 'lastOrder'].map((key) => <th key={key}>{t(`seller.col.${key}`)}</th>)}</tr></thead>
            <tbody>
              {loading ? Array.from({ length: 4 }, (_, index) => <tr className="seller-skeleton-row" key={index}><td colSpan="5"><span /></td></tr>)
                : customers.map((customer) => (
                  <tr key={customer.id}>
                    <td><div className="seller-customer-name"><span>{customer.fullName.charAt(0).toUpperCase()}</span><strong>{customer.fullName}</strong></div></td>
                    <td>{customer.email}</td><td>{customer.orders}</td><td>{customer.units}</td>
                    <td>{new Date(customer.lastOrder).toLocaleDateString()}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!loading && customers.length === 0 && <div className="seller-empty-state"><span className="seller-empty-icon">◎</span><h2>{t('customers.none')}</h2><p>{t('customers.noneHint')}</p></div>}
        </div>
      </section>
    </SellerShell>
  );
}
