import { useEffect, useState } from 'react';
import Field from './Field';
import { api } from '../lib/api';
import { usePreferences } from '../lib/PreferencesContext';

const METHODS = ['KHQR', 'BANK'];
const bankFields = [
  { name: 'bankName', labelKey: 'payout.bankName', max: 100, required: true },
  { name: 'accountNumber', labelKey: 'payout.accountNumber', max: 50, required: true },
];
const commonFields = [
  { name: 'accountName', labelKey: 'payout.accountName', max: 100, required: true, hintKey: 'payout.accountNameHint' },
  { name: 'currentPassword', labelKey: 'payout.password', type: 'password', required: true, autoComplete: 'current-password', hintKey: 'payout.passwordHint' },
];

const valuesFrom = (details) => ({
  method: details?.method || 'KHQR',
  accountName: details?.accountName || '',
  bankName: details?.bankName || '',
  accountNumber: details?.accountNumber || '',
  currentPassword: '',
});

// How the seller wants to be paid. `details` is null until they save it once.
export default function PayoutDetailsForm({ details, onSaved }) {
  const { t } = usePreferences();
  const [values, setValues] = useState(() => valuesFrom(details));
  const [file, setFile] = useState(null);
  const [picture, setPicture] = useState(''); // address of the saved or the newly chosen picture
  const [errors, setErrors] = useState({}); // by field name, or `form`
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0); // a new key empties the file input
  const hasKhqr = Boolean(details?.hasKhqr);

  useEffect(() => {
    let url = '';
    let left = false;
    const show = (blob) => {
      if (left) return;
      url = URL.createObjectURL(blob);
      setPicture(url);
    };
    setPicture('');
    if (file) show(file);
    else if (hasKhqr) api.payoutKhqr().then(({ data }) => show(data)).catch(() => {}); // the form works without it
    return () => {
      left = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, hasKhqr, details?.updatedAt]);

  const set = (name, value) => setValues((current) => ({ ...current, [name]: value }));

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setSaved(false);
    const form = new FormData();
    Object.entries(values).forEach(([name, value]) => form.append(name, value));
    if (file && values.method === 'KHQR') form.append('khqr', file);
    try {
      const { data } = await api.savePayoutDetails(form);
      setValues(valuesFrom(data.details));
      setFile(null);
      setFormKey((key) => key + 1);
      setSaved(true);
      onSaved(data.details);
    } catch (error) {
      const data = error?.response?.data;
      setErrors({ [data?.field || 'form']: data?.error || t('payout.saveError') });
    } finally {
      setBusy(false);
    }
  }

  const field = (entry) => (
    <Field key={entry.name} id={`payout-${entry.name}`} field={entry} value={values[entry.name]} error={errors[entry.name]} onChange={(value) => set(entry.name, value)} />
  );

  return (
    <form className="seller-form payout-form" onSubmit={save}>
      <div className="checkout-form">
        <fieldset className="checkout-address-options">
          <legend>{t('payout.method')}</legend>
          {METHODS.map((method) => (
            <label className="checkout-address-option" key={method}>
              <input type="radio" name="payoutMethod" value={method} checked={values.method === method} onChange={() => set('method', method)} />
              <span className="checkout-address-copy"><strong>{t(`payout.${method}`)}</strong><span>{t(`payout.${method}Hint`)}</span></span>
            </label>
          ))}
        </fieldset>
      </div>
      {values.method === 'KHQR' ? (
        <label className="seller-field">
          <span className="seller-field-label">{t(hasKhqr ? 'payout.newPicture' : 'payout.picture')}</span>
          {picture && <img className="payout-khqr" src={picture} alt={t('payout.pictureAlt')} />}
          <input key={formKey} type="file" accept="image/jpeg,image/png,image/webp" required={!hasKhqr} aria-invalid={Boolean(errors.khqr)}
            aria-describedby={errors.khqr ? 'payout-khqr-error' : undefined} onChange={(event) => setFile(event.target.files[0] || null)} />
          {errors.khqr ? <span className="commerce-error" id="payout-khqr-error" role="alert">{errors.khqr}</span> : <small>{t('payout.pictureHint')}</small>}
        </label>
      ) : bankFields.map(field)}
      {commonFields.map(field)}
      {errors.form && <p className="seller-alert seller-alert--error" role="alert">{errors.form}</p>}
      {saved && <p className="seller-alert seller-alert--success" role="status">{t('payout.saved')}</p>}
      <div className="seller-form-actions">
        <button type="submit" className="seller-button seller-button--primary" disabled={busy}>{t(busy ? 'common.saving' : 'common.save')}</button>
      </div>
    </form>
  );
}
