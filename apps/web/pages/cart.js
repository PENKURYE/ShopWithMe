import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '../lib/api';

function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 1.9-1.4L21 8H6" />
      <circle cx="10" cy="19" r="1.2" />
      <circle cx="18" cy="19" r="1.2" />
    </svg>
  );
}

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
          setItems([]);
        } else {
          console.error('Failed to load cart:', err);
        }
      });
  }

  useEffect(() => { load(); }, []);

  const total = items.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0);

  async function removeItem(id) {
    try {
      await api.removeCartItem(id);
    } catch (err) {
      if (err.response && err.response.status === 401) {
        setItems([]);
      } else {
        console.error('Failed to remove cart item:', err);
      }
    }
    load();
  }

  return (
    <div className="commerce-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon"><CartIcon /></span>
        <div>
          <p className="commerce-eyebrow">YOUR SHOPPING BAG</p>
          <h1>Your Cart</h1>
          <p className="commerce-heading-copy">Everything you picked, all in one place.</p>
        </div>
      </header>

      <section className="commerce-panel" aria-label="Your cart">
        {items.length === 0 ? (
          <div className="utility-empty-state">
            <span className="utility-empty-icon"><CartIcon /></span>
            <h2>Your cart is empty.</h2>
            <p>Find something lovely to make it feel at home.</p>
            <Link href="/" className="utility-action-link">Browse Marketplace</Link>
          </div>
        ) : (
          <div className="cart-content">
            <div className="cart-item-list">
              {items.map((item) => (
                <article className="cart-item-row" key={item.id}>
                  <span className="cart-product-tile" aria-hidden="true"><CartIcon /></span>
                  <div className="cart-item-details">
                    <div className="cart-item-copy">
                      <h2>{item.product.title}</h2>
                      <p>Quantity {item.quantity}</p>
                    </div>
                    <div className="cart-item-actions">
                      <strong>${(Number(item.product.price) * item.quantity).toFixed(2)}</strong>
                      <button className="cart-remove-button" type="button" onClick={() => removeItem(item.id)}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />
                        </svg>
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              ))}
              <Link href="/" className="continue-shopping-link">Continue shopping</Link>
            </div>

            <aside className="cart-summary">
              <p className="commerce-eyebrow">SUMMARY</p>
              <h2>Order summary</h2>
              <div className="cart-summary-row">
                <span>{items.length} {items.length === 1 ? 'item' : 'items'}</span>
                <span>${total.toFixed(2)}</span>
              </div>
              <div className="cart-summary-total">
                <span>Total</span>
                <strong>${total.toFixed(2)}</strong>
              </div>
              <p className="checkout-note">
                Checkout needs an address-selection step before your order can be placed.
              </p>
            </aside>
          </div>
        )}
      </section>
    </div>
  );
}
