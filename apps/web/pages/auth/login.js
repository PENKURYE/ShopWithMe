import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import AuthField from '../../components/AuthField';
import AuthMark from '../../components/AuthMark';
import { useAuth } from '../../lib/AuthContext';
import { safeNextPath } from '../../lib/safeNextPath';
import { usePreferences } from '../../lib/PreferencesContext';

export default function LoginPage() {
  const { t } = usePreferences();
  const { login, sessionEnded } = useAuth();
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
        <AuthMark />
        <h1 id="login-title">{t('auth.loginTitle')}</h1>
        <p className="auth-subtitle" role="status">{t(sessionEnded ? 'auth.sessionEnded' : 'auth.loginSubtitle')}</p>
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
          <Link className="auth-forgot" href={router.query.next ? `/auth/forgot-password?next=${encodeURIComponent(safeNextPath(router.query.next))}` : '/auth/forgot-password'}>{t('auth.forgot')}</Link>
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
