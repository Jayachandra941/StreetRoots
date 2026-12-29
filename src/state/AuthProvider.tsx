import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { backend } from '@/config/env';
import { recovery } from '@/services/supabase/auth';
import { getClient } from '@/services/supabase/client';
import { getAccount } from '@/services/supabase/profiles';
import { accountAccess, type Access } from './access';

const Context = createContext<{ access: Access; reload: () => void } | null>(null);

async function resolveAccount(id: string, recovering: boolean): Promise<Access> {
  if (recovering) await recovery.start(id);
  // Confirm the restored identity with Auth before using it for profile queries.
  const { data, error } = await getClient().auth.getUser();
  if (error || data.user?.id !== id) throw error ?? new Error('Account changed');
  const email = data.user.email ?? '';
  if (!data.user.email_confirmed_at) return { stage: 'verify', id, email };
  if (recovering || (await recovery.active(id))) return { stage: 'recovery', id, email };
  return accountAccess(id, email, await getAccount(id));
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [access, setAccess] = useState<Access>({
    stage: backend.mode === 'live' ? 'initial' : backend.mode,
  });
  const [revision, setRevision] = useState(0);

  function reload() {
    setAccess({ stage: 'checking' });
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    if (backend.mode !== 'live') return;
    let generation = 0;
    let currentId: string | undefined;
    let confirmed = false;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let timeout = setTimeout(() => {
      if (!generation) setAccess({ stage: 'error' });
    }, 20000);

    function observe(event: AuthChangeEvent, session: Session | null) {
      const id = session?.user.id;
      const verified = !!session?.user.email_confirmed_at;
      if (id && currentId === id && confirmed === verified && event !== 'PASSWORD_RECOVERY') return;
      clearTimeout(timeout);
      confirmed = verified;
      currentId = id;
      const request = ++generation;
      clearTimeout(pending);
      if (!id) {
        setAccess({ stage: 'guest' });
        return;
      }
      if (event !== 'INITIAL_SESSION') setAccess({ stage: 'checking' });
      timeout = setTimeout(() => {
        if (request === generation) setAccess({ stage: 'error' });
      }, 20000);
      // Keep the SDK callback synchronous. Stale results must never reopen an old account.
      pending = setTimeout(() => {
        resolveAccount(id, event === 'PASSWORD_RECOVERY').then(
          (result) => {
            if (request === generation) {
              clearTimeout(timeout);
              setAccess(result);
            }
          },
          () => {
            if (request === generation) {
              clearTimeout(timeout);
              setAccess({ stage: 'error' });
            }
          },
        );
      }, 0);
    }

    try {
      const { auth } = getClient();
      const {
        data: { subscription },
      } = auth.onAuthStateChange(observe);
      const appState =
        Platform.OS === 'web'
          ? null
          : AppState.addEventListener('change', (state) => {
              if (state === 'active') void auth.startAutoRefresh();
              else void auth.stopAutoRefresh();
            });
      return () => {
        generation++;
        clearTimeout(timeout);
        clearTimeout(pending);
        subscription.unsubscribe();
        appState?.remove();
      };
    } catch {
      clearTimeout(timeout);
      const timer = setTimeout(() => setAccess({ stage: 'error' }), 0);
      return () => clearTimeout(timer);
    }
  }, [revision]);
  return <Context.Provider value={{ access, reload }}>{children}</Context.Provider>;
}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error('AuthProvider is missing');
  return value;
}
