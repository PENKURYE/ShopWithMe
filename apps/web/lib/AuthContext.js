import { createContext, useContext, useEffect, useState } from 'react';
import { api, tokenStorage } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('buyer'); // 'buyer' | 'seller' — UI toggle only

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
      .catch((err) => {
        // Drop a token the server rejects (expired/invalid) so pages don't keep sending it.
        if (err?.response?.status === 401) tokenStorage.clear();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const { data } = await api.login({ email, password });
    tokenStorage.save(data.token);
    setUser(data.user);
  }

  async function register(payload) {
    const { data } = await api.register(payload);
    tokenStorage.save(data.token);
    setUser(data.user);
  }

  function logout() {
    tokenStorage.clear();
    setUser(null);
    setMode('buyer');
  }

  async function refreshAfterBecomingSeller(newToken) {
    tokenStorage.save(newToken);
    const { data } = await api.me();
    setUser(data.user);
    setMode('seller');
  }

  return (
    <AuthContext.Provider value={{ user, loading, mode, setMode, login, register, logout, refreshAfterBecomingSeller }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
