import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { useAuth } from './AuthProvider';
import { refreshPushTokenIfEnabled } from '@/services/supabase/push';
import { safePushRoute } from '@/utils/notificationRoute';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export function PushProvider({ children }: PropsWithChildren) {
  const { access } = useAuth();
  const readyUserId = access.stage === 'ready' ? access.id : null;
  const handledId = useRef<string | null>(null);

  useEffect(() => {
    if (!readyUserId || Platform.OS === 'web') return;
    let active = true;

    void refreshPushTokenIfEnabled(readyUserId).catch(() => undefined);

    const handleRoute = (response: Notifications.NotificationResponse | null, clearLast = false) => {
      if (!active || !response) return;
      const id = response.notification.request.identifier;
      if (handledId.current === id) return;
      const route = safePushRoute(response.notification.request.content.data?.route);
      handledId.current = id;
      if (clearLast) {
        void Notifications.clearLastNotificationResponseAsync?.().catch(() => undefined);
      }
      if (route) router.push(route as Href);
    };

    void Notifications.getLastNotificationResponseAsync().then(
      (response) => handleRoute(response, true),
      () => undefined,
    );
    const sub = Notifications.addNotificationResponseReceivedListener((response) =>
      handleRoute(response, false),
    );
    return () => {
      active = false;
      sub.remove();
    };
  }, [readyUserId]);

  return children;
}
