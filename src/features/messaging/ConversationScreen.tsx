import { useLocalSearchParams } from 'expo-router';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { ArrowLeft, Ellipsis, ImagePlus, Send, ShieldCheck, Trash2, UserRoundX, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  TextInput,
  View,
} from 'react-native';
import { Frame, goBack, Notice } from '@/components/layout';
import { MessageListSkeleton } from '@/components/Skeleton';
import { ReportButton } from '@/features/moderation/ReasonDialog';
import {
  AppDialog,
  Avatar,
  Button,
  ConfirmDialog,
  Copy,
  IconButton,
} from '@/components/ui';
import { useAuth } from '@/state/AuthProvider';
import { useMessaging } from '@/state/MessagingProvider';
import {
  blockMessageUser,
  deleteMessage,
  listConversations,
  listMessages,
  markConversationRead,
  reportMessageUser,
  sendMessage,
  subscribeToConversation,
  unblockMessageUser,
  type Conversation,
  type Message,
} from '@/services/supabase/messaging';
import { colors, fonts, spacing } from '@/theme/tokens.json';
import { formatSocialTime } from '@/utils/socialTime';
import { releasePhoto, usePhotoPicker } from '@/features/create/usePhotoPicker';

function messageAvatar(conversation: Conversation) {
  return {
    id: conversation.other_user_id,
    name: conversation.other_full_name,
    avatar: conversation.other_avatar_base64
      ? { uri: 'data:image/jpeg;base64,' + conversation.other_avatar_base64 }
      : require('../../../assets/brand/icon.png'),
  };
}

function mergeMessages(current: Message[], incoming: Message[]) {
  const merged = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) merged.set(message.id, message);
  return [...merged.values()].sort((a, b) => {
    const time = b.created_at.localeCompare(a.created_at);
    return time || b.id.localeCompare(a.id);
  });
}

export function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversationId = typeof id === 'string' ? id : '';
  const { access } = useAuth();
  const currentUserId = access.stage === 'ready' ? access.id : null;
  const { refresh: refreshUnread } = useMessaging();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState('');
  const [liveError, setLiveError] = useState('');
  const [subscriptionRevision, setSubscriptionRevision] = useState(0);
  const [text, setText] = useState('');
  const [imageUri, setImageUri] = useState<string>();
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [showOptions, setShowOptions] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportSuccess, setReportSuccess] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockError, setBlockError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string>();
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const loadGeneration = useRef(0);
  const latestGeneration = useRef(0);
  const imageRef = useRef<string | undefined>(undefined);
  const { busy: pickerBusy, error: pickerError, pickPhoto, clearError } = usePhotoPicker();

  useEffect(() => {
    imageRef.current = imageUri;
  }, [imageUri]);

  useEffect(() => () => releasePhoto(imageRef.current), []);

  const load = useCallback(async () => {
    if (!currentUserId || !conversationId) {
      setLoading(false);
      setError('This conversation is unavailable.');
      return;
    }
    const request = ++loadGeneration.current;
    setLoading(true);
    setError('');
    try {
      const [items, rows] = await Promise.all([
        listMessages(conversationId),
        listConversations(),
      ]);
      if (request !== loadGeneration.current) return;
      const selected = rows.find((item) => item.conversation_id === conversationId);
      if (!selected) {
        setConversation(null);
        setMessages([]);
        setError('This conversation is unavailable or you no longer have access to it.');
        return;
      }
      setConversation(selected);
      setMessages(items);
      setHasMore(items.length === 30);
      try {
        await markConversationRead(conversationId);
        await refreshUnread();
      } catch {
        setLiveError('Messages loaded, but the read status could not be updated.');
      }
    } catch {
      if (request === loadGeneration.current) {
        setError('We couldn’t load this conversation. Check your connection and try again.');
      }
    } finally {
      if (request === loadGeneration.current) setLoading(false);
    }
  }, [conversationId, currentUserId, refreshUnread]);

  useScreenFocus(
    useCallback(() => {
      void load();
      return () => {
        loadGeneration.current++;
      };
    }, [load]),
  );

  const refreshLatest = useCallback(async () => {
    if (!conversationId || !currentUserId) return;
    const request = ++latestGeneration.current;
    try {
      const [recent, rows] = await Promise.all([
        listMessages(conversationId),
        listConversations(),
      ]);
      if (request !== latestGeneration.current) return;
      setMessages((current) => mergeMessages(current, recent));
      const selected = rows.find((item) => item.conversation_id === conversationId);
      if (selected) setConversation(selected);
      try {
        await markConversationRead(conversationId);
        await refreshUnread();
      } catch {
        setLiveError('Messages loaded, but the read status could not be updated.');
      }
    } catch {
      setLiveError('Couldn’t refresh live messages. Try again.');
    }
  }, [conversationId, currentUserId, refreshUnread]);

  const refreshReadReceipt = useCallback(async () => {
    try {
      const rows = await listConversations();
      const selected = rows.find((item) => item.conversation_id === conversationId);
      if (selected) setConversation(selected);
    } catch {
      setLiveError('Read receipts could not be refreshed.');
    }
  }, [conversationId]);

  useEffect(() => {
    if (!currentUserId || !conversation || conversation.conversation_id !== conversationId) return;
    return subscribeToConversation(
      conversationId,
      (event, messageId) => {
        if (event === 'DELETE') {
          setMessages((current) => current.filter((message) => message.id !== messageId));
        } else {
          void refreshLatest();
        }
      },
      (message) => setLiveError(message),
      () => void refreshReadReceipt(),
      () => {
        setLiveError('');
        void refreshLatest();
      },
    );
  }, [conversation, conversationId, currentUserId, refreshLatest, refreshReadReceipt, subscriptionRevision]);

  const oldest = messages.at(-1);
  const canSend = !!conversation && !conversation.blocked_by_me && !conversation.blocked_me;

  async function loadOlder() {
    if (!conversation || !hasMore || loadingMore || !oldest) return;
    setLoadingMore(true);
    setLiveError('');
    try {
      const older = await listMessages(conversation.conversation_id, {
        created_at: oldest.created_at,
        id: oldest.id,
      });
      setMessages((current) => mergeMessages(current, older));
      setHasMore(older.length === 30);
    } catch {
      setLiveError('Older messages could not be loaded. Scroll up and retry.');
    } finally {
      setLoadingMore(false);
    }
  }

  async function attachPhoto() {
    clearError();
    const picked = await pickPhoto();
    if (!picked) return;
    releasePhoto(imageUri);
    setImageUri(picked);
    setSendError('');
  }

  function clearImage() {
    releasePhoto(imageUri);
    setImageUri(undefined);
  }

  async function publishMessage() {
    if (!conversation || !canSend || (!text.trim() && !imageUri)) return;
    setSending(true);
    setSendError('');
    try {
      const sent = await sendMessage({
        conversationId: conversation.conversation_id,
        body: text,
        imageUri,
      });
      setMessages((current) => mergeMessages(current, [sent]));
      setText('');
      clearImage();
      void refreshLatest();
    } catch {
      setSendError('Your message could not be sent. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  }

  async function confirmBlock() {
    if (!conversation) return;
    setBlockBusy(true);
    setBlockError('');
    try {
      await blockMessageUser(conversation.other_user_id);
      setConversation({ ...conversation, blocked_by_me: true });
      setBlockOpen(false);
      setShowOptions(false);
    } catch {
      setBlockError('This person could not be blocked. Try again.');
    } finally {
      setBlockBusy(false);
    }
  }

  async function removeBlock() {
    if (!conversation) return;
    setBlockBusy(true);
    setBlockError('');
    try {
      await unblockMessageUser(conversation.other_user_id);
      setConversation({ ...conversation, blocked_by_me: false });
      setShowOptions(false);
    } catch {
      setBlockError('This person could not be unblocked. Try again.');
    } finally {
      setBlockBusy(false);
    }
  }

  async function submitReport() {
    if (!conversation || reportReason.trim().length < 3) return;
    setReportBusy(true);
    setReportError('');
    try {
      await reportMessageUser({
        conversationId: conversation.conversation_id,
        reportedUserId: conversation.other_user_id,
        reason: reportReason,
      });
      setReportOpen(false);
      setShowOptions(false);
      setReportReason('');
      setReportSuccess(true);
    } catch {
      setReportError('This report could not be submitted. It may already have been reported.');
    } finally {
      setReportBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteMessage(deleteTarget);
      setMessages((current) => current.filter((message) => message.id !== deleteTarget));
      setDeleteTarget(undefined);
    } catch (reason) {
      if (reason instanceof AggregateError && reason.message.includes('message was deleted')) {
        setMessages((current) => current.filter((message) => message.id !== deleteTarget));
        setDeleteTarget(undefined);
        setLiveError('The message was deleted, but its private photo could not be cleaned up.');
      } else {
        setDeleteError('The message could not be deleted. Try again.');
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  const header = (
    <View className="min-h-16 flex-row items-center gap-1 px-gutter py-2">
      <IconButton icon={ArrowLeft} label="Go back" onPress={goBack} />
      {conversation ? (
        <View className="flex-1 flex-row items-center gap-2">
          <Avatar person={messageAvatar(conversation)} size={38} />
          <View className="flex-1">
            <Copy accessibilityRole="header" variant="label" numberOfLines={1}>
              {conversation.other_full_name}
            </Copy>
            <Copy variant="caption" tone="muted">@{conversation.other_username}</Copy>
          </View>
        </View>
      ) : (
        <Copy accessibilityRole="header" variant="heading" style={{ flex: 1 }}>Conversation</Copy>
      )}
      <IconButton
        icon={Ellipsis}
        label="Conversation options"
        onPress={() => setShowOptions(true)}
        disabled={!conversation}
      />
    </View>
  );

  if (!currentUserId) {
    return (
      <Frame detail>
        {header}
        <View className="px-gutter pt-4">
          <Notice title="Messages need an account" message="Sign in to open private conversations." />
        </View>
      </Frame>
    );
  }

  return (
    <Frame detail>
      {header}
      {!!liveError && (
        <View className="px-gutter pb-2">
          <Notice
            title="Live updates unavailable"
            message={liveError}
            action={{
              label: 'Reconnect',
              onPress: () => {
                setLiveError('');
                setSubscriptionRevision((value) => value + 1);
                void refreshLatest();
              },
            }}
          />
        </View>
      )}
      {error ? (
        <View className="flex-1 justify-center px-gutter">
          <Notice
            title="Conversation unavailable"
            message={error}
            action={{ label: 'Retry', onPress: () => void load() }}
          />
        </View>
      ) : loading ? (
        <View className="flex-1 justify-end px-gutter pb-4">
          <MessageListSkeleton count={4} />
        </View>
      ) : (
        <>
          {reportSuccess && (
            <View className="px-gutter pb-2">
              <Copy accessibilityRole="status" tone="forest">
                Report submitted. Thanks for helping keep StreetRoots safe.
              </Copy>
            </View>
          )}
          {!!blockError && (
            <View className="px-gutter pb-2">
              <Copy accessibilityRole="alert" tone="danger">{blockError}</Copy>
            </View>
          )}
          <FlatList
            inverted
            data={messages}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            onEndReached={() => void loadOlder()}
            onEndReachedThreshold={0.25}
            contentContainerStyle={{
              gap: 12,
              paddingHorizontal: spacing.gutter,
              paddingVertical: spacing.gutter,
            }}
            ListFooterComponent={loadingMore ? <MessageListSkeleton count={1} /> : undefined}
            renderItem={({ item }) => {
              const mine = item.sender_id === currentUserId;
              const seen =
                mine &&
                !!conversation?.other_read_at &&
                new Date(conversation.other_read_at).getTime() >=
                  new Date(item.created_at).getTime();
              return (
                <View
                  className="flex-row items-end gap-1"
                  style={{ justifyContent: mine ? 'flex-end' : 'flex-start' }}
                >
                  {!mine && conversation && (
                    <Avatar person={messageAvatar(conversation)} size={28} />
                  )}
                  <View
                    className="gap-1 rounded-card px-3.5 py-2.5"
                    style={{
                      maxWidth: '84%',
                      backgroundColor: mine ? colors.forest : colors.white,
                      borderBottomLeftRadius: mine ? 20 : 4,
                      borderBottomRightRadius: mine ? 4 : 20,
                    }}
                  >
                    {!!item.image_url && (
                      <Image
                        source={{ uri: item.image_url }}
                        accessibilityLabel="Message photo"
                        resizeMode="cover"
                        className="rounded-media"
                        style={{ width: 240, height: 190, maxWidth: '100%' }}
                      />
                    )}
                    {!!item.body && (
                      <Copy tone={mine ? 'white' : 'ink'}>{item.body}</Copy>
                    )}
                    <View className="flex-row items-center justify-end gap-2">
                      {!mine && <ReportButton compact kind="message" id={item.id} />}
                      <Copy variant="caption" tone={mine ? 'mint' : 'muted'}>
                        {formatSocialTime(item.created_at)}
                      </Copy>
                      {mine && (
                        <Copy variant="caption" tone={mine ? 'mint' : 'muted'}>
                          {seen ? 'Seen' : 'Sent'}
                        </Copy>
                      )}
                    </View>
                  </View>
                  {mine && (
                    <IconButton
                      icon={Trash2}
                      label="Delete your message"
                      onPress={() => {
                        setDeleteError('');
                        setDeleteTarget(item.id);
                      }}
                    />
                  )}
                </View>
              );
            }}
            ListEmptyComponent={
              <View className="flex-1 justify-center">
                <Notice
                  title="Say hello"
                  message="Messages are private to the two people in this conversation."
                />
              </View>
            }
          />
          {conversation?.blocked_me ? (
            <View className="gap-2 border-t border-line bg-white px-gutter py-3">
              <Copy variant="small" tone="muted">
                You can’t send messages because this person has blocked you.
              </Copy>
            </View>
          ) : conversation?.blocked_by_me ? (
            <View className="gap-2 border-t border-line bg-white px-gutter py-3">
              <Copy variant="small" tone="muted">You blocked this person.</Copy>
              <Button
                secondary
                label="Unblock to send messages"
                icon={ShieldCheck}
                busy={blockBusy}
                onPress={() => void removeBlock()}
              />
            </View>
          ) : (
            <View className="gap-2 border-t border-line bg-white px-gutter py-3">
              {!!imageUri && (
                <View className="relative self-start">
                  <Image
                    source={{ uri: imageUri }}
                    accessibilityLabel="Photo attachment preview"
                    className="rounded-media"
                    style={{ width: 80, height: 70 }}
                  />
                  <View className="absolute -right-2 -top-2 rounded-full bg-white">
                    <IconButton icon={X} label="Remove photo" onPress={clearImage} />
                  </View>
                </View>
              )}
              {!!pickerError && <Copy accessibilityRole="alert" tone="danger">{pickerError}</Copy>}
              {!!sendError && <Copy accessibilityRole="alert" tone="danger">{sendError}</Copy>}
              <View className="flex-row items-end gap-1">
                <IconButton
                  icon={ImagePlus}
                  label="Attach photo"
                  onPress={() => void attachPhoto()}
                  busy={pickerBusy}
                />
                <TextInput
                  accessibilityLabel="Message"
                  multiline
                  maxLength={2000}
                  value={text}
                  onChangeText={setText}
                  placeholder="Write a message…"
                  placeholderTextColor={colors.muted}
                  textAlignVertical="center"
                  className="max-h-28 min-h-12 flex-1 rounded-control border border-line bg-canvas px-3 py-2.5 text-ink"
                  style={{ fontFamily: fonts.regular, fontSize: 15 }}
                />
                <IconButton
                  icon={Send}
                  label="Send message"
                  selected={!!text.trim() || !!imageUri}
                  busy={sending}
                  disabled={!text.trim() && !imageUri}
                  onPress={() => void publishMessage()}
                />
              </View>
            </View>
          )}
        </>
      )}
      <AppDialog visible={showOptions} onClose={() => setShowOptions(false)}>
        <View className="flex-row items-center justify-between">
          <Copy variant="heading">Conversation options</Copy>
          <IconButton icon={X} label="Close" onPress={() => setShowOptions(false)} />
        </View>
        {!!blockError && <Copy accessibilityRole="alert" tone="danger">{blockError}</Copy>}
        <Button
          secondary
          label="Report this person"
          icon={UserRoundX}
          onPress={() => {
            setShowOptions(false);
            setReportOpen(true);
          }}
        />
        {conversation?.blocked_by_me ? (
          <Button
            secondary
            label="Unblock this person"
            icon={ShieldCheck}
            busy={blockBusy}
            onPress={() => void removeBlock()}
          />
        ) : !conversation?.blocked_me ? (
          <Button
            destructive
            label="Block this person"
            icon={UserRoundX}
            onPress={() => {
              setShowOptions(false);
              setBlockError('');
              setBlockOpen(true);
            }}
          />
        ) : null}
      </AppDialog>
      <AppDialog
        visible={reportOpen}
        onClose={() => {
          setReportOpen(false);
          setReportReason('');
          setReportError('');
        }}
      >
        <Copy variant="heading">Report this person</Copy>
        <Copy variant="small" tone="muted">This sends only your reason. Use the flag on a message to share that message with staff.</Copy>
        <Copy tone="muted">Tell us why this conversation should be reviewed.</Copy>
        <TextInput
          accessibilityLabel="Reason for reporting this person"
          value={reportReason}
          onChangeText={setReportReason}
          maxLength={300}
          multiline
          placeholder="Describe the concern"
          placeholderTextColor={colors.muted}
          className="min-h-24 rounded-control border border-line p-3 text-ink"
          style={{ fontFamily: fonts.regular, fontSize: 16 }}
        />
        {!!reportError && <Copy accessibilityRole="alert" tone="danger">{reportError}</Copy>}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              secondary
              label="Cancel"
              disabled={reportBusy}
              onPress={() => {
                setReportOpen(false);
                setReportReason('');
                setReportError('');
              }}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Submit report"
              busy={reportBusy}
              disabled={reportReason.trim().length < 3}
              onPress={() => void submitReport()}
            />
          </View>
        </View>
      </AppDialog>
      <ConfirmDialog
        visible={blockOpen}
        title="Block this person?"
        message="They won’t be able to send you new messages. You can unblock them later."
        confirmLabel="Block"
        busy={blockBusy}
        error={blockError}
        onConfirm={() => void confirmBlock()}
        onCancel={() => setBlockOpen(false)}
      />
      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete message?"
        message="This removes your message and any attached photo from the conversation."
        confirmLabel="Delete"
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(undefined)}
      />
    </Frame>
  );
}
