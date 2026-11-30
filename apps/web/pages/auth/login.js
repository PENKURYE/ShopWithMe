import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import AuthField from '../../components/AuthField';
import { useAuth } from '../../lib/AuthContext';
import { safeNextPath } from '../../lib/useRequireAuth';

export default function LoginPage() {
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
      setError(err?.response?.data?.error || 'Login failed');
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
        <h1 id="login-title">Log in</h1>
        <p className="auth-subtitle">Welcome back to ShopWithMe.</p>
        <form className="auth-form" onSubmit={handleSubmit}>
          <AuthField
            label="Email"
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
            label="Password"
            icon="password"
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                Logging in...
              </>
            ) : 'Log in'}
          </button>
        </form>
        <p className="auth-switch">
          New to ShopWithMe? <Link href={router.query.next ? `/auth/register?next=${encodeURIComponent(safeNextPath(router.query.next))}` : '/auth/register'}>Create an account</Link>
        </p>
      </section>
    </div>
  );
}
