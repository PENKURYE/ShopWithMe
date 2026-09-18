import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export default function CartPage() {
  const [items, setItems] = useState([]);

  function load() {
    const hasToken = typeof window !== 'undefined' && localStorage.getItem('token');
    if (!hasToken) {
      setItems([]);
      return;
    }
    api.getCart()
      .then(({ data }) => setItems(data.items))
      .catch((err) => {
        if (err.response && err.response.status === 401) {
          // Not logged in – show empty cart
          setItems([]);
        } else {
          console.error('Failed to load cart:', err);
        }
      });
  }


  useEffect(() => { load(); }, []);

  const total = items.reduce((sum, i) => sum + Number(i.product.price) * i.quantity, 0);

  async function removeItem(id) {
    try {
      await api.removeCartItem(id);
    } catch (err) {
      if (err.response && err.response.status === 401) {
        // Not logged in – nothing to remove
        setItems([]);
      } else {
        console.error('Failed to remove cart item:', err);
      }
    }
    load();
  }


  return (
    <div>
      <h1>Your Cart</h1>
      {items.length === 0 && <p>Your cart is empty.</p>}
      {items.map((item) => (
        <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #eee' }}>
          <span>{item.product.title} × {item.quantity}</span>
          <span>${(Number(item.product.price) * item.quantity).toFixed(2)}</span>
          <button onClick={() => removeItem(item.id)} style={{ color: '#c33', background: 'none', border: 'none', cursor: 'pointer' }}>
            Remove
          </button>
        </div>
      ))}
      {items.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <p style={{ fontWeight: 700, fontSize: 18 }}>Total: ${total.toFixed(2)}</p>
          <p style={{ color: '#888', fontSize: 13 }}>
            Wire up an address-selection step, then call api.checkout({'{'} addressId {'}'}) to complete this.
          </p>
        </div>
      )}
    </div>
  );
}
