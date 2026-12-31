import type { SocialNotification } from '@/services/supabase/notifications';

export type NotificationTarget =
  | { pathname: '/posts/[id]'; params: { id: string } }
  | { pathname: '/groups/[id]'; params: { id: string } }
  | { pathname: '/messages/[id]'; params: { id: string } }
  | { pathname: '/events/[id]'; params: { id: string } };

const staticPushRoutes = new Set(['/notifications', '/messages', '/community', '/explore']);
const dynamicPushPattern = /^\/(posts|groups|messages|events)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function safePushRoute(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const route = raw.trim();
  if (staticPushRoutes.has(route) || dynamicPushPattern.test(route)) return route;
  return null;
}

export function notificationTarget(
  notification: Pick<
    SocialNotification,
    'notification_type' | 'post_id' | 'conversation_id' | 'community_id' | 'event_id'
  >,
): NotificationTarget | null {
  switch (notification.notification_type) {
    case 'post_like':
    case 'post_comment':
    case 'comment_reply':
      return notification.post_id
        ? { pathname: '/posts/[id]', params: { id: notification.post_id } }
        : null;
    case 'direct_message':
      return notification.conversation_id
        ? { pathname: '/messages/[id]', params: { id: notification.conversation_id } }
        : null;
    case 'community_join':
    case 'community_leave':
    case 'community_announcement':
      return notification.community_id
        ? { pathname: '/groups/[id]', params: { id: notification.community_id } }
        : null;
    case 'event_created':
    case 'event_join':
    case 'event_updated':
    case 'event_cancelled':
      return notification.event_id
        ? { pathname: '/events/[id]', params: { id: notification.event_id } }
        : null;
  }
}
