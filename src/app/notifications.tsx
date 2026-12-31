import { router } from 'expo-router';
import { Bell, Check, CheckCheck, ChevronRight, Settings } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Notice, Page } from '@/components/layout';
import { MessageListSkeleton } from '@/components/Skeleton';
import { Avatar, Button, ConfirmDialog, Copy, DemoBadge, IconButton } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { useAuth } from '@/state/AuthProvider';
import { useNotifications } from '@/state/NotificationsProvider';
import { colors } from '@/theme/tokens.json';
import type { SocialNotification } from '@/services/supabase/notifications';
import { notificationTarget } from '@/utils/notificationRoute';
import { formatSocialTime } from '@/utils/socialTime';

function actorAvatar(notification: SocialNotification) {
  return notification.actor_avatar_base64
    ? { uri: 'data:image/jpeg;base64,' + notification.actor_avatar_base64 }
    : require('../../assets/brand/icon.png');
}

function notificationMessage(notification: SocialNotification) {
  const actor = notification.actor_full_name;
  switch (notification.notification_type) {
    case 'post_like':
      return `${actor} liked your post.`;
    case 'post_comment':
      return `${actor} commented on your post.`;
    case 'comment_reply':
      return `${actor} replied to your comment.`;
    case 'direct_message':
      return `${actor} sent you a message.`;
    case 'community_join':
      return `${actor} joined ${notification.community_name ?? 'your community'}.`;
    case 'community_leave':
      return `${actor} left ${notification.community_name ?? 'your community'}.`;
    case 'community_announcement':
      return `${actor} posted an announcement in ${notification.community_name ?? 'your community'}.`;
    case 'event_created':
      return `${actor} posted a new event: ${notification.event_title ?? 'Community event'}.`;
    case 'event_join':
      return `${actor} joined ${notification.event_title ?? 'your event'}.`;
    case 'event_updated':
      return `${actor} updated ${notification.event_title ?? 'an event you joined'}.`;
    case 'event_cancelled':
      return `${actor} cancelled ${notification.event_title ?? 'an event you joined'}.`;
  }
}

function NotificationItem({
  notification,
  onOpen,
  onMarkRead,
}: {
  notification: SocialNotification;
  onOpen: () => void;
  onMarkRead: () => void;
}) {
  const avatar = actorAvatar(notification);
  return (
    <View className="flex-row items-center gap-1 rounded-card bg-white p-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={notificationMessage(notification)}
        onPress={onOpen}
        className="min-h-target flex-1 flex-row items-center gap-3 active:opacity-70"
      >
        <View>
          <Avatar
            person={{
              id: notification.actor_id,
              name: notification.actor_full_name,
              avatar,
            }}
            size={44}
          />
          {!notification.read_at && (
            <View className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-accent" />
          )}
        </View>
        <View className="flex-1 gap-1">
          <Copy variant={notification.read_at ? 'body' : 'label'}>
            {notificationMessage(notification)}
          </Copy>
          <Copy variant="small" tone="muted">
            {formatSocialTime(notification.created_at)}
          </Copy>
        </View>
        {!!notification.read_at && <ChevronRight size={19} color={colors.muted} />}
      </Pressable>
      {!notification.read_at && (
        <IconButton
          icon={Check}
          label="Mark notification as read"
          onPress={onMarkRead}
        />
      )}
    </View>
  );
}

export default function Notifications() {
  const { access } = useAuth();
  const { data, session, dispatch } = useSession();
  const {
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
  } = useNotifications();
  const account = access.stage === 'ready';
  const [actionError, setActionError] = useState('');
  const [markAllOpen, setMarkAllOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function markAll() {
    if (!account) {
      dispatch({ type: 'read' });
      setMarkAllOpen(false);
      return;
    }
    setBusy(true);
    setActionError('');
    try {
      await markAllRead();
      setMarkAllOpen(false);
    } catch {
      setActionError('Notifications could not be marked as read. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function openNotification(notification: SocialNotification) {
    const target = notificationTarget(notification);
    if (!target) {
      setActionError('This notification link is no longer available.');
      return;
    }
    setActionError('');
    try {
      if (!notification.read_at) await markRead(notification.notification_id);
      router.push(target);
    } catch {
      setActionError('Couldn’t update this notification. Try again.');
    }
  }

  const right = account ? (
    <View className="flex-row items-center">
      {unreadCount > 0 && (
        <IconButton
          icon={CheckCheck}
          label="Mark all notifications as read"
          onPress={() => {
            setActionError('');
            setMarkAllOpen(true);
          }}
          busy={busy}
        />
      )}
      <IconButton
        icon={Settings}
        label="Notification preferences"
        onPress={() => router.push('/notification-preferences')}
      />
    </View>
  ) : (
    <DemoBadge />
  );

  if (!account) {
    return (
      <Page title="Notifications" detail right={right}>
        <Copy tone="muted">Sample event reminders for Bengaluru.</Copy>
        {data.events.map((event) => (
          <Pressable
            key={event.id}
            accessibilityRole="button"
            className="flex-row items-center gap-3 rounded-card bg-white p-4 active:opacity-70"
            onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
          >
            <Bell size={22} color={colors.forest} />
            <View className="flex-1 gap-1">
              <Copy variant="label">{event.title}</Copy>
              <Copy variant="small" tone="muted">{event.when}</Copy>
            </View>
            <ChevronRight size={19} color={colors.muted} />
          </Pressable>
        ))}
        {session.read ? (
          <Copy variant="small" tone="muted">All caught up</Copy>
        ) : (
          <Button
            secondary
            label="Mark all as read"
            onPress={() => {
              setActionError('');
              setMarkAllOpen(true);
            }}
          />
        )}
        <ConfirmDialog
          visible={markAllOpen}
          title="Mark all as read?"
          message="All unread notifications will be marked as read. They’ll stay in your inbox."
          confirmLabel="Mark all read"
          destructive={false}
          busy={busy}
          error={actionError}
          onConfirm={() => void markAll()}
          onCancel={() => {
            setActionError('');
            setMarkAllOpen(false);
          }}
        />
      </Page>
    );
  }

  return (
    <Page
      title="Notifications"
      detail
      right={right}
      refreshing={loading}
      onRefresh={refresh}
    >
      {!!error && (
        <Notice
          title="Notifications unavailable"
          message={error}
          action={{ label: 'Retry', onPress: refresh }}
        />
      )}
      {!!actionError && !markAllOpen && (
        <Copy accessibilityRole="alert" tone="danger">{actionError}</Copy>
      )}
      {loading ? (
        <MessageListSkeleton count={4} />
      ) : notifications.length ? (
        <View className="gap-2">
          {notifications.map((notification) => (
            <NotificationItem
              key={notification.notification_id}
              notification={notification}
              onOpen={() => void openNotification(notification)}
              onMarkRead={() => {
                setActionError('');
                void markRead(notification.notification_id).catch(() =>
                  setActionError('Couldn’t mark this notification as read. Try again.'),
                );
              }}
            />
          ))}
        </View>
      ) : error ? null : (
        <Notice
          title="You’re all caught up"
          message="Likes, comments, messages and community updates will appear here."
          icon={Bell}
        />
      )}
      <ConfirmDialog
        visible={markAllOpen}
        title="Mark all as read?"
        message="All unread notifications will be marked as read. They’ll stay in your inbox."
        confirmLabel="Mark all read"
        destructive={false}
        busy={busy}
        error={actionError}
        onConfirm={() => void markAll()}
        onCancel={() => {
          setActionError('');
          setMarkAllOpen(false);
        }}
      />
    </Page>
  );
}
