import { getClient } from './client';
import { preparePostImage } from './social';

const imageBucket = 'streetroots-messages';
const pageSize = 30;

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string | null;
  image_path: string | null;
  created_at: string;
  image_url?: string;
};

export type Conversation = {
  conversation_id: string;
  other_user_id: string;
  other_full_name: string;
  other_username: string;
  other_avatar_base64: string | null;
  latest_message_id: string | null;
  latest_body: string | null;
  latest_image_path: string | null;
  latest_sender_id: string | null;
  latest_at: string | null;
  unread_count: number;
  other_read_at: string | null;
  blocked_by_me: boolean;
  blocked_me: boolean;
  created_at: string;
};

export type MessageRecipient = {
  user_id: string;
  full_name: string;
  username: string;
  avatar_base64: string | null;
};

export async function listConversations(): Promise<Conversation[]> {
  const { data, error } = await getClient().rpc('streetroots_list_my_conversations');
  if (error) throw error;
  return data ?? [];
}

export async function searchMessageRecipients(query: string): Promise<MessageRecipient[]> {
  const { data, error } = await getClient().rpc('streetroots_search_message_recipients', {
    p_query: query.trim(),
  });
  if (error) throw error;
  return data ?? [];
}

export async function startConversation(otherUserId: string): Promise<string> {
  const { data, error } = await getClient().rpc('streetroots_create_direct_conversation', {
    p_other_user_id: otherUserId,
  });
  if (error) throw error;
  if (!data) throw new Error('Conversation could not be opened.');
  return data;
}

export async function listMessages(
  conversationId: string,
  cursor?: Pick<Message, 'created_at' | 'id'>,
  limit = pageSize,
): Promise<Message[]> {
  const client = getClient();
  const boundedLimit = Math.min(Math.max(limit, 1), 50);
  let query = client
    .from('messages')
    .select('id,conversation_id,sender_id,body,image_path,created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(boundedLimit);
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`,
    );
  }
  const { data, error } = await query;
  if (error) throw error;
  const messages = (data ?? []) as Message[];
  const paths = [...new Set(messages.flatMap((message) => (message.image_path ? [message.image_path] : [])))];
  if (!paths.length) return messages;
  const { data: signed, error: signedError } = await client.storage
    .from(imageBucket)
    .createSignedUrls(paths, 300);
  if (signedError) throw signedError;
  const urls = new Map<string, string>();
  for (const item of signed ?? []) {
    if (item.error || !item.path || !item.signedUrl) {
      throw new Error('A message attachment could not be opened.');
    }
    urls.set(item.path, item.signedUrl);
  }
  return messages.map((message) => ({
    ...message,
    image_url: message.image_path ? urls.get(message.image_path) : undefined,
  }));
}

export async function sendMessage(input: {
  conversationId: string;
  body: string;
  imageUri?: string;
}): Promise<Message> {
  const client = getClient();
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sign in before sending a message.');
  const body = input.body.trim();
  if (!body && !input.imageUri) throw new Error('Write a message or attach a photo.');
  if (body.length > 2000) throw new Error('Messages must be 2,000 characters or fewer.');

  const id = crypto.randomUUID();
  const imagePath = input.imageUri ? `${input.conversationId}/${auth.user.id}/${id}.jpg` : null;
  let uploadAttempted = false;
  try {
    if (input.imageUri && imagePath) {
      const bytes = await preparePostImage(input.imageUri);
      uploadAttempted = true;
      const result = await client.storage.from(imageBucket).upload(imagePath, bytes, {
        contentType: 'image/jpeg',
        upsert: false,
      });
      if (result.error) throw result.error;
    }
    const { error } = await client.from('messages').insert({
      id,
      conversation_id: input.conversationId,
      body: body || null,
      image_path: imagePath,
    });
    if (error) throw error;
  } catch (error) {
    if (uploadAttempted && imagePath) {
      const { error: cleanupError } = await client.storage.from(imageBucket).remove([imagePath]);
      if (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Message send failed and its uploaded photo could not be cleaned up.',
        );
      }
    }
    throw error;
  }
  return {
    id,
    conversation_id: input.conversationId,
    sender_id: auth.user.id,
    body: body || null,
    image_path: imagePath,
    created_at: new Date().toISOString(),
  };
}

export async function deleteMessage(messageId: string): Promise<void> {
  const client = getClient();
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sign in before deleting a message.');
  const { data: message, error: readError } = await client
    .from('messages')
    .select('sender_id,image_path')
    .eq('id', messageId)
    .maybeSingle();
  if (readError) throw readError;
  if (!message || message.sender_id !== auth.user.id) {
    throw new Error('Only your own messages can be deleted.');
  }
  const { error } = await client.from('messages').delete().eq('id', messageId);
  if (error) throw error;
  if (message.image_path) {
    const { error: cleanupError } = await client.storage.from(imageBucket).remove([message.image_path]);
    if (cleanupError) {
      throw new AggregateError(
        [cleanupError],
        'The message was deleted, but its private photo could not be cleaned up.',
      );
    }
  }
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const { error } = await getClient().rpc('streetroots_mark_conversation_read', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export async function getUnreadMessageCount(): Promise<number> {
  const { data, error } = await getClient().rpc('streetroots_unread_message_count');
  if (error) throw error;
  return data ?? 0;
}

export async function blockMessageUser(userId: string): Promise<void> {
  const client = getClient();
  const { data, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!data.user) throw new Error('Sign in before blocking a user.');
  const { error } = await client.from('user_blocks').insert({
    blocker_id: data.user.id,
    blocked_id: userId,
  });
  if (error) throw error;
}

export async function unblockMessageUser(userId: string): Promise<void> {
  const client = getClient();
  const { data, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!data.user) throw new Error('Sign in before unblocking a user.');
  const { error } = await client
    .from('user_blocks')
    .delete()
    .match({ blocker_id: data.user.id, blocked_id: userId });
  if (error) throw error;
}

export async function reportMessageUser(input: {
  conversationId: string;
  reportedUserId: string;
  reason: string;
}): Promise<void> {
  const client = getClient();
  const { data, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!data.user) throw new Error('Sign in before reporting a user.');
  const { error } = await client.from('direct_message_reports').insert({
    conversation_id: input.conversationId,
    reporter_id: data.user.id,
    reported_user_id: input.reportedUserId,
    reason: input.reason.trim(),
  });
  if (error) throw error;
}

export async function createCommunityAnnouncement(
  communityId: string,
  body: string,
): Promise<void> {
  const { error } = await getClient()
    .from('community_announcements')
    .insert({ community_id: communityId, body: body.trim() });
  if (error) throw error;
}

export async function listCommunityAnnouncements(communityId: string) {
  const { data, error } = await getClient()
    .from('community_announcements')
    .select('id,community_id,author_id,body,created_at')
    .eq('community_id', communityId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data ?? [];
}

export function subscribeToConversation(
  conversationId: string,
  onMessageChange: (event: 'INSERT' | 'UPDATE' | 'DELETE', messageId: string) => void,
  onError: (message: string) => void,
  onReadChange: () => void,
  onSubscribed?: () => void,
) {
  const client = getClient();
  let needsResync = false;
  const channel = client
    .channel(`conversation:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.eventType === 'DELETE' ? payload.old : payload.new;
        const id = 'id' in row ? row.id : undefined;
        if (
          (payload.eventType === 'INSERT' ||
            payload.eventType === 'UPDATE' ||
            payload.eventType === 'DELETE') &&
          typeof id === 'string'
        ) {
          onMessageChange(payload.eventType, id);
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'conversation_reads',
        filter: `conversation_id=eq.${conversationId}`,
      },
      onReadChange,
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        if (needsResync) {
          needsResync = false;
          onSubscribed?.();
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        needsResync = true;
        onError('Live message updates disconnected. Retry to reconnect.');
      }
    });
  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeToIncomingMessages(
  userId: string,
  onChange: () => void,
  onError: (message: string) => void,
  onSubscribed?: () => void,
) {
  const client = getClient();
  let needsResync = false;
  const channel = client
    .channel(`incoming-messages:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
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
        onError('Message notifications disconnected. Retry to reconnect.');
      }
    });
  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeToInboxMessages(
  userId: string,
  onChange: () => void,
  onError: (message: string) => void,
  onSubscribed?: () => void,
) {
  const client = getClient();
  let needsResync = false;
  const channel = client
    .channel(`inbox-messages:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
      },
      onChange,
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'conversation_reads',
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
        onError('Live conversation updates disconnected. Retry to reconnect.');
      }
    });
  return () => {
    void client.removeChannel(channel);
  };
}
