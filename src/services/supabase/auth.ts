import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getClient } from './client';
import { unregisterSavedPushToken } from './push';
import { sessionStorage } from './storage';

// Expo Go does not register the custom streetroots:// scheme, so email callbacks
// cannot reopen the app inside Expo Go (they land on a blank browser page).
export function isExpoGo() {
  return Platform.OS !== 'web' && Constants.appOwnership === 'expo';
}

const recoveryKey = 'streetroots-password-recovery';
export const recovery = {
  start: (id: string) => sessionStorage.setItem(recoveryKey, id),
  active: async (id: string) => (await sessionStorage.getItem(recoveryKey)) === id,
  clear: () => sessionStorage.removeItem(recoveryKey),
};

function callbackUrl() {
  return Platform.OS === 'web'
    ? window.location.origin + '/auth/callback'
    : 'streetroots://auth/callback';
}

export async function logIn(email: string, password: string) {
  const { data, error } = await getClient().auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.session) throw error ?? new Error('Missing session');
}

export async function register(email: string, password: string): Promise<'ready' | 'verify' | 'exists'> {
  const { data, error } = await getClient().auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: callbackUrl() },
  });
  if (error || !data.user) throw error ?? new Error('Missing registration');
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) return 'exists';
  return data.session === null ? 'verify' : 'ready';
}

export async function requestLink(email: string, kind: 'verify' | 'forgot') {
  const auth = getClient().auth;
  const address = email.trim();
  const { error } =
    kind === 'verify'
      ? await auth.resend({
          type: 'signup',
          email: address,
          options: { emailRedirectTo: callbackUrl() },
        })
      : await auth.resetPasswordForEmail(address, { redirectTo: callbackUrl() });
  if (error) throw error;
}

export async function exchangeCode(code: string, flowId?: string) {
  const { data, error } = await getClient().auth.exchangeCodeForSession(
    code,
    flowId ? { flowId } : undefined,
  );
  if (error || !data.session) throw error ?? new Error('Missing session');
  return data.session.user.id;
}

export async function changePassword(password: string) {
  const { error } = await getClient().auth.updateUser({ password });
  if (error) throw error;
  await recovery.clear();
}

export async function logOut() {
  try {
    await unregisterSavedPushToken();
  } catch {
    // Best-effort cleanup so logout still succeeds offline or when token is stale.
  }
  const { error } = await getClient().auth.signOut({ scope: 'local' });
  if (error) throw error;
  await recovery.clear();
}
