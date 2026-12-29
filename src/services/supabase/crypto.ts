import { CryptoDigestAlgorithm, digest, getRandomValues, randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

// Supabase uses Web Crypto to generate S256 PKCE challenges. Hermes may
// lack these APIs. Supply only the missing primitives using Expo's native SDK.
export function preparePKCE() {
  if (Platform.OS !== 'web') {
    if (!globalThis.crypto)
      Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    if (!globalThis.crypto.getRandomValues) Object.assign(globalThis.crypto, { getRandomValues });
    if (!globalThis.crypto.randomUUID) Object.assign(globalThis.crypto, { randomUUID });
    if (!globalThis.crypto.subtle)
      Object.assign(globalThis.crypto, {
        subtle: {
          digest(algorithm: string, data: BufferSource) {
            if (algorithm !== 'SHA-256') throw new Error('Unsupported digest');
            return digest(CryptoDigestAlgorithm.SHA256, data);
          },
        },
      });
  }
  if (
    !globalThis.crypto?.subtle?.digest ||
    !globalThis.crypto?.getRandomValues ||
    typeof TextEncoder === 'undefined'
  )
    throw new Error('Secure sign-in requires Web Crypto');
}
