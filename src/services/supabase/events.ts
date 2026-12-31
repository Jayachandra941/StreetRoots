import { getClient } from './client';
import { normaliseCommunityCity } from './communities';
import type { Category } from '@/types/domain';

export type EventScope = 'upcoming' | 'past' | 'all' | 'joined' | 'mine';

export type LiveEvent = {
  id: string;
  organizer_id: string;
  organizer_name: string;
  organizer_username: string | null;
  organizer_avatar_base64: string | null;
  community_id: string | null;
  community_name: string | null;
  title: string;
  description: string;
  category: Category;
  city: string;
  neighbourhood: string;
  location_label: string;
  starts_at: string;
  ends_at: string;
  capacity: number | null;
  status: 'scheduled' | 'cancelled';
  participant_count: number;
  joined_by_me: boolean;
  created_at: string;
};

export async function listEvents(input: {
  city?: string;
  scope?: EventScope;
  category?: Category;
  query?: string;
  communityId?: string;
  limit?: number;
  offset?: number;
}): Promise<LiveEvent[]> {
  const { data, error } = await getClient().rpc('streetroots_list_events', {
    p_city: input.city ? normaliseCommunityCity(input.city) : null,
    p_scope: input.scope ?? 'upcoming',
    p_category: input.category ?? null,
    p_query: (input.query ?? '').trim(),
    p_community_id: input.communityId ?? null,
    p_limit: input.limit ?? 20,
    p_offset: input.offset ?? 0,
  });
  if (error) throw error;
  return (data ?? []) as LiveEvent[];
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getEventById(eventId: string): Promise<LiveEvent | null> {
  if (!uuidPattern.test(eventId)) return null;
  const { data, error } = await getClient().rpc('streetroots_get_event', {
    p_event_id: eventId,
  });
  if (error) throw error;
  const row = (data ?? [])[0];
  return row ? ({ ...row, participant_count: Number(row.participant_count) } as LiveEvent) : null;
}

export async function createEvent(input: {
  organizerId: string;
  communityId?: string;
  title: string;
  description: string;
  category: Category;
  city: string;
  neighbourhood: string;
  locationLabel: string;
  startsAt: string;
  endsAt: string;
  capacity?: number | null;
}): Promise<string> {
  const { data, error } = await getClient()
    .from('events')
    .insert({
      organizer_id: input.organizerId,
      community_id: input.communityId ?? null,
      title: input.title.trim(),
      description: input.description.trim(),
      category: input.category,
      city: normaliseCommunityCity(input.city),
      neighbourhood: input.neighbourhood.trim(),
      location_label: input.locationLabel.trim(),
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      capacity: input.capacity ?? null,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function updateEvent(
  eventId: string,
  input: {
    title?: string;
    description?: string;
    category?: Category;
    neighbourhood?: string;
    locationLabel?: string;
    startsAt?: string;
    endsAt?: string;
    capacity?: number | null;
    status?: 'scheduled' | 'cancelled';
  },
) {
  const { error } = await getClient()
    .from('events')
    .update({
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.neighbourhood !== undefined ? { neighbourhood: input.neighbourhood.trim() } : {}),
      ...(input.locationLabel !== undefined ? { location_label: input.locationLabel.trim() } : {}),
      ...(input.startsAt !== undefined ? { starts_at: input.startsAt } : {}),
      ...(input.endsAt !== undefined ? { ends_at: input.endsAt } : {}),
      ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    })
    .eq('id', eventId);
  if (error) throw error;
}

export async function deleteEvent(eventId: string) {
  const { error } = await getClient().from('events').delete().eq('id', eventId);
  if (error) throw error;
}

export async function joinEvent(eventId: string): Promise<number> {
  const { data, error } = await getClient().rpc('streetroots_join_event', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return data ?? 0;
}

export async function leaveEvent(eventId: string): Promise<number> {
  const { data, error } = await getClient().rpc('streetroots_leave_event', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return data ?? 0;
}

export function subscribeToEvent(eventId: string, onChange: () => void) {
  const client = getClient();
  const channel = client
    .channel(`event:${eventId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` },
      onChange,
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'event_participants',
        filter: `event_id=eq.${eventId}`,
      },
      onChange,
    )
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}
