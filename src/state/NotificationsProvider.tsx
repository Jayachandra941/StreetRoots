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
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
  type SocialNotification,
} from '@/services/supabase/notifications';
import { useAuth } from './AuthProvider';

type NotificationState = {
  notifications: SocialNotification[];
  unreadCount: number;
  loading: boolean;
  error: string;
  refresh: () => void;
  markRead: (notificationId: string) => Promise<void>;
  markAllRead: () => Promise<void>;
};

const Context = createContext<NotificationState | null>(null);

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Notifications are temporarily unavailable.';
}

export function NotificationsProvider({ children }: PropsWithChildren) {
  const { access } = useAuth();
  const userId = access.stage === 'ready' ? access.id : null;
  const generation = useRef(0);
  const [state, setState] = useState(() => ({
    userId,
    notifications: [] as SocialNotification[],
    unreadCount: 0,
    loading: false,
    error: '',
  }));
  if (state.userId !== userId) {
    setState({
      userId,
      notifications: [],
      unreadCount: 0,
      loading: false,
      error: '',
    });
  }
  const activeState =
    state.userId === userId
      ? state
      : { userId, notifications: [], unreadCount: 0, loading: false, error: '' };
  const { notifications, unreadCount, loading, error } = activeState;
  const [subscriptionRevision, setSubscriptionRevision] = useState(0);

  const load = useCallback(
    async (showLoading: boolean) => {
      if (!userId) return;
      const request = ++generation.current;
      if (showLoading) {
        setState((current) =>
          current.userId === userId
            ? { ...current, loading: true, error: '' }
            : current,
        );
      }
      try {
        const [nextNotifications, nextUnread] = await Promise.all([
          listNotifications(),
          getUnreadNotificationCount(),
        ]);
        if (request === generation.current) {
          setState((current) =>
            current.userId === userId
              ? {
                  ...current,
                  notifications: nextNotifications,
                  unreadCount: nextUnread,
                  error: '',
                }
              : current,
          );
        }
      } catch (reason) {
        if (request === generation.current) {
          setState((current) =>
            current.userId === userId ? { ...current, error: messageOf(reason) } : current,
          );
        }
      } finally {
        if (request === generation.current) {
          setState((current) =>
            current.userId === userId ? { ...current, loading: false } : current,
          );
        }
      }
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void load(true);
    const unsubscribe = subscribeToNotifications(
      userId,
      () => {
        if (active) void load(false);
      },
      (message) => {
        if (active) {
          setState((current) =>
            current.userId === userId ? { ...current, error: message } : current,
          );
        }
      },
      () => {
        if (active) void load(false);
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [load, subscriptionRevision, userId]);

  const refresh = useCallback(() => setSubscriptionRevision((value) => value + 1), []);

  const markRead = useCallback(
    async (notificationId: string) => {
      const wasUnread = notifications.some(
        (item) => item.notification_id === notificationId && !item.read_at,
      );
      try {
        await markNotificationRead(notificationId);
        setState((current) =>
          current.userId === userId
            ? {
                ...current,
                notifications: current.notifications.map((item) =>
                  item.notification_id === notificationId && !item.read_at
                    ? { ...item, read_at: new Date().toISOString() }
                    : item,
                ),
                unreadCount: wasUnread ? Math.max(0, current.unreadCount - 1) : current.unreadCount,
              }
            : current,
        );
      } catch (reason) {
        setState((current) =>
          current.userId === userId ? { ...current, error: messageOf(reason) } : current,
        );
        throw reason;
      }
    },
    [notifications, userId],
  );

  const markAllRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      const readAt = new Date().toISOString();
      setState((current) =>
        current.userId === userId
          ? {
              ...current,
              notifications: current.notifications.map((item) =>
                item.read_at ? item : { ...item, read_at: readAt },
              ),
              unreadCount: 0,
            }
          : current,
      );
    } catch (reason) {
      setState((current) =>
        current.userId === userId ? { ...current, error: messageOf(reason) } : current,
      );
      throw reason;
    }
  }, [userId]);

  const value = useMemo(
    () => ({ notifications, unreadCount, loading, error, refresh, markRead, markAllRead }),
    [notifications, unreadCount, loading, error, refresh, markRead, markAllRead],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useNotifications() {
  const value = useContext(Context);
  if (!value) throw new Error('NotificationsProvider is missing.');
  return value;
}
