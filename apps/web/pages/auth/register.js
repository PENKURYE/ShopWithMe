import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import AuthField from '../../components/AuthField';
import { useAuth } from '../../lib/AuthContext';
import { safeNextPath } from '../../lib/useRequireAuth';
import { usePreferences } from '../../lib/PreferencesContext';

export default function RegisterPage() {
  const { t } = usePreferences();
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await register({ fullName, email, password });
      router.push(safeNextPath(router.query.next));
    } catch (err) {
      setError(err?.response?.data?.error || t('auth.registerFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-card" aria-labelledby="create-account-title">
        <div className="auth-card-mark" aria-hidden="true">
          <svg viewBox="0 0 40 40" fill="none">
            <defs>
              <linearGradient id="auth-bag-gradient" x1="7" y1="5" x2="33" y2="36" gradientUnits="userSpaceOnUse">
                <stop stopColor="#8497FF" />
                <stop offset="1" stopColor="#2785FF" />
              </linearGradient>
            </defs>
            <path d="M12.5 14V11a7.5 7.5 0 0 1 15 0v3" stroke="#5578FF" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M8 14.5h24l2 19H6l2-19Z" fill="url(#auth-bag-gradient)" />
            <path d="M12 18v10" stroke="white" strokeOpacity=".38" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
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
