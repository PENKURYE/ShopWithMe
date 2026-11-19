import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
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

const emptyAddress = {
  label: 'Home',
  line1: '',
  line2: '',
  city: '',
  state: '',
  country: '',
  zip: '',
};

export default function CartPage() {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingItems, setUpdatingItems] = useState({});
  const [shippingAddress, setShippingAddress] = useState(emptyAddress);
  const [checkoutError, setCheckoutError] = useState('');
  const [cartError, setCartError] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);

  function load() {
    const hasToken = typeof window !== 'undefined' && localStorage.getItem('token');
    if (!hasToken) {
      setItems([]);
      setLoading(false);
      return;
    }

    setCartError('');
    setLoading(true);
    api.getCart()
      .then(({ data }) => setItems(data.items))
      .catch((err) => {
        if (err.response && err.response.status === 401) {
          setItems([]);
        } else {
          setCartError(err?.response?.data?.error || 'Could not load your cart. Please try again.');
          console.error('Failed to load cart:', err);
        }
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  const total = items.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const isUpdatingCart = Object.values(updatingItems).some(Boolean);

  async function updateQuantity(item, quantity) {
    if (!Number.isInteger(quantity) || quantity < 1) return;
    setCartError('');
    setUpdatingItems((current) => ({ ...current, [item.id]: true }));
    try {
      await api.updateCartItem(item.id, { quantity });
      setItems((current) => current.map((cartItem) => (
        cartItem.id === item.id ? { ...cartItem, quantity } : cartItem
      )));
    } catch (err) {
      setCartError(err?.response?.data?.error || 'Could not update the item quantity.');
    } finally {
      setUpdatingItems((current) => ({ ...current, [item.id]: false }));
    }
  }

  async function removeItem(id) {
    setCartError('');
    try {
      await api.removeCartItem(id);
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (err) {
      setCartError(err?.response?.data?.error || 'Could not remove the item.');
    }
  }

  function updateAddress(event) {
    const { name, value } = event.target;
    setShippingAddress((current) => ({ ...current, [name]: value }));
  }

  async function placeOrder(event) {
    event.preventDefault();
    setCheckoutError('');
    setCheckingOut(true);
    try {
      await api.checkout({ shippingAddress });
      await router.push('/orders?placed=1');
    } catch (err) {
      setCheckoutError(err?.response?.data?.error || 'Checkout failed. Please try again.');
    } finally {
      setCheckingOut(false);
    }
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
        {loading ? (
          <div className="utility-empty-state" role="status">Loading your cart…</div>
        ) : items.length === 0 ? (
          <div className="utility-empty-state">
            <span className="utility-empty-icon"><CartIcon /></span>
            {cartError ? (
              <>
                <h2>We couldn’t load your cart.</h2>
                <p className="commerce-error" role="alert">{cartError}</p>
                <button className="commerce-primary-button" type="button" onClick={load}>Try again</button>
              </>
            ) : (
              <>
                <h2>Your cart is empty.</h2>
                <p>Find something lovely to make it feel at home.</p>
              </>
            )}
            <Link href="/" className="utility-action-link">Browse Marketplace</Link>
          </div>
        ) : (
          <div className="cart-content">
            <div className="cart-item-list">
              {cartError && <p className="commerce-error" role="alert">{cartError}</p>}
              {items.map((item) => {
                const isUpdating = updatingItems[item.id];
                const atStockLimit = item.product.trackInventory && item.quantity >= item.product.stock;
                return (
                  <article className="cart-item-row" key={item.id}>
                    <span className="cart-product-tile" aria-hidden="true"><CartIcon /></span>
                    <div className="cart-item-details">
                      <div className="cart-item-copy">
                        <h2>{item.product.title}</h2>
                        <p>${Number(item.product.price).toFixed(2)} each</p>
                      </div>
                      <div className="cart-item-actions">
                        <div className="cart-quantity-control" aria-label={`Quantity for ${item.product.title}`}>
                          <button
                            type="button"
                            aria-label={`Decrease ${item.product.title} quantity`}
                            onClick={() => updateQuantity(item, item.quantity - 1)}
                            disabled={isUpdating || item.quantity <= 1}
                          >−</button>
                          <output aria-live="polite">{item.quantity}</output>
                          <button
                            type="button"
                            aria-label={`Increase ${item.product.title} quantity`}
                            onClick={() => updateQuantity(item, item.quantity + 1)}
                            disabled={isUpdating || atStockLimit}
                          >+</button>
                        </div>
                        <strong>${(Number(item.product.price) * item.quantity).toFixed(2)}</strong>
                        <button className="cart-remove-button" type="button" onClick={() => removeItem(item.id)} disabled={isUpdating}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />
                          </svg>
                          Remove
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
              <Link href="/" className="continue-shopping-link">Continue shopping</Link>
            </div>

            <aside className="cart-summary">
              <p className="commerce-eyebrow">SUMMARY</p>
              <h2>Order summary</h2>
              <div className="cart-summary-row">
                <span>{totalQuantity} {totalQuantity === 1 ? 'item' : 'items'}</span>
                <span>${total.toFixed(2)}</span>
              </div>
              <div className="cart-summary-total">
                <span>Total</span>
                <strong>${total.toFixed(2)}</strong>
              </div>

              <form className="checkout-form" onSubmit={placeOrder}>
                <p className="commerce-eyebrow">DELIVERY ADDRESS</p>
                <label>
                  Address label
                  <input name="label" value={shippingAddress.label} onChange={updateAddress} maxLength="160" />
                </label>
                <label>
                  Street address
                  <input name="line1" value={shippingAddress.line1} onChange={updateAddress} required maxLength="160" autoComplete="address-line1" />
                </label>
                <label>
                  Apartment, suite, etc. <span>(optional)</span>
                  <input name="line2" value={shippingAddress.line2} onChange={updateAddress} maxLength="160" autoComplete="address-line2" />
                </label>
                <div className="checkout-address-row">
                  <label>
                    City
                    <input name="city" value={shippingAddress.city} onChange={updateAddress} required maxLength="160" autoComplete="address-level2" />
                  </label>
                  <label>
                    State / province <span>(optional)</span>
                    <input name="state" value={shippingAddress.state} onChange={updateAddress} maxLength="160" autoComplete="address-level1" />
                  </label>
                </div>
                <div className="checkout-address-row">
                  <label>
                    Country
                    <input name="country" value={shippingAddress.country} onChange={updateAddress} required maxLength="160" autoComplete="country-name" />
                  </label>
                  <label>
                    Postal code
                    <input name="zip" value={shippingAddress.zip} onChange={updateAddress} required maxLength="160" autoComplete="postal-code" />
                  </label>
                </div>
                {checkoutError && <p className="commerce-error" role="alert">{checkoutError}</p>}
                <button className="commerce-primary-button checkout-button" type="submit" disabled={checkingOut || isUpdatingCart}>
                  {checkingOut ? 'Placing order…' : isUpdatingCart ? 'Updating cart…' : 'Place order'}
                </button>
                <p className="checkout-note">Your order will be saved to Your Orders after checkout.</p>
              </form>
            </aside>
          </div>
        )}
      </section>
    </div>
  );
}
