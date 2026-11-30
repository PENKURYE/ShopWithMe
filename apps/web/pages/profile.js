import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '../lib/api';
import { useRequireAuth } from '../lib/useRequireAuth';

const emptyAddress = { label: 'Home', line1: '', line2: '', city: '', state: '', country: '', zip: '' };
const addressInputs = [
  { name: 'label', label: 'Label', optional: true, autoComplete: 'off' },
  { name: 'line1', label: 'Street address', autoComplete: 'address-line1' },
  { name: 'line2', label: 'Apartment, suite, etc.', optional: true, autoComplete: 'address-line2' },
  { name: 'city', label: 'City', autoComplete: 'address-level2' },
  { name: 'state', label: 'State / province', optional: true, autoComplete: 'address-level1' },
  { name: 'country', label: 'Country', autoComplete: 'country-name' },
  { name: 'zip', label: 'Postal code', autoComplete: 'postal-code' },
];

function AddressBook() {
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [editingId, setEditingId] = useState(null); // null = closed, 'new' = adding, otherwise the address id
  const [values, setValues] = useState(emptyAddress);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function load() {
    setLoading(true);
    setListError('');
    return api.listAddresses()
      .then(({ data }) => setAddresses(data.addresses))
      .catch((error) => setListError(error?.response?.data?.error || 'Could not load your addresses.'))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  function openForm(address) {
    setEditingId(address ? address.id : 'new');
    setValues(address ? Object.fromEntries(Object.keys(emptyAddress).map((key) => [key, address[key] || ''])) : emptyAddress);
    setFieldErrors({});
    setFormError('');
  }

  function showError(error, fallback) {
    const data = error?.response?.data;
    if (data?.field) setFieldErrors({ [data.field]: data.error });
    else setFormError(data?.error || fallback);
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setFieldErrors({});
    setFormError('');
    try {
      if (editingId === 'new') await api.createAddress(values);
      else await api.updateAddress(editingId, values);
      setEditingId(null);
      await load();
    } catch (error) {
      showError(error, 'Could not save the address.');
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action, fallback) {
    setBusy(true);
    setListError('');
    try {
      await action();
      await load();
    } catch (error) {
      setListError(error?.response?.data?.error || fallback);
    } finally {
      setBusy(false);
    }
  }

  function remove(address) {
    if (!window.confirm(`Remove the address "${address.label}" (${address.line1})? Past orders keep their delivery address.`)) return;
    runAction(() => api.archiveAddress(address.id), 'Could not remove the address.');
  }

  return (
    <section className="seller-panel" aria-labelledby="addresses-heading">
      <div className="seller-panel-heading">
        <div><h2 id="addresses-heading">Addresses</h2><p>Delivery addresses you can pick at checkout.</p></div>
        {editingId === null && (
          <button type="button" className="seller-button seller-button--primary" onClick={() => openForm(null)} disabled={busy}>Add address</button>
        )}
      </div>
      {listError && <p className="seller-alert seller-alert--error" role="alert">{listError}</p>}
      {loading ? <p role="status">Loading addresses…</p> : addresses.length === 0 && editingId === null ? (
        <p>You have no saved addresses yet.</p>
      ) : (
        <ul className="checkout-address-options" style={{ listStyle: 'none', paddingLeft: 0 }}>
          {addresses.map((address) => (
            <li className="checkout-address-option" key={address.id}>
              <span className="checkout-address-copy">
                <strong>
                  {address.label}{' '}
                  {address.isDefault && <span className="seller-status-badge seller-status--published">Default</span>}
                </strong>
                <span>{[address.line1, address.line2].filter(Boolean).join(', ')}</span>
                <span>{[address.city, address.state, address.zip].filter(Boolean).join(', ')}</span>
                <span>{address.country}</span>
              </span>
              <span className="seller-row-actions">
                <button type="button" className="seller-button seller-button--quiet" onClick={() => openForm(address)} disabled={busy}>Edit</button>
                {!address.isDefault && (
                  <button type="button" className="seller-button seller-button--quiet" disabled={busy}
                    onClick={() => runAction(() => api.setDefaultAddress(address.id), 'Could not change the default address.')}>Set default</button>
                )}
                <button type="button" className="seller-button seller-button--quiet" onClick={() => remove(address)} disabled={busy}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editingId !== null && (
        <form className="seller-form" onSubmit={save} noValidate>
          <h3>{editingId === 'new' ? 'Add an address' : 'Edit address'}</h3>
          {addressInputs.map((input) => (
            <label className="seller-field" key={input.name}>
              <span className="seller-field-label">{input.label}{input.optional ? <span className="seller-optional"> Optional</span> : <span aria-hidden="true"> *</span>}</span>
              <input
                name={input.name}
                value={values[input.name]}
                onChange={(event) => setValues((current) => ({ ...current, [input.name]: event.target.value }))}
                maxLength={160}
                required={!input.optional}
                autoComplete={input.autoComplete}
                aria-invalid={Boolean(fieldErrors[input.name])}
                aria-describedby={fieldErrors[input.name] ? `address-${input.name}-error` : undefined}
              />
              {fieldErrors[input.name] && <span className="commerce-error" id={`address-${input.name}-error`} role="alert">{fieldErrors[input.name]}</span>}
            </label>
          ))}
          {formError && <p className="seller-alert seller-alert--error" role="alert">{formError}</p>}
          <div className="seller-form-actions">
            <button type="button" className="seller-button seller-button--quiet" onClick={() => setEditingId(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="seller-button seller-button--primary" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
          </div>
        </form>
      )}
    </section>
  );
}

export default function ProfilePage() {
  const { user, ready, refreshAfterBecomingSeller } = useRequireAuth();
  const router = useRouter();
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!ready) {
    return <section className="seller-panel seller-profile-prompt" role="status"><h1>Your profile</h1><p>Loading your account…</p></section>;
  }

  async function handleBecomeSeller(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.becomeSeller({ storeName });
      await refreshAfterBecomingSeller(data.token);
      router.push('/seller/dashboard');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not create seller profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="seller-profile-page">
      <header className="seller-page-heading">
        <div><h1>Your profile</h1><p>Manage your ShopWithMe account.</p></div>
      </header>
      <section className="seller-panel seller-account-card">
        <span className="seller-avatar">{user.fullName?.charAt(0)?.toUpperCase() || 'U'}</span>
        <div><h2>{user.fullName}</h2><p>{user.email}</p></div>
      </section>
      <AddressBook />
      {user.isSeller ? (
        <section className="seller-panel seller-become-card">
          <div><h2>Your seller account is ready</h2><p>Manage your listings, orders, and store profile in Seller Center.</p></div>
          <Link className="seller-button seller-button--primary" href="/seller/dashboard">Open Seller Center</Link>
        </section>
      ) : (
        <section className="seller-panel seller-become-card">
          <div><h2>Start selling on ShopWithMe</h2><p>Use your buyer account to create a store and list products.</p></div>
          <form onSubmit={handleBecomeSeller}>
            <label className="seller-field">Store name
              <input value={storeName} onChange={(event) => setStoreName(event.target.value)} maxLength={120} required />
            </label>
            {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
            <button type="submit" className="seller-button seller-button--primary" disabled={submitting}>{submitting ? 'Creating store…' : 'Become a Seller'}</button>
          </form>
        </section>
      )}
    </div>
  );
}
