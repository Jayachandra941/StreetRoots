import { router } from 'expo-router';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { ArrowLeft, ChevronRight, MessageCircle, Plus, Search, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Frame, goBack, Notice } from '@/components/layout';
import { MessageListSkeleton } from '@/components/Skeleton';
import { Avatar, AppDialog, Copy, IconButton, SearchField } from '@/components/ui';
import { useAuth } from '@/state/AuthProvider';
import { useMessaging } from '@/state/MessagingProvider';
import {
  listConversations,
  searchMessageRecipients,
  startConversation,
  subscribeToInboxMessages,
  type Conversation,
  type MessageRecipient,
} from '@/services/supabase/messaging';
import { colors, fonts, spacing } from '@/theme/tokens.json';
import { formatSocialTime } from '@/utils/socialTime';

function profileAvatar(id: string, name: string, base64: string | null) {
  return {
    id,
    name,
    avatar: base64
      ? { uri: 'data:image/jpeg;base64,' + base64 }
      : require('../../../assets/brand/icon.png'),
  };
}

function ConversationRow({
  conversation,
  onPress,
}: {
  conversation: Conversation;
  onPress: () => void;
}) {
  const preview = conversation.latest_body ?? (conversation.latest_image_path ? 'Photo' : 'Start a conversation');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Conversation with ${conversation.other_full_name}. ${conversation.unread_count ? `${conversation.unread_count} unread messages` : preview}`}
      onPress={onPress}
      className="min-h-target flex-row items-center gap-3 rounded-card bg-white p-3 active:opacity-70"
    >
      <View>
        <Avatar
          person={profileAvatar(
            conversation.other_user_id,
            conversation.other_full_name,
            conversation.other_avatar_base64,
          )}
          size={48}
        />
        {conversation.unread_count > 0 && (
          <View className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-accent" />
        )}
      </View>
      <View className="flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          <Copy variant="label" numberOfLines={1} style={{ flex: 1 }}>
            {conversation.other_full_name}
          </Copy>
          <Copy variant="caption" tone="muted">
            {formatSocialTime(conversation.latest_at ?? conversation.created_at)}
          </Copy>
        </View>
        <View className="flex-row items-center gap-2">
          <Copy
            variant="small"
            tone={conversation.unread_count ? 'ink' : 'muted'}
            numberOfLines={1}
            style={{ flex: 1, fontWeight: conversation.unread_count ? '700' : undefined }}
          >
            {preview}
          </Copy>
          {conversation.unread_count > 0 && (
            <View className="min-w-5 items-center rounded-full bg-mint px-1.5 py-0.5">
              <Copy variant="caption" tone="forest">{conversation.unread_count}</Copy>
            </View>
          )}
        </View>
        {(conversation.blocked_by_me || conversation.blocked_me) && (
          <Copy variant="caption" tone="muted">
            Messaging restricted
          </Copy>
        )}
      </View>
      <ChevronRight size={19} color={colors.muted} />
    </Pressable>
  );
}

export function InboxScreen() {
  const { access } = useAuth();
  const { error: messagingError, retry: retryMessaging } = useMessaging();
  const accountId = access.stage === 'ready' ? access.id : null;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [liveError, setLiveError] = useState('');
  const [subscriptionRevision, setSubscriptionRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [recipientQuery, setRecipientQuery] = useState('');
  const [recipients, setRecipients] = useState<MessageRecipient[]>([]);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [recipientError, setRecipientError] = useState('');
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [starting, setStarting] = useState(false);
  const generation = useRef(0);
  const loadGeneration = useRef(0);

  const load = useCallback(
    async (refreshingNow = false) => {
      if (!accountId) return;
      const request = ++loadGeneration.current;
      if (refreshingNow) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const rows = await listConversations();
        if (request === loadGeneration.current) setConversations(rows);
      } catch {
        if (request === loadGeneration.current) {
          setError('We couldn’t load your conversations. Check your connection and try again.');
        }
      } finally {
        if (request === loadGeneration.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [accountId],
  );

  useScreenFocus(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!accountId) return;
    return subscribeToInboxMessages(
      accountId,
      () => void load(),
      (message) => setLiveError(message),
      () => {
        setLiveError('');
        void load();
      },
    );
  }, [accountId, load, subscriptionRevision]);

  useEffect(() => {
    const value = recipientQuery.trim();
    if (!showNewMessage || value.length < 2) return;
    const request = ++generation.current;
    let active = true;
    const timer = setTimeout(() => {
      void searchMessageRecipients(value).then(
        (result) => {
          if (active && request === generation.current) setRecipients(result);
        },
        () => {
          if (active && request === generation.current) {
            setRecipients([]);
            setRecipientError('People couldn’t be searched. Try again.');
          }
        },
      ).finally(() => {
        if (active && request === generation.current) setRecipientLoading(false);
      });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recipientQuery, showNewMessage]);

  const visible = conversations.filter((conversation) => {
    const value = query.trim().toLowerCase();
    return !value || [
      conversation.other_full_name,
      conversation.other_username,
      conversation.latest_body ?? '',
    ].some((field) => field.toLowerCase().includes(value));
  });

  function openConversation(conversationId: string) {
    router.push({ pathname: '/messages/[id]', params: { id: conversationId } });
  }

  async function openRecipient(recipient: MessageRecipient) {
    setStarting(true);
    setRecipientError('');
    try {
      const conversationId = await startConversation(recipient.user_id);
      closeNewMessage();
      router.push({ pathname: '/messages/[id]', params: { id: conversationId } });
      void load();
    } catch {
      setRecipientError('This conversation could not be opened. Try again.');
    } finally {
      setStarting(false);
    }
  }

  function closeNewMessage() {
    setShowNewMessage(false);
    setRecipientQuery('');
    setRecipients([]);
    setRecipientLoading(false);
    setRecipientError('');
  }

  const titleBar = (
    <View className="min-h-16 flex-row items-center gap-1 px-gutter py-2">
      <IconButton icon={ArrowLeft} label="Go back" onPress={goBack} />
      <Copy accessibilityRole="header" variant="heading" style={{ flex: 1 }}>Messages</Copy>
      <IconButton
        icon={Plus}
        label="Start a new message"
        onPress={() => {
          setShowNewMessage(true);
          setRecipientQuery('');
          setRecipients([]);
          setRecipientLoading(false);
          setRecipientError('');
        }}
      />
    </View>
  );

  if (!accountId) {
    return (
      <Frame detail>
        {titleBar}
        <View className="px-gutter pt-4">
          <Notice title="Messages need an account" message="Sign in to send and receive private messages." />
        </View>
      </Frame>
    );
  }

  return (
    <Frame>
      {titleBar}
      <View className="gap-3 px-gutter pb-2">
        <SearchField value={query} onChange={setQuery} placeholder="Search conversations" />
        {!!(messagingError || liveError) && (
          <Notice
            title="Live updates unavailable"
            message={messagingError || liveError}
            action={{
              label: 'Reconnect',
              onPress: () => {
                setLiveError('');
                setSubscriptionRevision((value) => value + 1);
                retryMessaging();
              },
            }}
          />
        )}
        {!!error && (
          <Notice
            title="Conversations unavailable"
            message={error}
            action={{ label: 'Retry', onPress: () => void load() }}
          />
        )}
      </View>
      {loading && !conversations.length ? (
        <View className="px-gutter pt-2">
          <MessageListSkeleton />
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.conversation_id}
          contentContainerStyle={{
            gap: 8,
            paddingHorizontal: spacing.gutter,
            paddingBottom: spacing.section,
            flexGrow: 1,
          }}
          refreshing={refreshing}
          onRefresh={() => void load(true)}
          renderItem={({ item }) => (
            <ConversationRow
              conversation={item}
              onPress={() => void openConversation(item.conversation_id)}
            />
          )}
          ListEmptyComponent={
            <View className="flex-1 justify-center">
              {error ? null : query.trim() ? (
                <Notice title="No conversations found" message="Try another name or message." />
              ) : (
                <Notice
                  title="No conversations yet"
                  message="Find a neighbour to start a private conversation."
                  icon={MessageCircle}
                  action={{
                    label: 'Start a message',
                    onPress: () => setShowNewMessage(true),
                  }}
                />
              )}
            </View>
          }
        />
      )}
      <AppDialog visible={showNewMessage} onClose={closeNewMessage}>
        <View className="flex-row items-center justify-between">
          <Copy variant="heading">New message</Copy>
          <IconButton
            icon={X}
            label="Close"
            onPress={closeNewMessage}
          />
        </View>
        <Copy tone="muted">Search a name or username to start a private conversation.</Copy>
        <View className="min-h-target flex-row items-center gap-2 rounded-control border border-line bg-white px-3">
          <Search size={20} color={colors.muted} />
          <TextInput
            autoFocus
            accessibilityLabel="Search people"
            value={recipientQuery}
            onChangeText={(value) => {
              setRecipientQuery(value);
              setRecipients([]);
              setRecipientError('');
              setRecipientLoading(value.trim().length >= 2);
            }}
            placeholder="Search people"
            placeholderTextColor={colors.muted}
            className="min-h-target flex-1 text-ink"
            style={{ fontFamily: fonts.regular, fontSize: 15 }}
          />
        </View>
        {!!recipientError && <Copy accessibilityRole="alert" tone="danger">{recipientError}</Copy>}
        {recipientLoading ? (
          <MessageListSkeleton count={2} />
        ) : recipientQuery.trim().length < 2 ? (
          <Copy variant="small" tone="muted">Enter at least two characters.</Copy>
        ) : recipients.length ? (
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 300 }}>
            {recipients.map((recipient) => (
              <Pressable
                key={recipient.user_id}
                accessibilityRole="button"
                accessibilityLabel={`Message ${recipient.full_name}`}
                disabled={starting}
                onPress={() => void openRecipient(recipient)}
                className="min-h-target flex-row items-center gap-3 border-b border-line py-2 active:opacity-70"
              >
                <Avatar
                  person={profileAvatar(
                    recipient.user_id,
                    recipient.full_name,
                    recipient.avatar_base64,
                  )}
                  size={40}
                />
                <View className="flex-1">
                  <Copy variant="label">{recipient.full_name}</Copy>
                  <Copy variant="small" tone="muted">@{recipient.username}</Copy>
                </View>
                {starting ? <Copy variant="small" tone="muted">Opening…</Copy> : <ChevronRight size={18} color={colors.muted} />}
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <Copy variant="small" tone="muted">No matching people found.</Copy>
        )}
      </AppDialog>
    </Frame>
  );
}
