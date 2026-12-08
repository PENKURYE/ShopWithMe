import { createContext, useContext, useEffect, useState } from 'react';
import Router from 'next/router';
import { api, tokenStorage } from './api';
import { loginHref } from './safeNextPath';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('buyer'); // 'buyer' | 'seller' — UI toggle only
  const [sessionEnded, setSessionEnded] = useState(false); // the login page says why it opened

  useEffect(() => api.onSessionEnded(() => {
    logout();
    setSessionEnded(true);
    if (!Router.pathname.startsWith('/auth/')) Router.replace(loginHref(Router.asPath));
  }), []);

  useEffect(() => {
    // Only attempt to fetch the user session if a token exists.
    // This avoids a needless 401 request for guests and silences expected auth errors.
    const hasToken = typeof window !== 'undefined' && localStorage.getItem('token');
    if (!hasToken) {
      setUser(null);
      setLoading(false);
      return;
    }
    // Bounded so a hung API can't leave the startup skeleton up forever; a timeout counts as logged out.
    api.me({ timeout: 8000 })
      .then(({ data }) => setUser(data.user))
      .catch(() => setUser(null)) // a login the server rejects is handled by onSessionEnded above
      .finally(() => setLoading(false));
  }, []);

  function startSession({ data }) {
    tokenStorage.save(data.token);
    setUser(data.user);
    setSessionEnded(false);
  }

  const login = async (email, password) => startSession(await api.login({ email, password }));
  const register = async (payload) => startSession(await api.register(payload));
  const resetPassword = async (payload) => startSession(await api.resetPassword(payload));
  const changePassword = async (payload) => startSession(await api.changePassword(payload));

  async function updateProfile(payload) {
    const { data } = await api.updateProfile(payload);
    setUser(data.user);
  }

  function logout() {
    tokenStorage.clear();
    setUser(null);
    setMode('buyer');
    setSessionEnded(false);
  }

  async function refreshAfterBecomingSeller(newToken) {
    tokenStorage.save(newToken);
    const { data } = await api.me();
    setUser(data.user);
    setMode('seller');
  }

  return (
    <AuthContext.Provider value={{
      user, loading, mode, setMode, sessionEnded,
      login, register, resetPassword, changePassword, updateProfile, logout, refreshAfterBecomingSeller,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
