import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from './AuthContext';
import { loginHref } from './safeNextPath';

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
