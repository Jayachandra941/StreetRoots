import { router } from 'expo-router';
import { CalendarDays, ChevronRight, MapPin, Users } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { CategoryBadge } from '@/components/Category';
import { Copy } from '@/components/ui';
import type { LiveEvent } from '@/services/supabase/events';
import { colors } from '@/theme/tokens.json';

export function formatEventWindow(startsAt: string, endsAt: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
  const datePart = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(start);
  const startTime = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(start);
  const endTime = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(end);
  return `${datePart} · ${startTime} – ${endTime}`;
}

export function eventStatusLabel(event: Pick<LiveEvent, 'status' | 'ends_at'>) {
  if (event.status === 'cancelled') return 'Cancelled';
  return new Date(event.ends_at).getTime() < Date.now() ? 'Past' : 'Upcoming';
}

export function LiveEventCard({ event }: { event: LiveEvent }) {
  const status = eventStatusLabel(event);
  return (
    <Pressable
      accessibilityRole="button"
      className="gap-2 rounded-card border border-line bg-white p-4 active:opacity-70"
      onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <CategoryBadge category={event.category} />
        <View
          className="rounded-full px-2.5 py-1"
          style={{
            backgroundColor:
              status === 'Cancelled'
                ? '#FDECEC'
                : status === 'Past'
                  ? colors.canvas
                  : colors.mint,
          }}
        >
          <Copy
            variant="caption"
            tone={status === 'Cancelled' ? 'danger' : status === 'Past' ? 'muted' : 'forest'}
          >
            {status}
          </Copy>
        </View>
      </View>
      <View className="flex-row items-center gap-2">
        <Copy variant="label" style={{ flex: 1 }}>
          {event.title}
        </Copy>
        <ChevronRight size={19} color={colors.forest} />
      </View>
      <View className="flex-row items-center gap-1.5">
        <CalendarDays size={15} color={colors.forest} />
        <Copy variant="small" tone="forest" style={{ flexShrink: 1 }}>
          {formatEventWindow(event.starts_at, event.ends_at)}
        </Copy>
      </View>
      <View className="flex-row items-center gap-1.5">
        <MapPin size={15} color={colors.muted} />
        <Copy variant="small" tone="muted" style={{ flexShrink: 1 }}>
          {event.location_label} · {event.neighbourhood}
        </Copy>
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row items-center gap-1.5">
          <Users size={15} color={colors.forest} />
          <Copy variant="small" tone="forest">
            {event.participant_count}
            {event.capacity ? ` / ${event.capacity}` : ''} joined
          </Copy>
        </View>
        {event.joined_by_me && (
          <Copy variant="caption" tone="forest">
            You’re going
          </Copy>
        )}
      </View>
      {!!event.community_name && (
        <Copy variant="caption" tone="muted">
          Hosted by {event.community_name}
        </Copy>
      )}
    </Pressable>
  );
}
