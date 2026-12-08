import { useId, useState } from 'react';
import { usePreferences } from '../lib/PreferencesContext';

const icons = {
  name: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  email: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  password: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="2.5" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </>
  ),
};

export default function AuthField({ label, icon, id, type, hint, error, ...inputProps }) {
  const { t } = usePreferences();
  const generatedId = useId();
  const inputId = id || generatedId;
  const isPassword = type === 'password';
  const [passwordVisible, setPasswordVisible] = useState(false);

  return (
    <div className="auth-field">
      <label className="auth-field-label" htmlFor={inputId}>{label}</label>
      <span className={`auth-input-wrap${isPassword ? ' auth-input-wrap--password' : ''}`}>
        <svg className="auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {icons[icon]}
        </svg>
        <input
          {...inputProps}
          id={inputId}
          type={isPassword && passwordVisible ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${inputId}-note` : undefined}
        />
        {isPassword && (
          <button
            className="auth-password-toggle"
            type="button"
            aria-label={t(passwordVisible ? 'auth.hidePassword' : 'auth.showPassword')}
            aria-pressed={passwordVisible}
            aria-controls={inputId}
            disabled={inputProps.disabled}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {passwordVisible ? (
                <>
                  <path d="m3 3 18 18" />
                  <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                  <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a15.7 15.7 0 0 1-3.1 3.8" />
                  <path d="M6.6 6.6C3.7 8.3 2 12 2 12s3.6 7 10 7a10.7 10.7 0 0 0 4.1-.8" />
                </>
              ) : (
                <>
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
          </button>
        )}
      </span>
      {error
        ? <p className="auth-error" id={`${inputId}-note`} role="alert">{error}</p>
        : hint && <p className="auth-hint" id={`${inputId}-note`}>{hint}</p>}
    </div>
  );
}
