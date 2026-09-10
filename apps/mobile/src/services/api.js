import * as SecureStore from 'expo-secure-store';
import { createApiClient } from '@shopwithme/shared';

// Point this at your machine's LAN IP when testing on a physical device
// (localhost won't resolve from a phone/simulator to your dev machine).
const API_URL = 'http://localhost:4000/api';

export const api = createApiClient({
  baseURL: API_URL,
  getToken: () => SecureStore.getItemAsync('token'),
});

export const tokenStorage = {
  save: (token) => SecureStore.setItemAsync('token', token),
  clear: () => SecureStore.deleteItemAsync('token'),
};
