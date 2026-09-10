import { createApiClient } from '@shopwithme/shared';

export const api = createApiClient({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api',
  getToken: () => (typeof window !== 'undefined' ? localStorage.getItem('token') : null),
});

export const tokenStorage = {
  save: (token) => localStorage.setItem('token', token),
  clear: () => localStorage.removeItem('token'),
};
