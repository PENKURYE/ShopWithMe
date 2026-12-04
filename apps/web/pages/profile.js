import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api, tokenStorage } from '../lib/api';
import { useRequireAuth } from '../lib/useRequireAuth';
import { usePreferences } from '../lib/PreferencesContext';

const appearanceOptions = [
  { value: 'system', label: 'Device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

// Radio group styled as a segmented control; native radios give arrow-key support.
function Segmented({ name, label, options, value, onChange }) {
  return (
    <div className="pref-segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} className={`pref-segmented-option${value === option.value ? ' is-selected' : ''}`}>
          <input className="sr-only" type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </div>
  );
}

function PreferencesCard() {
  const { themeMode, setThemeMode } = usePreferences();
  return (
    <section className="seller-panel" aria-labelledby="preferences-heading">
      <div className="seller-panel-heading">
        <div><h2 id="preferences-heading">Preferences</h2><p>Saved on this device.</p></div>
      </div>
      <div className="pref-row">
        <span className="seller-field-label">Appearance</span>
        <Segmented name="appearance" label="Appearance" options={appearanceOptions} value={themeMode} onChange={setThemeMode} />
      </div>
    </section>
  );
}

// One labelled input with its server-side error shown underneath.
function Field({ id, field, value, error, onChange }) {
  const Input = field.multiline ? 'textarea' : 'input';
  return (
    <label className="seller-field">
      <span className="seller-field-label">{field.label}{field.required ? <span aria-hidden="true"> *</span> : <span className="seller-optional"> Optional</span>}</span>
      <Input
        name={field.name}
        type={field.multiline ? undefined : field.type || 'text'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={field.max}
        required={field.required}
        autoComplete={field.autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        rows={field.multiline ? 4 : undefined}
      />
      {field.hint && !error && <small>{field.hint}</small>}
      {error && <span className="commerce-error" id={`${id}-error`} role="alert">{error}</span>}
    </label>
  );
}

const emptyAddress = { label: 'Home', line1: '', line2: '', city: '', state: '', country: '', zip: '' };
const addressInputs = [
  { name: 'label', label: 'Label', max: 160, autoComplete: 'off' },
  { name: 'line1', label: 'Street address', max: 160, required: true, autoComplete: 'address-line1' },
  { name: 'line2', label: 'Apartment, suite, etc.', max: 160, autoComplete: 'address-line2' },
  { name: 'city', label: 'City', max: 160, required: true, autoComplete: 'address-level2' },
  { name: 'state', label: 'State / province', max: 160, autoComplete: 'address-level1' },
  { name: 'country', label: 'Country', max: 160, required: true, autoComplete: 'country-name' },
  { name: 'zip', label: 'Postal code', max: 160, required: true, autoComplete: 'postal-code' },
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
    <>
    <section className="seller-panel" aria-labelledby="addresses-heading">
      <div className="seller-panel-heading">
        <div><h2 id="addresses-heading">Saved addresses</h2><p>Delivery addresses you can pick at checkout.</p></div>
      </div>
      {listError && <p className="seller-alert seller-alert--error" role="alert">{listError}</p>}
      {loading ? <p role="status">Loading addresses…</p> : addresses.length === 0 ? (
        <p className="profile-address-empty">You have no saved addresses yet.</p>
      ) : (
        <ul className="profile-address-list">
          {addresses.map((address) => (
            <li className={`profile-address-card${editingId === address.id ? ' is-editing' : ''}`} key={address.id}>
              <div className="profile-address-copy">
                <strong>
                  {address.label}
                  {address.isDefault && <span className="seller-status-badge seller-status--published">Default</span>}
                </strong>
                <span>{[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}</span>
              </div>
              <div className="profile-address-actions">
                <button type="button" className="seller-button seller-button--quiet" onClick={() => openForm(address)} disabled={busy}>Edit</button>
                {!address.isDefault && (
                  <button type="button" className="seller-button seller-button--quiet" disabled={busy}
                    onClick={() => runAction(() => api.setDefaultAddress(address.id), 'Could not change the default address.')}>Set default</button>
                )}
                <button type="button" className="seller-button seller-button--quiet profile-address-remove" onClick={() => remove(address)} disabled={busy}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editingId === null && !loading && (
        <button type="button" className="seller-button seller-button--primary profile-address-add" onClick={() => openForm(null)} disabled={busy}>Add address</button>
      )}
    </section>
    {editingId !== null && (
      <section className="seller-panel profile-address-form" aria-labelledby="address-form-heading">
        <form className="seller-form" onSubmit={save} noValidate>
          <h2 id="address-form-heading">{editingId === 'new' ? 'Add an address' : 'Edit address'}</h2>
          {addressInputs.map((field) => (
            <Field key={field.name} id={`address-${field.name}`} field={field} value={values[field.name]} error={fieldErrors[field.name]}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
          ))}
          {formError && <p className="seller-alert seller-alert--error" role="alert">{formError}</p>}
          <div className="seller-form-actions">
            <button type="button" className="seller-button seller-button--quiet" onClick={() => setEditingId(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="seller-button seller-button--primary" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
          </div>
        </form>
      </section>
    )}
    </>
  );
}

// Same limits as backend/src/utils/storeValidation.js; phone format is checked by the server only,
// so phone validation stays in one function.
const storeSections = [
  { title: 'Store details', hint: 'What customers see first.', fields: [
    { name: 'storeName', label: 'Store name', max: 120, required: true, autoComplete: 'organization' },
    { name: 'description', label: 'Description', max: 3000, multiline: true },
  ] },
  { title: 'Contact', hint: 'How buyers can reach your store.', fields: [
    { name: 'contactEmail', label: 'Contact email', max: 254, type: 'email', autoComplete: 'email' },
    { name: 'contactPhone', label: 'Contact phone', max: 50, type: 'tel', autoComplete: 'tel', hint: 'Digits, spaces, +, - and parentheses' },
  ] },
  { title: 'Store address', hint: 'Where your store is based. This is not used as a delivery address.', fields: [
    { name: 'addressLine1', label: 'Address line 1', max: 200, required: true, autoComplete: 'address-line1' },
    { name: 'addressLine2', label: 'Address line 2', max: 200, autoComplete: 'address-line2' },
    { name: 'city', label: 'City', max: 100, required: true, autoComplete: 'address-level2' },
    { name: 'state', label: 'State / province', max: 100, autoComplete: 'address-level1' },
    { name: 'country', label: 'Country', max: 100, required: true, autoComplete: 'country-name' },
    { name: 'postalCode', label: 'Postal code', max: 30, autoComplete: 'postal-code' },
  ] },
];

function StoreSetupForm({ user, onCreated, onCancel }) {
  const [values, setValues] = useState(() => Object.fromEntries(
    storeSections.flatMap((section) => section.fields).map((field) => [field.name, field.name === 'contactEmail' ? user.email : ''])
  ));
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setFieldErrors({});
    try {
      const { data } = await api.becomeSeller(values);
      await onCreated(data.token);
    } catch (requestError) {
      const data = requestError?.response?.data;
      if (data?.field) setFieldErrors({ [data.field]: data.error });
      else setError(data?.error || 'Could not create seller profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="seller-panel" aria-labelledby="store-setup-heading">
      <div className="seller-panel-heading">
        <div><h2 id="store-setup-heading">Start selling on ShopWithMe</h2><p>Set up your store to list products. You can change these details later in Seller Center.</p></div>
      </div>
      <form className="seller-form" onSubmit={submit}>
        <div className="seller-form-grid">
          {storeSections.map((section) => (
            <section className="seller-form-section" key={section.title}>
              <div className="seller-section-heading"><h3>{section.title}</h3><p>{section.hint}</p></div>
              {section.fields.map((field) => (
                <Field key={field.name} id={`store-${field.name}`} field={field} value={values[field.name]} error={fieldErrors[field.name]}
                  onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
              ))}
            </section>
          ))}
        </div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-form-actions">
          <button type="button" className="seller-button" onClick={onCancel} disabled={submitting}>Cancel</button>
          <button type="submit" className="seller-button seller-button--primary" disabled={submitting}>{submitting ? 'Creating store…' : 'Become a Seller'}</button>
        </div>
      </form>
    </section>
  );
}

export default function ProfilePage() {
  const { user, ready, refreshAfterBecomingSeller, logout } = useRequireAuth();
  const router = useRouter();
  const [showStoreSetup, setShowStoreSetup] = useState(false);

  if (!ready) {
    return <section className="seller-panel seller-profile-prompt" role="status"><h1>Your profile</h1><p>Loading your account…</p></section>;
  }

  async function handleStoreCreated(token) {
    await refreshAfterBecomingSeller(token);
    router.push('/seller/dashboard');
  }

  async function handleLogout() {
    if (!window.confirm('Log out of ShopWithMe?')) return;
    // Drop the saved token now so even a full-page reload lands logged out.
    tokenStorage.clear();
    // Leave /profile before clearing the user; otherwise useRequireAuth redirects to login.
    try {
      await router.push('/');
    } finally {
      logout();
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
        {user.isSeller ? (
          <Link className="seller-button seller-button--primary seller-account-action" href="/seller/dashboard">Seller Center</Link>
        ) : !showStoreSetup && (
          <button type="button" className="seller-button seller-button--primary seller-account-action" onClick={() => setShowStoreSetup(true)}>Become a Seller</button>
        )}
      </section>
      {!user.isSeller && showStoreSetup && (
        <StoreSetupForm user={user} onCreated={handleStoreCreated} onCancel={() => setShowStoreSetup(false)} />
      )}
      <AddressBook />
      <PreferencesCard />
      <div className="seller-form-actions">
        <button type="button" className="seller-button" onClick={handleLogout}>Log out</button>
      </div>
    </div>
  );
}
