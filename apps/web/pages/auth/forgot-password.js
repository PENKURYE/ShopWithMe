import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { passwordProblem } from '@shopwithme/shared';
import AuthField from '../../components/AuthField';
import AuthMark from '../../components/AuthMark';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';
import { loginHref, safeNextPath } from '../../lib/safeNextPath';
import { usePreferences } from '../../lib/PreferencesContext';

export default function ForgotPasswordPage() {
  const { t } = usePreferences();
  const { resetPassword } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({}); // { code, password, form }
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // seconds until another code can be sent

  useEffect(() => {
    if (!wait) return undefined;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function run(action) {
    setBusy(true);
    setErrors({});
    try {
      await action();
    } catch (err) {
      const data = err?.response?.data;
      setErrors({ [data?.field || 'form']: data?.error || t('auth.resetFailed') });
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () => run(async () => {
    await api.forgotPassword(email);
    setCode('');
    setCodeSent(true);
    setWait(60);
  });

  function handleSubmit(e) {
    e.preventDefault();
    if (!codeSent) return sendCode();
    const problem = passwordProblem(password);
    if (problem) return setErrors({ password: t(problem) });
    return run(async () => {
      await resetPassword({ email, code, password });
      router.push(safeNextPath(router.query.next));
    });
  }

  function changeEmail() {
    setCodeSent(false);
    setCode('');
    setErrors({});
    setWait(0);
  }

  return (
    <div className="auth-page">
      <section className="auth-card" aria-labelledby="reset-title">
        <AuthMark />
        <h1 id="reset-title">{t('auth.resetTitle')}</h1>
        <p className="auth-subtitle" role="status">{t(codeSent ? 'auth.codeSent' : 'auth.resetSubtitle')}</p>
        <form className="auth-form" onSubmit={handleSubmit}>
          {codeSent ? (
            <>
              <AuthField
                key="code"
                label={t('auth.code')}
                icon="password"
                type="text"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength="6"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                error={errors.code}
                autoFocus
                required
              />
              <AuthField
                key="password"
                label={t('auth.newPassword')}
                icon="password"
                type="password"
                name="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hint={t('auth.passwordRule')}
                error={errors.password}
                required
              />
            </>
          ) : (
            <AuthField
              key="email"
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
          )}
          {errors.form && <p className="auth-error" role="alert">{errors.form}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy && <span className="auth-spinner" aria-hidden="true" />}
            {t(codeSent ? 'auth.saveAndLogin' : 'auth.sendCode')}
          </button>
        </form>
        {codeSent ? (
          <p className="auth-switch auth-switch--split">
            <button type="button" onClick={sendCode} disabled={busy || wait > 0}>
              {wait ? t('auth.resendIn', { seconds: wait }) : t('auth.resend')}
            </button>
            <button type="button" onClick={changeEmail} disabled={busy}>{t('auth.otherEmail')}</button>
          </p>
        ) : (
          <p className="auth-switch"><Link href={loginHref(router.query.next)}>{t('auth.loginTitle')}</Link></p>
        )}
      </section>
    </div>
  );
}
