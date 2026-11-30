import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from './AuthContext';

// Only allow same-origin, absolute-path redirects (blocks "//evil.com" and "https://…").
export function safeNextPath(value, fallback = '/') {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return fallback;
  }
  return value;
}

export function loginHref(nextPath) {
  const next = safeNextPath(nextPath, '');
  return next ? `/auth/login?next=${encodeURIComponent(next)}` : '/auth/login';
}

// Redirects logged-out visitors to the login page, preserving where they were headed.
// `ready` is true only once auth has resolved and a user is present.
export function useRequireAuth() {
  const auth = useAuth();
  const router = useRouter();
  const { user, loading } = auth;

  useEffect(() => {
    if (loading || user || !router.isReady) return;
    router.replace(loginHref(router.asPath));
  }, [loading, user, router]);

  return { ...auth, ready: !loading && Boolean(user) };
}
