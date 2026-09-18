import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    const hasToken = typeof window !== 'undefined' && localStorage.getItem('token');
    if (!hasToken) {
      setOrders([]);
      return;
    }
    api.myOrders()
      .then(({ data }) => setOrders(data.orders))
      .catch((err) => {
        if (err.response && err.response.status === 401) {
          // Not logged in – show empty state
          setOrders([]);
        } else {
          console.error('Failed to load orders:', err);
        }
      });
  }, []);

  return (
    <div>
      <h1>Your Orders</h1>
      {orders.length === 0 && <p>No orders yet.</p>}
      {orders.map((o) => (
        <div key={o.id} style={{ border: '1px solid #eee', borderRadius: 8, padding: 12, marginBottom: 10 }}>
          <strong>{o.status}</strong>
          <p>{o.items.length} item(s) · ${Number(o.totalAmount).toFixed(2)}</p>
          <p style={{ color: '#999', fontSize: 12 }}>{new Date(o.createdAt).toLocaleDateString()}</p>
        </div>
      ))}
    </div>
  );
}
