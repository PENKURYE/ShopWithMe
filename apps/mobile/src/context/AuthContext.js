import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { api, tokenStorage } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // 'mode' is purely a UI toggle: which tab set to show. A user only sees the
  // Seller mode option once their account has isSeller = true.
  const [mode, setMode] = useState('buyer'); // 'buyer' | 'seller'
  const [sessionEnded, setSessionEnded] = useState(false); // the login screen says why it opened

  useEffect(() => api.onSessionEnded(async () => {
    await logout();
    setSessionEnded(true);
  }), []);

  useEffect(() => {
    (async () => {
      try {
        // Like web: no saved token means logged out, without a request.
        if (!(await SecureStore.getItemAsync('token'))) return;
        // Bounded so a hung API can't leave the startup skeleton up forever; a timeout counts as logged out.
        const { data } = await api.me({ timeout: 8000 });
        setUser(data.user);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function startSession({ data }) {
    await tokenStorage.save(data.token);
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

  async function logout() {
    await tokenStorage.clear();
    setUser(null);
    setMode('buyer');
    setSessionEnded(false);
  }

  // Called after a buyer completes the "become a seller" flow.
  async function refreshAfterBecomingSeller(newToken) {
    await tokenStorage.save(newToken);
    const { data } = await api.me();
    setUser(data.user);
    setMode('seller');
  }

  const value = {
    user, loading, mode, setMode, sessionEnded,
    login, register, resetPassword, changePassword, updateProfile, logout, refreshAfterBecomingSeller,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
