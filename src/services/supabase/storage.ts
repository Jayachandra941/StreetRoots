import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { chunkedStore, type Store } from './secureChunks';

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
export const sessionStorage: Store =
  Platform.OS === 'web'
    ? {
        async getItem(key) {
          return window.localStorage.getItem(key);
        },
        async setItem(key, value) {
          window.localStorage.setItem(key, value);
        },
        async removeItem(key) {
          window.localStorage.removeItem(key);
        },
      }
    : chunkedStore({
        getItem: (key) => SecureStore.getItemAsync(key, options),
        setItem: (key, value) => SecureStore.setItemAsync(key, value, options),
        removeItem: (key) => SecureStore.deleteItemAsync(key, options),
      });
