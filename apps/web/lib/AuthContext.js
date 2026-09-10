import { createContext, useContext, useEffect, useState } from 'react';
import { api, tokenStorage } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('buyer'); // 'buyer' | 'seller' — UI toggle only

  useEffect(() => {
    api.me()
      .then(({ data }) => setUser(data.user))
      .catch(() => setUser(null))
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
