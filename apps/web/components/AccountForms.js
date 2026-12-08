import { useState } from 'react';
import { passwordProblem } from '@shopwithme/shared';
import Field from './Field';
import { useAuth } from '../lib/AuthContext';
import { usePreferences } from '../lib/PreferencesContext';

const FORMS = {
  profile: {
    titleKey: 'profile.edit', savedKey: 'profile.saved', errorKey: 'profile.saveError',
    fields: [
      { name: 'fullName', labelKey: 'auth.fullName', max: 100, required: true, autoComplete: 'name' },
      { name: 'phone', labelKey: 'address.phone', max: 20, type: 'tel', autoComplete: 'tel' },
    ],
  },
  password: {
    titleKey: 'profile.changePassword', savedKey: 'profile.passwordSaved', errorKey: 'profile.passwordError', noteKey: 'profile.otherDevices',
    fields: [
      { name: 'currentPassword', labelKey: 'profile.currentPassword', type: 'password', required: true, autoComplete: 'current-password' },
      { name: 'password', labelKey: 'auth.newPassword', type: 'password', required: true, autoComplete: 'new-password', hintKey: 'auth.passwordRule' },
    ],
  },
};

// The Edit profile and Change password buttons, and the form each one opens.
export default function AccountForms() {
  const { user, updateProfile, changePassword } = useAuth();
  const { t } = usePreferences();
  const [open, setOpen] = useState(null); // 'profile' | 'password'
  const [lastOpen, setLastOpen] = useState(null); // its button gets the keyboard focus back when the form closes
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({}); // by field name, or `form`
  const [savedKey, setSavedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const form = FORMS[open];

  function openForm(name) {
    setOpen(name);
    setLastOpen(name);
    setValues(name === 'profile' ? { fullName: user.fullName, phone: user.phone || '' } : { currentPassword: '', password: '' });
    setErrors({});
    setSavedKey('');
  }

  async function save(event) {
    event.preventDefault();
    const problem = open === 'password' && passwordProblem(values.password);
    if (problem) return setErrors({ password: t(problem) });
    setBusy(true);
    setErrors({});
    try {
      await (open === 'profile' ? updateProfile : changePassword)(values);
      setSavedKey(form.savedKey);
      setOpen(null);
    } catch (error) {
      const data = error?.response?.data;
      setErrors({ [data?.field || 'form']: data?.error || t(form.errorKey) });
    } finally {
      setBusy(false);
    }
  }

  if (!form) {
    return (
      <div className="account-forms">
        {savedKey && <p className="seller-alert seller-alert--success" role="status">{t(savedKey)}</p>}
        <div className="account-forms-buttons">
          {Object.entries(FORMS).map(([name, { titleKey }]) => (
            <button key={name} type="button" className="seller-button" autoFocus={name === lastOpen} onClick={() => openForm(name)}>{t(titleKey)}</button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <form className="account-forms" onSubmit={save} aria-labelledby="account-form-heading">
      <h3 id="account-form-heading">{t(form.titleKey)}</h3>
      {form.fields.map((field, index) => (
        <Field key={field.name} id={`account-${field.name}`} field={field} value={values[field.name]} error={errors[field.name]} autoFocus={index === 0}
          onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
      ))}
      {form.noteKey && <p className="account-forms-note">{t(form.noteKey)}</p>}
      {errors.form && <p className="seller-alert seller-alert--error" role="alert">{errors.form}</p>}
      <div className="seller-form-actions">
        <button type="button" className="seller-button seller-button--quiet" onClick={() => setOpen(null)} disabled={busy}>{t('common.cancel')}</button>
        <button type="submit" className="seller-button seller-button--primary" disabled={busy}>{t(busy ? 'common.saving' : 'common.save')}</button>
      </div>
    </form>
  );
}
