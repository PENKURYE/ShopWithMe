import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import AuthField from '../../components/AuthField';
import { useAuth } from '../../lib/AuthContext';
import { safeNextPath } from '../../lib/useRequireAuth';
import { usePreferences } from '../../lib/PreferencesContext';

export default function LoginPage() {
  const { t } = usePreferences();
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login(email, password);
      router.push(safeNextPath(router.query.next));
    } catch (err) {
      setError(err?.response?.data?.error || t('auth.loginFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-card auth-card--login" aria-labelledby="login-title">
        <div className="auth-card-mark" aria-hidden="true">
          <svg viewBox="0 0 40 40" fill="none">
            <defs>
              <linearGradient id="login-bag-gradient" x1="7" y1="5" x2="33" y2="36" gradientUnits="userSpaceOnUse">
                <stop stopColor="#8497FF" />
                <stop offset="1" stopColor="#2785FF" />
              </linearGradient>
            </defs>
            <path d="M12.5 14V11a7.5 7.5 0 0 1 15 0v3" stroke="#5578FF" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M8 14.5h24l2 19H6l2-19Z" fill="url(#login-bag-gradient)" />
            <path d="M12 18v10" stroke="white" strokeOpacity=".38" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
        <h1 id="login-title">{t('auth.loginTitle')}</h1>
        <p className="auth-subtitle">{t('auth.loginSubtitle')}</p>
        <form className="auth-form" onSubmit={handleSubmit}>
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
            autoComplete="current-password"
            placeholder={t('auth.passwordPlaceholder')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                {t('auth.loggingIn')}
              </>
            ) : t('auth.loginTitle')}
          </button>
        </form>
        <p className="auth-switch">
          {t('auth.newHere')} <Link href={router.query.next ? `/auth/register?next=${encodeURIComponent(safeNextPath(router.query.next))}` : '/auth/register'}>{t('auth.createAccountLink')}</Link>
        </p>
      </section>
    </div>
  );
}
