import { useEffect, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import { api } from '../../lib/api';

export default function SellerCustomersPage() {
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
      setError(requestError?.response?.data?.error || 'Could not load customers.');
    }).finally(() => setLoading(false));
  }, []);

  return (
    <SellerShell title="Customers" description="Customers who have ordered products from your store.">
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>Your customers</h2><p>Customer information is derived from your actual orders.</p></div></div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead><tr><th>Customer</th><th>Email</th><th>Orders</th><th>Items purchased</th><th>Last order</th></tr></thead>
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
          {!loading && customers.length === 0 && <div className="seller-empty-state"><span className="seller-empty-icon">◎</span><h2>No customers yet</h2><p>Customers will appear here after their first order.</p></div>}
        </div>
      </section>
    </SellerShell>
  );
}
