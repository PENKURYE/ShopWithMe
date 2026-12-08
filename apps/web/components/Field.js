import { usePreferences } from '../lib/PreferencesContext';

// One labelled input with its server-side error shown underneath.
export default function Field({ id, field, value, error, onChange, autoFocus }) {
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
        autoFocus={autoFocus}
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
