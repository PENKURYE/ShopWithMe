import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import PaymentMethod from '../components/PaymentMethod';
import { api } from '../lib/api';
import { useRequireAuth } from '../lib/useRequireAuth';
import { usePreferences } from '../lib/PreferencesContext';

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
  phone: '',
};

export default function CartPage() {
  const router = useRouter();
  const { user, ready } = useRequireAuth();
  const { t } = usePreferences();
  const [items, setItems] = useState([]);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [updatingItems, setUpdatingItems] = useState({});
  const [shippingAddress, setShippingAddress] = useState(emptyAddress);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [missingPhone, setMissingPhone] = useState(''); // for saved addresses from before phones were required
  const [method, setMethod] = useState('KHQR');
  const [checkoutError, setCheckoutError] = useState('');
  const [cartError, setCartError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);

  function load() {
    const hasToken = typeof window !== 'undefined' && localStorage.getItem('token');
    if (!hasToken) {
      setItems([]);
      setSavedAddresses([]);
      setSelectedAddressId('');
      setLoading(false);
      setAddressesLoading(false);
      return;
    }

    setCartError('');
    setLoading(true);
    setAddressesLoading(true);
    api.getCart()
      .then(({ data }) => {
        setItems(data.items);
        if (data.items.length) {
          loadSavedAddresses();
        } else {
          setSavedAddresses([]);
          setSelectedAddressId('');
          setAddressError('');
          setAddressesLoading(false);
        }
      })
      .catch((err) => {
        if (err.response && err.response.status === 401) {
          setItems([]);
        } else {
          setCartError(err?.response?.data?.error || t('cart.loadError'));
          console.error('Failed to load cart:', err);
        }
        setSavedAddresses([]);
        setSelectedAddressId('');
        setAddressesLoading(false);
      })
      .finally(() => setLoading(false));
  }

  function loadSavedAddresses() {
    const hasToken = typeof window !== 'undefined' && localStorage.getItem('token');
    if (!hasToken) {
      setSavedAddresses([]);
      setSelectedAddressId('');
      setAddressesLoading(false);
      return;
    }

    setAddressError('');
    setAddressesLoading(true);
    api.listAddresses()
      .then(({ data }) => {
        setSavedAddresses(data.addresses);
        // Preselect the default address (or the first one); "Enter a new address" stays available.
        const preferred = data.addresses.find((address) => address.isDefault) || data.addresses[0];
        setSelectedAddressId((current) => current || preferred?.id || '');
      })
      .catch((err) => {
        setSavedAddresses([]);
        setSelectedAddressId('');
        setAddressError(err?.response?.data?.error || t('cart.addressesError'));
      })
      .finally(() => setAddressesLoading(false));
  }

  useEffect(() => {
    if (!user) return;
    load();
  }, [user?.id]);

  const selectedAddress = savedAddresses.find((address) => address.id === selectedAddressId);
  const needsPhone = Boolean(selectedAddress && !selectedAddress.phone);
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
      setCartError(err?.response?.data?.error || t('cart.updateError'));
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
      setCartError(err?.response?.data?.error || t('cart.removeError'));
    }
  }

  function chooseAddress(id) {
    setSelectedAddressId(id);
    setMissingPhone('');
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
      const checkoutData = selectedAddressId
        ? { addressId: selectedAddressId, ...(needsPhone && { phone: missingPhone }) }
        : { shippingAddress };
      const { data } = await api.checkout({ ...checkoutData, method, client: 'web' });
      if (!data.order?.id || !data.payUrl) throw new Error('Checkout completed without an order confirmation.');
      // Replaces the cart, which is empty now, so Back from the payment company shows this order's payment.
      await router.replace(`/payment?order=${encodeURIComponent(data.order.id)}`);
      window.location.assign(data.payUrl);
    } catch (err) {
      setCheckoutError(err?.response?.data?.error || t('cart.checkoutError'));
    } finally {
      setCheckingOut(false);
    }
  }

  if (!ready) {
    return <div className="commerce-page"><div className="utility-empty-state" role="status">{t('cart.loading')}</div></div>;
  }

  return (
    <div className="commerce-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon"><CartIcon /></span>
        <div>
          <p className="commerce-eyebrow">{t('cart.eyebrow')}</p>
          <h1>{t('cart.title')}</h1>
          <p className="commerce-heading-copy">{t('cart.subtitle')}</p>
        </div>
      </header>

      <section className="commerce-panel" aria-label={t('cart.label')}>
        {loading ? (
          <div className="utility-empty-state" role="status">{t('cart.loading')}</div>
        ) : items.length === 0 ? (
          <div className="utility-empty-state">
            <span className="utility-empty-icon"><CartIcon /></span>
            {cartError ? (
              <>
                <h2>{t('cart.couldNotLoad')}</h2>
                <p className="commerce-error" role="alert">{cartError}</p>
                <button className="commerce-primary-button" type="button" onClick={load}>{t('common.tryAgain')}</button>
              </>
            ) : (
              <>
                <h2>{t('cart.empty')}</h2>
                <p>{t('cart.emptyHint')}</p>
              </>
            )}
            <Link href="/" className="utility-action-link">{t('product.browseMarketplace')}</Link>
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
                        <p>{t('cart.each', { price: Number(item.product.price).toFixed(2) })}</p>
                      </div>
                      <div className="cart-item-actions">
                        <div className="cart-quantity-control" aria-label={t('cart.quantityFor', { title: item.product.title })}>
                          <button
                            type="button"
                            aria-label={t('cart.decrease', { title: item.product.title })}
                            onClick={() => updateQuantity(item, item.quantity - 1)}
                            disabled={isUpdating || item.quantity <= 1}
                          >−</button>
                          <output aria-live="polite">{item.quantity}</output>
                          <button
                            type="button"
                            aria-label={t('cart.increase', { title: item.product.title })}
                            onClick={() => updateQuantity(item, item.quantity + 1)}
                            disabled={isUpdating || atStockLimit}
                          >+</button>
                        </div>
                        <strong>${(Number(item.product.price) * item.quantity).toFixed(2)}</strong>
                        <button className="cart-remove-button" type="button" onClick={() => removeItem(item.id)} disabled={isUpdating}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />
                          </svg>
                          {t('cart.remove')}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
              <Link href="/" className="continue-shopping-link">{t('cart.continue')}</Link>
            </div>

            <aside className="cart-summary">
              <p className="commerce-eyebrow">{t('cart.summaryEyebrow')}</p>
              <h2>{t('cart.summary')}</h2>
              <div className="cart-summary-row">
                <span>{t('orders.items', { count: totalQuantity })}</span>
                <span>${total.toFixed(2)}</span>
              </div>
              <div className="cart-summary-total">
                <span>{t('cart.total')}</span>
                <strong>${total.toFixed(2)}</strong>
              </div>

              <form className="checkout-form" onSubmit={placeOrder}>
                <p className="commerce-eyebrow">{t('cart.deliveryAddress')}</p>
                {addressesLoading && <p role="status">{t('cart.loadingAddresses')}</p>}
                {addressError && <p className="commerce-error" role="alert">{addressError}</p>}
                {savedAddresses.length > 0 && (
                  <fieldset className="checkout-address-options">
                    <legend>{t('cart.chooseAddress')}</legend>
                    {savedAddresses.map((address) => (
                      <label className="checkout-address-option" key={address.id}>
                        <input
                          type="radio"
                          name="deliveryAddress"
                          value={address.id}
                          checked={selectedAddressId === address.id}
                          onChange={() => chooseAddress(address.id)}
                        />
                        <span className="checkout-address-copy">
                          <strong>{address.label}</strong>
                          <span>{[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}</span>
                        </span>
                      </label>
                    ))}
                    <label className="checkout-address-option">
                      <input
                        type="radio"
                        name="deliveryAddress"
                        value=""
                        checked={!selectedAddressId}
                        onChange={() => chooseAddress('')}
                      />
                      <span className="checkout-address-copy"><strong>{t('cart.newAddress')}</strong></span>
                    </label>
                  </fieldset>
                )}
                {needsPhone && (
                  <label>
                    {t('address.phone')}
                    <input name="missingPhone" type="tel" value={missingPhone} onChange={(event) => setMissingPhone(event.target.value)} required maxLength="20" autoComplete="tel" aria-describedby="phone-needed" />
                    <small id="phone-needed">{t('cart.phoneNeeded')}</small>
                  </label>
                )}
                {!selectedAddressId && (
                  <>
                    <label>
                      {t('address.label')}
                      <input name="label" value={shippingAddress.label} onChange={updateAddress} maxLength="160" />
                    </label>
                    <label>
                      {t('address.phone')}
                      <input name="phone" type="tel" value={shippingAddress.phone} onChange={updateAddress} required maxLength="20" autoComplete="tel" />
                    </label>
                    <label>
                      {t('address.line1')}
                      <input name="line1" value={shippingAddress.line1} onChange={updateAddress} required maxLength="160" autoComplete="address-line1" />
                    </label>
                    <label>
                      {t('address.line2')} <span>{t('common.optional')}</span>
                      <input name="line2" value={shippingAddress.line2} onChange={updateAddress} maxLength="160" autoComplete="address-line2" />
                    </label>
                    <div className="checkout-address-row">
                      <label>
                        {t('address.city')}
                        <input name="city" value={shippingAddress.city} onChange={updateAddress} required maxLength="160" autoComplete="address-level2" />
                      </label>
                      <label>
                        {t('address.zip')}
                        <input name="zip" value={shippingAddress.zip} onChange={updateAddress} required maxLength="160" autoComplete="postal-code" />
                      </label>
                    </div>
                    {/* Optional field gets its own full-width row; its extra hint line would push a half-width input out of line. */}
                    <label>
                      {t('address.state')} <span>{t('common.optional')}</span>
                      <input name="state" value={shippingAddress.state} onChange={updateAddress} maxLength="160" autoComplete="address-level1" />
                    </label>
                    <label>
                      {t('address.country')}
                      <input name="country" value={shippingAddress.country} onChange={updateAddress} required maxLength="160" autoComplete="country-name" />
                    </label>
                  </>
                )}
                <PaymentMethod value={method} onChange={setMethod} />
                {checkoutError && <p className="commerce-error" role="alert">{checkoutError}</p>}
                <button className="commerce-primary-button checkout-button" type="submit" disabled={checkingOut || isUpdatingCart}>
                  {checkingOut ? t('pay.opening') : isUpdatingCart ? t('cart.updating') : t('pay.payAmount', { amount: total.toFixed(2) })}
                </button>
                <p className="checkout-note">{t('cart.checkoutNote')}</p>
              </form>
            </aside>
          </div>
        )}
      </section>
    </div>
  );
}
