import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, tokenStorage } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // 'mode' is purely a UI toggle: which tab set to show. A user only sees the
  // Seller mode option once their account has isSeller = true.
  const [mode, setMode] = useState('buyer'); // 'buyer' | 'seller'

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.me();
        setUser(data.user);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function login(email, password) {
    const { data } = await api.login({ email, password });
    await tokenStorage.save(data.token);
    setUser(data.user);
  }

  async function register(payload) {
    const { data } = await api.register(payload);
    await tokenStorage.save(data.token);
    setUser(data.user);
  }

  async function logout() {
    await tokenStorage.clear();
    setUser(null);
    setMode('buyer');
  }

  // Called after a buyer completes the "become a seller" flow.
  async function refreshAfterBecomingSeller(newToken) {
    await tokenStorage.save(newToken);
    const { data } = await api.me();
    setUser(data.user);
    setMode('seller');
  }

  const value = { user, loading, mode, setMode, login, register, logout, refreshAfterBecomingSeller };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
