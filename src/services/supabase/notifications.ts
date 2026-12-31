import { getClient } from './client';

export type NotificationType =
  | 'post_like'
  | 'post_comment'
  | 'comment_reply'
  | 'direct_message'
  | 'community_join'
  | 'community_leave'
  | 'community_announcement'
  | 'event_created'
  | 'event_join'
  | 'event_updated'
  | 'event_cancelled';

export type SocialNotification = {
  notification_id: string;
  notification_type: NotificationType;
  actor_id: string;
  actor_full_name: string;
  actor_username: string;
  actor_avatar_base64: string | null;
  community_name: string | null;
  event_title: string | null;
  post_id: string | null;
  comment_id: string | null;
  conversation_id: string | null;
  community_id: string | null;
  announcement_id: string | null;
  event_id: string | null;
  created_at: string;
  read_at: string | null;
};

export async function listNotifications(limit = 50): Promise<SocialNotification[]> {
  const { data, error } = await getClient().rpc('streetroots_list_my_notifications', {
    p_limit: limit,
  });
  if (error) throw error;
  return data ?? [];
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { data, error } = await getClient().rpc('streetroots_unread_notification_count');
  if (error) throw error;
  return data ?? 0;
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await getClient().rpc('streetroots_mark_notification_read', {
    p_notification_id: notificationId,
  });
  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<void> {
  const { error } = await getClient().rpc('streetroots_mark_all_notifications_read');
  if (error) throw error;
}

export function subscribeToNotifications(
  userId: string,
  onChange: () => void,
  onError: (message: string) => void,
  onSubscribed?: () => void,
) {
  const client = getClient();
  let needsResync = false;
  const channel = client
    .channel(`notifications:${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${userId}`,
      },
      onChange,
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        if (needsResync) {
          needsResync = false;
          onSubscribed?.();
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        needsResync = true;
        onError('Live notifications disconnected. Retry to reconnect.');
      }
    });
  return () => {
    void client.removeChannel(channel);
  };
}
