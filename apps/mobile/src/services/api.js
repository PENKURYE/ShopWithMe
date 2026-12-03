import * as SecureStore from 'expo-secure-store';
import { createApiClient } from '@shopwithme/shared';
import { resolveMobileApiUrl } from './apiConfig';

export const API_URL = resolveMobileApiUrl(process.env.EXPO_PUBLIC_API_URL);

export const api = createApiClient({
  baseURL: API_URL,
  getToken: () => SecureStore.getItemAsync('token'),
});

export const tokenStorage = {
  save: (token) => SecureStore.setItemAsync('token', token),
  clear: () => SecureStore.deleteItemAsync('token'),
};
