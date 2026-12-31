import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  getUnreadMessageCount,
  subscribeToIncomingMessages,
} from '@/services/supabase/messaging';
import { useAuth } from './AuthProvider';

type MessagingState = {
  unreadCount: number;
  error: string;
  refresh: () => Promise<void>;
  retry: () => void;
};

const Context = createContext<MessagingState | null>(null);

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Message notifications are unavailable.';
}

export function MessagingProvider({ children }: PropsWithChildren) {
  const { access } = useAuth();
  const userId = access.stage === 'ready' ? access.id : null;
  const generation = useRef(0);
  const [state, setState] = useState(() => ({ userId, unreadCount: 0, error: '' }));
  if (state.userId !== userId) setState({ userId, unreadCount: 0, error: '' });
  const [subscriptionRevision, setSubscriptionRevision] = useState(0);
  const unreadCount = state.userId === userId ? state.unreadCount : 0;
  const error = state.userId === userId ? state.error : '';

  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++generation.current;
    try {
      const count = await getUnreadMessageCount();
      if (request === generation.current) {
        setState((current) =>
          current.userId === userId ? { ...current, unreadCount: count, error: '' } : current,
        );
      }
    } catch (reason) {
      if (request === generation.current) {
        setState((current) =>
          current.userId === userId ? { ...current, error: messageOf(reason) } : current,
        );
      }
      throw reason;
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void refresh().catch(() => undefined);
    const unsubscribe = subscribeToIncomingMessages(
      userId,
      () => {
        if (active) void refresh().catch(() => undefined);
      },
      (message) => {
        if (active) {
          setState((current) =>
            current.userId === userId ? { ...current, error: message } : current,
          );
        }
      },
      () => {
        if (active) void refresh().catch(() => undefined);
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [refresh, subscriptionRevision, userId]);

  const retry = useCallback(() => setSubscriptionRevision((value) => value + 1), []);
  const value = useMemo(() => ({ unreadCount, error, refresh, retry }), [unreadCount, error, refresh, retry]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useMessaging() {
  const value = useContext(Context);
  if (!value) throw new Error('MessagingProvider is missing.');
  return value;
}
