import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api, tokenStorage } from '../lib/api';
import { useRequireAuth } from '../lib/useRequireAuth';
import { LOCALES } from '@shopwithme/shared';
import { usePreferences } from '../lib/PreferencesContext';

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
  const { themeMode, setThemeMode, locale, setLocale, t } = usePreferences();
  const appearanceOptions = [
    { value: 'system', label: t('profile.appearance.device') },
    { value: 'light', label: t('profile.appearance.light') },
    { value: 'dark', label: t('profile.appearance.dark') },
  ];
  // Language names stay in their own script so people can always find theirs.
  const languageOptions = LOCALES.map(({ code, label }) => ({ value: code, label }));
  return (
    <section className="seller-panel" aria-labelledby="preferences-heading">
      <div className="seller-panel-heading">
        <div><h2 id="preferences-heading">{t('profile.preferences')}</h2><p>{t('profile.preferences.hint')}</p></div>
      </div>
      <div className="pref-row">
        <span className="seller-field-label">{t('profile.appearance')}</span>
        <Segmented name="appearance" label={t('profile.appearance')} options={appearanceOptions} value={themeMode} onChange={setThemeMode} />
      </div>
      <div className="pref-row">
        <span className="seller-field-label">{t('profile.language')}</span>
        <Segmented name="language" label={t('profile.language')} options={languageOptions} value={locale} onChange={setLocale} />
      </div>
    </section>
  );
}

// One labelled input with its server-side error shown underneath.
function Field({ id, field, value, error, onChange }) {
  const { t } = usePreferences();
  const Input = field.multiline ? 'textarea' : 'input';
  return (
    <label className="seller-field">
      <span className="seller-field-label">{t(field.labelKey)}{field.required ? <span aria-hidden="true"> *</span> : <span className="seller-optional"> {t('common.optionalTag')}</span>}</span>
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
      {field.hintKey && !error && <small>{t(field.hintKey)}</small>}
      {error && <span className="commerce-error" id={`${id}-error`} role="alert">{error}</span>}
    </label>
  );
}

const emptyAddress = { label: 'Home', line1: '', line2: '', city: '', state: '', country: '', zip: '', phone: '' };
const addressInputs = [
  { name: 'label', labelKey: 'address.labelShort', max: 160, autoComplete: 'off' },
  { name: 'phone', labelKey: 'address.phone', max: 20, required: true, type: 'tel', autoComplete: 'tel' },
  { name: 'line1', labelKey: 'address.line1', max: 160, required: true, autoComplete: 'address-line1' },
  { name: 'line2', labelKey: 'address.line2', max: 160, autoComplete: 'address-line2' },
  { name: 'city', labelKey: 'address.city', max: 160, required: true, autoComplete: 'address-level2' },
  { name: 'state', labelKey: 'address.state', max: 160, autoComplete: 'address-level1' },
  { name: 'country', labelKey: 'address.country', max: 160, required: true, autoComplete: 'country-name' },
  { name: 'zip', labelKey: 'address.zip', max: 160, required: true, autoComplete: 'postal-code' },
];

function AddressBook() {
  const { t } = usePreferences();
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
      .catch((error) => setListError(error?.response?.data?.error || t('profile.addressesLoadError')))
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
      showError(error, t('profile.addressSaveError'));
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
    if (!window.confirm(t('profile.removeAddressConfirm', { label: address.label, line1: address.line1 }))) return;
    runAction(() => api.archiveAddress(address.id), t('profile.addressRemoveError'));
  }

  return (
    <>
    <section className="seller-panel" aria-labelledby="addresses-heading">
      <div className="seller-panel-heading">
        <div><h2 id="addresses-heading">{t('profile.addresses')}</h2><p>{t('profile.addressesHint')}</p></div>
      </div>
      {listError && <p className="seller-alert seller-alert--error" role="alert">{listError}</p>}
      {loading ? <p role="status">{t('profile.loadingAddresses')}</p> : addresses.length === 0 ? (
        <p className="profile-address-empty">{t('profile.noAddresses')}</p>
      ) : (
        <ul className="profile-address-list">
          {addresses.map((address) => (
            <li className={`profile-address-card${editingId === address.id ? ' is-editing' : ''}`} key={address.id}>
              <div className="profile-address-copy">
                <strong>
                  {address.label}
                  {address.isDefault && <span className="seller-status-badge seller-status--published">{t('profile.default')}</span>}
                </strong>
                <span>{[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}</span>
                {address.phone && <span>{address.phone}</span>}
              </div>
              <div className="profile-address-actions">
                <button type="button" className="seller-button seller-button--quiet" onClick={() => openForm(address)} disabled={busy}>{t('common.edit')}</button>
                {!address.isDefault && (
                  <button type="button" className="seller-button seller-button--quiet" disabled={busy}
                    onClick={() => runAction(() => api.setDefaultAddress(address.id), t('profile.addressDefaultError'))}>{t('profile.setDefault')}</button>
                )}
                <button type="button" className="seller-button seller-button--quiet profile-address-remove" onClick={() => remove(address)} disabled={busy}>{t('cart.remove')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editingId === null && !loading && (
        <button type="button" className="seller-button seller-button--primary profile-address-add" onClick={() => openForm(null)} disabled={busy}>{t('profile.addAddress')}</button>
      )}
    </section>
    {editingId !== null && (
      <section className="seller-panel profile-address-form" aria-labelledby="address-form-heading">
        <form className="seller-form" onSubmit={save} noValidate>
          <h2 id="address-form-heading">{t(editingId === 'new' ? 'profile.addAnAddress' : 'profile.editAddress')}</h2>
          {addressInputs.map((field) => (
            <Field key={field.name} id={`address-${field.name}`} field={field} value={values[field.name]} error={fieldErrors[field.name]}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
          ))}
          {formError && <p className="seller-alert seller-alert--error" role="alert">{formError}</p>}
          <div className="seller-form-actions">
            <button type="button" className="seller-button seller-button--quiet" onClick={() => setEditingId(null)} disabled={busy}>{t('common.cancel')}</button>
            <button type="submit" className="seller-button seller-button--primary" disabled={busy}>{busy ? t('common.saving') : t('profile.saveAddress')}</button>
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
  { titleKey: 'store.details', hintKey: 'store.detailsHint', fields: [
    { name: 'storeName', labelKey: 'store.name', max: 120, required: true, autoComplete: 'organization' },
    { name: 'description', labelKey: 'store.description', max: 3000, multiline: true },
  ] },
  { titleKey: 'store.contact', hintKey: 'store.contactHint', fields: [
    { name: 'contactEmail', labelKey: 'store.contactEmail', max: 254, type: 'email', autoComplete: 'email' },
    { name: 'contactPhone', labelKey: 'store.contactPhone', max: 50, type: 'tel', autoComplete: 'tel', hintKey: 'store.phoneHint' },
  ] },
  { titleKey: 'store.address', hintKey: 'store.addressHint', fields: [
    { name: 'addressLine1', labelKey: 'store.addressLine1', max: 200, required: true, autoComplete: 'address-line1' },
    { name: 'addressLine2', labelKey: 'store.addressLine2', max: 200, autoComplete: 'address-line2' },
    { name: 'city', labelKey: 'address.city', max: 100, required: true, autoComplete: 'address-level2' },
    { name: 'state', labelKey: 'address.state', max: 100, autoComplete: 'address-level1' },
    { name: 'country', labelKey: 'address.country', max: 100, required: true, autoComplete: 'country-name' },
    { name: 'postalCode', labelKey: 'address.zip', max: 30, autoComplete: 'postal-code' },
  ] },
];

function StoreSetupForm({ user, onCreated, onCancel }) {
  const { t } = usePreferences();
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
      else setError(data?.error || t('store.createError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="seller-panel" aria-labelledby="store-setup-heading">
      <div className="seller-panel-heading">
        <div><h2 id="store-setup-heading">{t('store.startSelling')}</h2><p>{t('store.startSellingHint')}</p></div>
      </div>
      <form className="seller-form" onSubmit={submit}>
        <div className="seller-form-grid">
          {storeSections.map((section) => (
            <section className="seller-form-section" key={section.titleKey}>
              <div className="seller-section-heading"><h3>{t(section.titleKey)}</h3><p>{t(section.hintKey)}</p></div>
              {section.fields.map((field) => (
                <Field key={field.name} id={`store-${field.name}`} field={field} value={values[field.name]} error={fieldErrors[field.name]}
                  onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
              ))}
            </section>
          ))}
        </div>
        {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
        <div className="seller-form-actions">
          <button type="button" className="seller-button" onClick={onCancel} disabled={submitting}>{t('common.cancel')}</button>
          <button type="submit" className="seller-button seller-button--primary" disabled={submitting}>{submitting ? t('store.creating') : t('profile.becomeSeller')}</button>
        </div>
      </form>
    </section>
  );
}

export default function ProfilePage() {
  const { user, ready, refreshAfterBecomingSeller, logout } = useRequireAuth();
  const { t } = usePreferences();
  const router = useRouter();
  const [showStoreSetup, setShowStoreSetup] = useState(false);

  if (!ready) {
    return <section className="seller-panel seller-profile-prompt" role="status"><h1>{t('profile.title')}</h1><p>{t('profile.loading')}</p></section>;
  }

  async function handleStoreCreated(token) {
    await refreshAfterBecomingSeller(token);
    router.push('/seller/dashboard');
  }

  async function handleLogout() {
    if (!window.confirm(t('profile.logoutConfirm'))) return;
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
        <div><h1>{t('profile.title')}</h1><p>{t('profile.subtitle')}</p></div>
      </header>
      <section className="seller-panel seller-account-card">
        <span className="seller-avatar">{user.fullName?.charAt(0)?.toUpperCase() || 'U'}</span>
        <div><h2>{user.fullName}</h2><p>{user.email}</p></div>
        {user.isSeller ? (
          <Link className="seller-button seller-button--primary seller-account-action" href="/seller/dashboard">{t('nav.sellerCenter')}</Link>
        ) : !showStoreSetup && (
          <button type="button" className="seller-button seller-button--primary seller-account-action" onClick={() => setShowStoreSetup(true)}>{t('profile.becomeSeller')}</button>
        )}
      </section>
      {!user.isSeller && showStoreSetup && (
        <StoreSetupForm user={user} onCreated={handleStoreCreated} onCancel={() => setShowStoreSetup(false)} />
      )}
      <PreferencesCard />
      <AddressBook />
      <div className="seller-form-actions">
        <button type="button" className="seller-button" onClick={handleLogout}>{t('profile.logout')}</button>
      </div>
    </div>
  );
}
