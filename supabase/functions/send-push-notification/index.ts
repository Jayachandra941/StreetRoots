// Supabase Edge Function draft for secure Expo Push Notification delivery.
// Requires approval and deployment with:
//   - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided automatically by Supabase Functions)
//   - PUSH_WEBHOOK_SECRET (shared secret header configured on the Database Webhook)
//   - EXPO_ACCESS_TOKEN (optional, recommended if Expo Push Security is enabled)
//
// Configure a Database Webhook on public.notifications (INSERT) pointing to this function.
// Never call this function from the client or expose push tokens in client responses.
// Requires migration 20261231000200_advisors_and_notification_prefs.sql to be approved
// and applied so public.streetroots_push_allowed(uuid, text) is available to service_role.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function secretsMatch(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type NotificationPayload = {
  record?: {
    id: string;
    recipient_id: string;
    actor_id: string;
    type: string;
    post_id: string | null;
    conversation_id: string | null;
    community_id: string | null;
    event_id: string | null;
  };
};

function routeFor(record: NonNullable<NotificationPayload['record']>): string {
  switch (record.type) {
    case 'post_like':
    case 'post_comment':
    case 'comment_reply':
      return record.post_id ? `/posts/${record.post_id}` : '/notifications';
    case 'direct_message':
      return record.conversation_id ? `/messages/${record.conversation_id}` : '/messages';
    case 'community_join':
    case 'community_leave':
    case 'community_announcement':
      return record.community_id ? `/groups/${record.community_id}` : '/community';
    case 'event_created':
    case 'event_join':
    case 'event_updated':
    case 'event_cancelled':
      return record.event_id ? `/events/${record.event_id}` : '/explore';
    default:
      return '/notifications';
  }
}

function messageFor(type: string): { title: string; body: string } {
  switch (type) {
    case 'post_like':
      return { title: 'StreetRoots', body: 'Someone liked your activity post.' };
    case 'post_comment':
      return { title: 'StreetRoots', body: 'New comment on your activity post.' };
    case 'comment_reply':
      return { title: 'StreetRoots', body: 'Someone replied to your comment.' };
    case 'direct_message':
      return { title: 'New message', body: 'You have a new private message on StreetRoots.' };
    case 'community_join':
      return { title: 'Community update', body: 'A neighbour joined your community.' };
    case 'community_leave':
      return { title: 'Community update', body: 'A member left your community.' };
    case 'community_announcement':
      return { title: 'Community announcement', body: 'New announcement in your community.' };
    case 'event_created':
      return { title: 'New event', body: 'A new event was posted in your community.' };
    case 'event_join':
      return { title: 'Event update', body: 'Someone joined your event.' };
    case 'event_updated':
      return { title: 'Event updated', body: 'An event you joined has updated details.' };
    case 'event_cancelled':
      return { title: 'Event cancelled', body: 'An event you joined was cancelled.' };
    default:
      return { title: 'StreetRoots', body: 'You have a new notification.' };
  }
}

Deno.serve(async (request: Request) => {
  const expectedSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!expectedSecret || !secretsMatch(request.headers.get('x-streetroots-webhook-secret'), expectedSecret)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  let payload: NotificationPayload;
  try {
    payload = (await request.json()) as NotificationPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400 });
  }
  const record = payload.record;
  if (!record?.recipient_id || !record.type || record.recipient_id === record.actor_id) {
    return new Response(JSON.stringify({ skipped: true }), { status: 200 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'Server misconfigured' }), { status: 500 });
  }
  const supabase = createClient(supabaseUrl, serviceKey);

  // Single source of truth: checks push_enabled, category preference, and active account status.
  const { data: allowed, error: allowedError } = await supabase.rpc('streetroots_push_allowed', {
    p_user_id: record.recipient_id,
    p_type: record.type,
  });
  if (allowedError) {
    return new Response(JSON.stringify({ error: 'Authorization lookup failed' }), { status: 500 });
  }
  if (allowed !== true) {
    return new Response(JSON.stringify({ sent: 0 }), { status: 200 });
  }

  const { data: tokens, error: tokensError } = await supabase
    .from('push_tokens')
    .select('id,expo_push_token')
    .eq('user_id', record.recipient_id);

  if (tokensError) {
    return new Response(JSON.stringify({ error: 'Database lookup failed' }), { status: 500 });
  }
  if (!tokens?.length) {
    return new Response(JSON.stringify({ sent: 0 }), { status: 200 });
  }

  const copy = messageFor(record.type);
  const route = routeFor(record);
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(expoToken ? { Authorization: `Bearer ${expoToken}` } : {}),
  };

  const staleIds: string[] = [];
  let sent = 0;
  for (const batch of chunk(tokens, 100)) {
    const messages = batch.map((row) => ({
      to: row.expo_push_token,
      title: copy.title,
      body: copy.body,
      data: { route, notificationId: record.id },
      sound: 'default',
      channelId: 'streetroots-default',
    }));

    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
    });
    if (!response.ok) {
      return new Response(JSON.stringify({ error: 'Expo push request failed', status: response.status }), {
        status: 502,
      });
    }
    const result = (await response.json().catch(() => null)) as {
      data?: Array<{ status: string; details?: { error?: string } }>;
    } | null;
    if (!result?.data) {
      return new Response(JSON.stringify({ error: 'Invalid Expo push response' }), { status: 502 });
    }
    sent += messages.length;
    // Prune stale DeviceNotRegistered tokens automatically.
    result.data.forEach((ticket, index) => {
      if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
        const id = batch[index]?.id;
        if (id) staleIds.push(id);
      }
    });
  }
  if (staleIds.length) {
    await supabase.from('push_tokens').delete().in('id', staleIds);
  }

  return new Response(JSON.stringify({ sent, pruned: staleIds.length }), { status: 200 });
});
