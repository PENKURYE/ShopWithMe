import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { passwordProblem } from '@shopwithme/shared';
import AuthField from '../../components/AuthField';
import AuthMark from '../../components/AuthMark';
import { useAuth } from '../../lib/AuthContext';
import { safeNextPath } from '../../lib/safeNextPath';
import { usePreferences } from '../../lib/PreferencesContext';

export default function RegisterPage() {
  const { t } = usePreferences();
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    const problem = passwordProblem(password);
    setPasswordError(problem ? t(problem) : '');
    setError('');
    if (problem) return;
    setSubmitting(true);
    try {
      await register({ fullName, email, password });
      router.push(safeNextPath(router.query.next));
    } catch (err) {
      const data = err?.response?.data;
      (data?.field === 'password' ? setPasswordError : setError)(data?.error || t('auth.registerFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-card" aria-labelledby="create-account-title">
        <AuthMark />
        <h1 id="create-account-title">{t('auth.registerTitle')}</h1>
        <p className="auth-subtitle">{t('auth.registerSubtitle')}</p>

        <form className="auth-form" onSubmit={handleSubmit}>
          <AuthField
            label={t('auth.fullName')}
            icon="name"
            type="text"
            name="fullName"
            autoComplete="name"
            placeholder={t('auth.fullNamePlaceholder')}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <AuthField
            label={t('auth.email')}
            icon="email"
            type="email"
            name="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <AuthField
            label={t('auth.password')}
            icon="password"
            type="password"
            name="password"
            autoComplete="new-password"
            placeholder={t('auth.newPasswordPlaceholder')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={t('auth.passwordRule')}
            error={passwordError}
            required
          />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                {t('auth.creatingAccount')}
              </>
            ) : t('auth.createAccount')}
          </button>
        </form>

        <p className="auth-switch">
          {t('auth.haveAccount')} <Link href="/auth/login">{t('auth.loginTitle')}</Link>
        </p>
        <div className="seller-note">
          <span className="seller-note-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9.5 12 4l9 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5v-10Z" />
              <path d="M8 21v-7h8v7M3.5 10 12 15l8.5-5" />
            </svg>
          </span>
          <p>{t('auth.oneAccount')}</p>
        </div>
      </section>
    </div>
  );
}
