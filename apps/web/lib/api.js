import { createApiClient } from '@shopwithme/shared';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const API_ORIGIN = new URL(API_URL).origin;

// Uploads are saved as /uploads/<file> on the API server, which runs on a different origin than the web app.
export function assetUrl(src) {
  return typeof src === 'string' && src.startsWith('/uploads/') ? `${API_ORIGIN}${src}` : src;
}

export const api = createApiClient({
  baseURL: API_URL,
  getToken: () => (typeof window !== 'undefined' ? localStorage.getItem('token') : null),
});

export const tokenStorage = {
  save: (token) => localStorage.setItem('token', token),
  clear: () => localStorage.removeItem('token'),
};
