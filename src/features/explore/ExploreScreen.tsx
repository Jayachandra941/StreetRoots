import { router } from 'expo-router';
import { CalendarDays, ChevronRight, MapPin } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { AreaPicker, DiscoveryRow } from '@/components/Discovery';
import { Notice, Page } from '@/components/layout';
import { Chip, Copy, SearchField } from '@/components/ui';
import { GroupRow } from '@/features/community/GroupRow';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';
import type { VolunteerEvent } from '@/types/domain';
import { localFirst, matches } from '@/utils/discovery';

const filters = ['All', 'Events', 'Activities', 'Groups'] as const;

function EventCard({ event }: { event: VolunteerEvent }) {
  const { data, session } = useSession();
  const area = data.areas.find((item) => item.id === event.areaId);
  return (
    <Pressable
      accessibilityRole="button"
      className="overflow-hidden rounded-card border border-line bg-white active:opacity-70"
      onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
    >
      <Image
        source={event.photo}
        style={{ width: '100%', height: 'auto', aspectRatio: 2.6 }}
        accessible={false}
      />
      <View className="gap-1.5 p-4">
        <View className="flex-row items-center gap-2">
          <Copy variant="label" style={{ flex: 1 }}>
            {event.title}
          </Copy>
          <ChevronRight size={19} color={colors.forest} />
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          <CalendarDays size={16} color={colors.forest} />
          <Copy variant="small" tone="forest">
            {event.when}
          </Copy>
          <MapPin size={16} color={colors.forest} />
          <Copy variant="small" tone="forest">
            {area?.name}
          </Copy>
        </View>
        {session.interested.includes(event.id) && (
          <Copy variant="caption" tone="forest">
            Interested · This session
          </Copy>
        )}
      </View>
    </Pressable>
  );
}

export function ExploreScreen() {
  const { area, data } = useSession();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const place = (id: string) => data.areas.find((item) => item.id === id)?.name ?? '';
  const events =
    filter === 'All' || filter === 'Events'
      ? localFirst(data.events, area.id).filter((event) =>
          matches(query, event.title, event.place, event.category, place(event.areaId)),
        )
      : [];
  const activities =
    filter === 'All' || filter === 'Activities'
      ? localFirst(data.activities, area.id).filter((post) =>
          matches(
            query,
            post.author.name,
            post.description,
            post.place,
            post.category,
            place(post.areaId),
          ),
        )
      : [];
  const groups =
    filter === 'All' || filter === 'Groups'
      ? localFirst(data.groups, area.id).filter((group) =>
          matches(query, group.name, group.description, place(group.areaId)),
        )
      : [];

  return (
    <Page title="Explore">
      <View className="-mt-4">
        <AreaPicker />
      </View>
      <SearchField value={query} onChange={setQuery} placeholder="Search events, activities, groups" />
      <View className="flex-row flex-wrap gap-x-1.5">
        {filters.map((name) => (
          <Chip key={name} label={name} selected={filter === name} onPress={() => setFilter(name)} />
        ))}
      </View>
      {events.length > 0 && <Copy variant="heading">Upcoming events</Copy>}
      {events.map((event) => (
        <EventCard key={event.id} event={event} />
      ))}
      {activities.length > 0 && <Copy variant="heading">Nearby activities</Copy>}
      {activities.map((post) => (
        <DiscoveryRow
          key={post.id}
          title={post.category + ' · ' + post.place}
          subtitle={post.author.name + ' · ' + post.time}
          photo={post.after}
          onPress={() => router.push({ pathname: '/posts/[id]', params: { id: post.id } })}
        />
      ))}
      {groups.length > 0 && <Copy variant="heading">Local groups</Copy>}
      {groups.map((group) => (
        <GroupRow key={group.id} group={group} />
      ))}
      {!events.length && !activities.length && !groups.length && (
        <Notice
          title="No results"
          message="Try a different neighborhood, category or search term."
          action={{
            label: 'Reset search',
            onPress: () => {
              setFilter('All');
              setQuery('');
            },
          }}
        />
      )}
    </Page>
  );
}
