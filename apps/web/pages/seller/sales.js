import { useEffect, useState } from 'react';
import { api } from '../../lib/api';

export default function SalesPage() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    api.mySales().then(({ data }) => setItems(data.items));
  }, []);

  return (
    <div>
      <h1>Sales</h1>
      {items.length === 0 && <p>No sales yet.</p>}
      {items.map((item) => (
        <div key={item.id} style={{ border: '1px solid #eee', borderRadius: 8, padding: 12, marginBottom: 10 }}>
          <strong>{item.product.title} × {item.quantity}</strong>
          <p>Buyer: {item.order.buyer.fullName}</p>
          <p style={{ fontWeight: 600 }}>{item.order.status}</p>
        </div>
      ))}
    </div>
  );
}
