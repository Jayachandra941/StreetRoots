import { router } from 'expo-router';
import {
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  MapPin,
  MessageCircle,
  SlidersHorizontal,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { CategoryOptions } from '@/components/Category';
import { AreaPicker, DiscoveryRow } from '@/components/Discovery';
import { LiveEventCard } from '@/components/EventCard';
import { Notice, Page } from '@/components/layout';
import { CommunityListSkeleton, FeedSkeleton } from '@/components/Skeleton';
import { SocialPostCard } from '@/components/SocialPostCard';
import { Avatar, Button, Chip, Copy, SearchField } from '@/components/ui';
import { backend } from '@/config/env';
import { GroupRow } from '@/features/community/GroupRow';
import { EventFormDialog, type EventFormValues } from '@/features/explore/EventFormDialog';
import { listCommunities, type CommunityRow } from '@/services/supabase/communities';
import { createEvent, listEvents, type LiveEvent } from '@/services/supabase/events';
import {
  discoverPeople,
  explorePosts,
  searchCommunitiesServer,
  type DiscoverablePerson,
  type ExploreCommunity,
  type ExplorePostResult,
  type ExploreSort,
} from '@/services/supabase/explore';
import { startConversation } from '@/services/supabase/messaging';
import { setPostLike } from '@/services/supabase/social';
import { useAuth } from '@/state/AuthProvider';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { useSavedPosts } from '@/state/SavedPostsProvider';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';
import type { Category, VolunteerEvent } from '@/types/domain';
import { localFirst, matches } from '@/utils/discovery';

const demoFilters = ['All', 'Events', 'Activities', 'Groups'] as const;
const liveFilters = ['All', 'Events', 'Activities', 'Groups', 'People'] as const;
const sortOptions: { value: ExploreSort; label: string }[] = [
  { value: 'recent', label: 'Recent' },
  { value: 'relevant', label: 'Relevant' },
  { value: 'trending', label: 'Trending' },
];
const pageSize = 20;
type Filter = (typeof liveFilters)[number];

function DemoEventCard({ event }: { event: VolunteerEvent }) {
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

function CommunityDiscoveryRow({ community }: { community: ExploreCommunity }) {
  return (
    <DiscoveryRow
      title={community.name}
      photo={require('../../../assets/brand/icon.png')}
      subtitle={`${community.city} · ${community.member_count} ${community.member_count === 1 ? 'member' : 'members'} · ${community.is_open ? 'Open' : 'Invite-only'}`}
      onPress={() => router.push({ pathname: '/groups/[id]', params: { id: community.id } })}
    />
  );
}

function PersonDiscoveryRow({
  person,
  busy,
  onMessage,
}: {
  person: DiscoverablePerson;
  busy: boolean;
  onMessage: () => void;
}) {
  return (
    <View className="flex-row items-center gap-3 rounded-card border border-line bg-white p-3.5">
      <Avatar
        person={{
          id: person.user_id,
          name: person.full_name,
          avatar: person.avatar_base64
            ? { uri: 'data:image/jpeg;base64,' + person.avatar_base64 }
            : require('../../../assets/brand/icon.png'),
        }}
        size={44}
      />
      <View className="flex-1 gap-0.5">
        <Copy variant="label" numberOfLines={1}>
          {person.full_name}
        </Copy>
        <Copy variant="small" tone="muted" numberOfLines={1}>
          @{person.username} · {person.city}
        </Copy>
      </View>
      <Button
        secondary
        compact
        label="Message"
        icon={MessageCircle}
        busy={busy}
        onPress={onMessage}
      />
    </View>
  );
}

function SectionHeading({ title, onSeeAll }: { title: string; onSeeAll?: () => void }) {
  return (
    <View className="flex-row items-center justify-between gap-2 pt-1">
      <Copy variant="heading" style={{ flexShrink: 1 }}>
        {title}
      </Copy>
      {onSeeAll && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`See all ${title.toLowerCase()}`}
          onPress={onSeeAll}
          className="min-h-target flex-row items-center justify-center gap-0.5 px-1 active:opacity-60"
        >
          <Copy variant="small" tone="forest">
            See all
          </Copy>
          <ChevronRight size={16} color={colors.forest} />
        </Pressable>
      )}
    </View>
  );
}

export function ExploreScreen() {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 410;
  const { area, data } = useSession();
  const { access } = useAuth();
  const { isSaved, toggleSaved, error: savedError } = useSavedPosts();
  const account = access.stage === 'ready' ? access.profile : null;
  const isLive = backend.mode === 'live';
  const filters: readonly Filter[] = isLive ? liveFilters : demoFilters;
  const place = (areaId: string) => data.areas.find((item) => item.id === areaId)?.name ?? '';

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [category, setCategory] = useState<Category>();
  const [sort, setSort] = useState<ExploreSort>('recent');
  const [interestOnly, setInterestOnly] = useState(false);
  const [eventScope, setEventScope] = useState<'upcoming' | 'past'>('upcoming');
  const [createEventOpen, setCreateEventOpen] = useState(false);
  const [myCommunities, setMyCommunities] = useState<CommunityRow[]>([]);

  const [posts, setPosts] = useState<ExplorePostResult[]>([]);
  const [postsLoading, setPostsLoading] = useState(isLive);
  const [postsMoreLoading, setPostsMoreLoading] = useState(false);
  const [postsHasMore, setPostsHasMore] = useState(false);
  const [postsError, setPostsError] = useState('');
  const [postsMoreError, setPostsMoreError] = useState('');
  const [postActionError, setPostActionError] = useState('');

  const [communities, setCommunities] = useState<ExploreCommunity[]>([]);
  const [communitiesLoading, setCommunitiesLoading] = useState(isLive);
  const [communitiesMoreLoading, setCommunitiesMoreLoading] = useState(false);
  const [communitiesHasMore, setCommunitiesHasMore] = useState(false);
  const [communitiesError, setCommunitiesError] = useState('');

  const [liveEvents, setLiveEvents] = useState<LiveEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(isLive);
  const [eventsMoreLoading, setEventsMoreLoading] = useState(false);
  const [eventsHasMore, setEventsHasMore] = useState(false);
  const [eventsError, setEventsError] = useState('');

  const [people, setPeople] = useState<DiscoverablePerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleMoreLoading, setPeopleMoreLoading] = useState(false);
  const [peopleHasMore, setPeopleHasMore] = useState(false);
  const [peopleError, setPeopleError] = useState('');
  const [messagingUserId, setMessagingUserId] = useState<string>();
  const [messageError, setMessageError] = useState('');

  const postGen = useRef(0);
  const communityGen = useRef(0);
  const eventGen = useRef(0);
  const peopleGen = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const loadPosts = useCallback(
    async (offset = 0) => {
      if (!isLive || !account) return;
      const req = ++postGen.current;
      if (offset === 0) {
        setPostsLoading(true);
        setPostsError('');
        setPostsMoreError('');
      } else {
        setPostsMoreLoading(true);
        setPostsMoreError('');
      }
      try {
        const res = await explorePosts({
          city: account.city,
          neighbourhood: area.name,
          query: debouncedQuery,
          category,
          sort,
          interestOnly,
          limit: pageSize,
          offset,
        });
        if (postGen.current !== req) return;
        setPosts((current) => (offset === 0 ? res.items : [...current, ...res.items]));
        setPostsHasMore(res.hasMore);
      } catch {
        if (postGen.current !== req) return;
        if (offset === 0) setPostsError('We couldn’t load activities. Try again.');
        else setPostsMoreError('Could not load more activities. Retry.');
      } finally {
        if (postGen.current === req) {
          setPostsLoading(false);
          setPostsMoreLoading(false);
        }
      }
    },
    [account, area.name, category, debouncedQuery, interestOnly, isLive, sort],
  );

  const loadCommunities = useCallback(
    async (offset = 0) => {
      if (!isLive || !account) return;
      const req = ++communityGen.current;
      if (offset === 0) {
        setCommunitiesLoading(true);
        setCommunitiesError('');
      } else {
        setCommunitiesMoreLoading(true);
      }
      try {
        const res = await searchCommunitiesServer({
          city: account.city,
          query: debouncedQuery,
          limit: pageSize,
          offset,
        });
        if (communityGen.current !== req) return;
        setCommunities((current) => (offset === 0 ? res.items : [...current, ...res.items]));
        setCommunitiesHasMore(res.hasMore);
      } catch {
        if (communityGen.current === req) {
          setCommunitiesError('We couldn’t load communities. Try again.');
        }
      } finally {
        if (communityGen.current === req) {
          setCommunitiesLoading(false);
          setCommunitiesMoreLoading(false);
        }
      }
    },
    [account, debouncedQuery, isLive],
  );

  const loadEvents = useCallback(
    async (offset = 0) => {
      if (!isLive || !account) return;
      const req = ++eventGen.current;
      if (offset === 0) {
        setEventsLoading(true);
        setEventsError('');
      } else {
        setEventsMoreLoading(true);
      }
      try {
        const items = await listEvents({
          city: account.city,
          scope: eventScope,
          category,
          query: debouncedQuery,
          limit: pageSize + 1,
          offset,
        });
        if (eventGen.current !== req) return;
        const hasMore = items.length > pageSize;
        const sliced = items.slice(0, pageSize);
        setLiveEvents((current) => (offset === 0 ? sliced : [...current, ...sliced]));
        setEventsHasMore(hasMore);
      } catch {
        if (eventGen.current === req) {
          setEventsError('We couldn’t load events. Try again.');
        }
      } finally {
        if (eventGen.current === req) {
          setEventsLoading(false);
          setEventsMoreLoading(false);
        }
      }
    },
    [account, category, debouncedQuery, eventScope, isLive],
  );

  const loadPeople = useCallback(
    async (offset = 0) => {
      if (!isLive || !account) return;
      const req = ++peopleGen.current;
      if (offset === 0) {
        setPeopleLoading(true);
        setPeopleError('');
      } else {
        setPeopleMoreLoading(true);
      }
      try {
        const res = await discoverPeople({
          city: account.city,
          query: debouncedQuery,
          limit: pageSize,
          offset,
        });
        if (peopleGen.current !== req) return;
        setPeople((current) => (offset === 0 ? res.items : [...current, ...res.items]));
        setPeopleHasMore(res.hasMore);
      } catch {
        if (peopleGen.current === req) {
          setPeopleError('We couldn’t load discoverable members. Try again.');
        }
      } finally {
        if (peopleGen.current === req) {
          setPeopleLoading(false);
          setPeopleMoreLoading(false);
        }
      }
    },
    [account, debouncedQuery, isLive],
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([
      loadPosts(0),
      loadCommunities(0),
      loadEvents(0),
      filter === 'People' || debouncedQuery ? loadPeople(0) : Promise.resolve(),
    ]);
  }, [debouncedQuery, filter, loadCommunities, loadEvents, loadPeople, loadPosts]);

  useScreenFocus(
    useCallback(() => {
      if (!isLive || !account) return;
      const timer = setTimeout(() => {
        void refreshAll();
        void listCommunities(account.city).then(setMyCommunities, () => setMyCommunities([]));
      }, 0);
      return () => {
        clearTimeout(timer);
        postGen.current++;
        communityGen.current++;
        eventGen.current++;
        peopleGen.current++;
      };
    }, [account, isLive, refreshAll]),
  );

  async function toggleLike(postId: string) {
    if (!account) return;
    const current = posts.find((item) => item.id === postId);
    if (!current) return;
    const liked = !current.liked_by_me;
    setPostActionError('');
    setPosts((items) =>
      items.map((item) =>
        item.id === postId
          ? { ...item, liked_by_me: liked, like_count: Math.max(0, item.like_count + (liked ? 1 : -1)) }
          : item,
      ),
    );
    try {
      await setPostLike(postId, account.id, liked);
    } catch {
      setPosts((items) =>
        items.map((item) =>
          item.id === postId
            ? {
                ...item,
                liked_by_me: !liked,
                like_count: Math.max(0, item.like_count + (liked ? -1 : 1)),
              }
            : item,
        ),
      );
      setPostActionError('Your reaction could not be saved. Try again.');
    }
  }

  async function handleCreateEvent(values: EventFormValues) {
    if (!account) return;
    const newEventId = await createEvent({
      organizerId: account.id,
      communityId: values.communityId,
      title: values.title,
      description: values.description,
      category: values.category,
      city: account.city,
      neighbourhood: values.neighbourhood,
      locationLabel: values.locationLabel,
      startsAt: values.startsAt,
      endsAt: values.endsAt,
      capacity: values.capacity,
    });
    setCreateEventOpen(false);
    void loadEvents(0);
    router.push({ pathname: '/events/[id]', params: { id: newEventId } });
  }

  async function messagePerson(userId: string) {
    setMessagingUserId(userId);
    setMessageError('');
    try {
      const conversationId = await startConversation(userId);
      router.push({ pathname: '/messages/[id]', params: { id: conversationId } });
    } catch {
      setMessageError('Could not start this conversation. Try again.');
    } finally {
      setMessagingUserId(undefined);
    }
  }

  const showEvents = filter === 'All' || filter === 'Events';
  const showActivities = filter === 'All' || filter === 'Activities';
  const showCommunities = filter === 'All' || filter === 'Groups';
  const showPeople = isLive && (filter === 'People' || (filter === 'All' && !!debouncedQuery));

  const demoEvents = !isLive && showEvents
    ? localFirst(data.events, area.id).filter(
        (event) =>
          (!category || event.category === category) &&
          matches(query, event.title, event.place, event.category, place(event.areaId), area.city),
      )
    : [];
  const demoActivities = !isLive && showActivities
    ? localFirst(data.activities, area.id).filter(
        (post) =>
          (!category || post.category === category) &&
          matches(
            query,
            post.author.name,
            post.description,
            post.place,
            post.category,
            place(post.areaId),
            area.city,
          ),
      )
    : [];
  const demoGroups = !isLive && showCommunities
    ? localFirst(data.groups, area.id).filter((group) =>
        matches(query, group.name, group.description, place(group.areaId), area.city),
      )
    : [];

  const hasVisibleResults = isLive
    ? (showEvents && liveEvents.length > 0) ||
      (showActivities && posts.length > 0) ||
      (showCommunities && communities.length > 0) ||
      (showPeople && people.length > 0)
    : demoEvents.length > 0 || demoActivities.length > 0 || demoGroups.length > 0;
  const hasLoadingResults =
    isLive &&
    ((showEvents && eventsLoading && !liveEvents.length) ||
      (showActivities && postsLoading && !posts.length) ||
      (showCommunities && communitiesLoading && !communities.length) ||
      (showPeople && peopleLoading && !people.length));
  const hasFailedResults =
    isLive &&
    ((showEvents && !!eventsError) ||
      (showActivities && !!postsError) ||
      (showCommunities && !!communitiesError) ||
      (showPeople && !!peopleError));

  const hasFiltersAvailable = isLive
    ? showEvents || showActivities
    : showEvents || showActivities;
  const activeFilterSummary: string[] = [];
  if (isLive && showEvents && eventScope === 'past') activeFilterSummary.push('Past & cancelled');
  if (isLive && showActivities && sort !== 'recent') {
    activeFilterSummary.push(sort === 'trending' ? 'Trending' : 'Relevant');
  }
  if (isLive && showActivities && interestOnly) activeFilterSummary.push('My interests');
  if ((showEvents || showActivities) && category) activeFilterSummary.push(category);

  function resetFilters() {
    setCategory(undefined);
    setInterestOnly(false);
    setSort('recent');
    setEventScope('upcoming');
  }

  return (
    <Page
      title="Explore"
      refreshing={isLive && (postsLoading || communitiesLoading || eventsLoading || peopleLoading)}
      onRefresh={isLive ? () => void refreshAll() : undefined}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View style={{ flex: 1, flexShrink: 1 }}>
          <AreaPicker short={compact} />
        </View>
        {isLive && account && (
          <Button
            secondary
            compact
            label="Create event"
            icon={CalendarPlus}
            onPress={() => setCreateEventOpen(true)}
          />
        )}
      </View>
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="Search events, posts, groups"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: compact ? 14 : 20, paddingHorizontal: 2 }}
        className="border-b border-line"
      >
        {filters.map((name) => {
          const selected = filter === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => {
                setFilter(name);
                if (name === 'Groups' || name === 'People') {
                  setCategory(undefined);
                  setFiltersOpen(false);
                }
              }}
              className="min-h-target items-center justify-center pb-2 active:opacity-70"
            >
              <Copy
                variant={compact ? 'button' : 'label'}
                tone={selected ? 'forest' : 'muted'}
                style={compact ? { fontSize: 14 } : undefined}
              >
                {name}
              </Copy>
              {selected && (
                <View className="absolute bottom-0 h-1 w-7 self-center rounded-full bg-forest" />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
      {hasFiltersAvailable && (
        <View className="-mt-1 gap-2">
          <View className="flex-row flex-wrap items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Filters"
              accessibilityState={{ expanded: filtersOpen }}
              onPress={() => setFiltersOpen((open) => !open)}
              className="min-h-target flex-row items-center gap-1.5 rounded-full border px-3.5 py-2 active:opacity-70"
              style={{
                borderColor: filtersOpen || activeFilterSummary.length ? colors.forest : colors.line,
                backgroundColor: filtersOpen ? colors.forest : activeFilterSummary.length ? colors.mint : colors.white,
              }}
            >
              <SlidersHorizontal
                size={15}
                color={filtersOpen ? colors.white : colors.forest}
              />
              <Copy variant="small" tone={filtersOpen ? 'white' : 'forest'}>
                {activeFilterSummary.length ? `Filters · ${activeFilterSummary.length}` : 'Filters'}
              </Copy>
            </Pressable>
            {activeFilterSummary.map((label) => (
              <View key={label} className="rounded-full bg-mint px-2.5 py-1.5">
                <Copy variant="caption" tone="forest">
                  {label}
                </Copy>
              </View>
            ))}
            {(activeFilterSummary.length > 0 || !!query) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear filters"
                onPress={() => {
                  resetFilters();
                  setQuery('');
                }}
                className="min-h-target justify-center px-1.5 active:opacity-60"
              >
                <Copy variant="small" tone="forest">
                  Clear
                </Copy>
              </Pressable>
            )}
          </View>
          {filtersOpen && (
            <View className="gap-2.5 rounded-card border border-line bg-white p-3.5">
              {isLive && showEvents && (
                <View className="gap-1.5">
                  <Copy variant="caption" tone="muted">
                    EVENT STATUS
                  </Copy>
                  <View className="flex-row flex-wrap gap-x-1.5">
                    <Chip
                      label="Upcoming"
                      selected={eventScope === 'upcoming'}
                      onPress={() => setEventScope('upcoming')}
                    />
                    <Chip
                      label="Past & cancelled"
                      selected={eventScope === 'past'}
                      onPress={() => setEventScope('past')}
                    />
                  </View>
                </View>
              )}
              {isLive && showActivities && (
                <View className="gap-1.5">
                  <Copy variant="caption" tone="muted">
                    SORT ACTIVITIES
                  </Copy>
                  <View className="flex-row flex-wrap gap-x-1.5">
                    {sortOptions.map((option) => (
                      <Chip
                        key={option.value}
                        label={option.label}
                        selected={sort === option.value}
                        onPress={() => setSort(option.value)}
                      />
                    ))}
                    <Chip
                      label="My interests"
                      selected={interestOnly}
                      onPress={() => setInterestOnly((value) => !value)}
                    />
                  </View>
                </View>
              )}
              <View className="gap-1.5">
                <Copy variant="caption" tone="muted">
                  CATEGORY
                </Copy>
                <View className="flex-row flex-wrap gap-x-1.5">
                  <Chip
                    label="All categories"
                    selected={!category}
                    onPress={() => setCategory(undefined)}
                  />
                  <CategoryOptions
                    value={category}
                    onChange={(value) =>
                      setCategory((current) => (current === value ? undefined : value))
                    }
                  />
                </View>
              </View>
              <View className="flex-row justify-end gap-2 border-t border-line pt-3">
                {activeFilterSummary.length > 0 && (
                  <Button secondary compact label="Reset filters" onPress={resetFilters} />
                )}
                <Button compact label="Done" onPress={() => setFiltersOpen(false)} />
              </View>
            </View>
          )}
        </View>
      )}
      {isLive && !!savedError && (
        <Copy accessibilityRole="alert" tone="danger">
          {savedError}
        </Copy>
      )}
      {isLive && !!postActionError && (
        <Notice title="Reaction unavailable" message={postActionError} />
      )}
      {isLive && !!messageError && (
        <Notice title="Messaging unavailable" message={messageError} />
      )}

      {showEvents && isLive && (
        <>
          {(liveEvents.length > 0 || eventsLoading || !!eventsError) && (
            <SectionHeading
              title={eventScope === 'upcoming' ? 'Upcoming events' : 'Past & cancelled events'}
              onSeeAll={filter === 'All' && liveEvents.length > 0 ? () => setFilter('Events') : undefined}
            />
          )}
          {eventsLoading && !liveEvents.length && <FeedSkeleton count={1} />}
          {!!eventsError && !liveEvents.length && (
            <Notice
              title="Events unavailable"
              message={eventsError}
              action={{ label: 'Try again', onPress: () => void loadEvents(0) }}
            />
          )}
          {liveEvents.map((event) => (
            <LiveEventCard key={event.id} event={event} />
          ))}
          {eventsHasMore && !eventsMoreLoading && (
            <Button
              secondary
              label="Load more events"
              onPress={() => void loadEvents(liveEvents.length)}
            />
          )}
          {eventsMoreLoading && <FeedSkeleton count={1} />}
        </>
      )}
      {!isLive && demoEvents.length > 0 && (
        <SectionHeading
          title="Upcoming events · Demo"
          onSeeAll={filter === 'All' ? () => setFilter('Events') : undefined}
        />
      )}
      {demoEvents.map((event) => (
        <DemoEventCard key={event.id} event={event} />
      ))}

      {showActivities && isLive && (
        <>
          {(posts.length > 0 || postsLoading || !!postsError) && (
            <SectionHeading
              title={
                sort === 'trending'
                  ? 'Trending activities'
                  : sort === 'relevant'
                    ? 'Recommended for you'
                    : 'Recent activities'
              }
              onSeeAll={filter === 'All' && posts.length > 0 ? () => setFilter('Activities') : undefined}
            />
          )}
          {!!postsError && posts.length > 0 && (
            <Notice
              title="Activity refresh failed"
              message={postsError}
              action={{ label: 'Try again', onPress: () => void loadPosts(0) }}
            />
          )}
          {postsLoading && !posts.length && <FeedSkeleton count={1} />}
          {!!postsError && !posts.length && (
            <Notice
              title="Activities unavailable"
              message={postsError}
              action={{ label: 'Try again', onPress: () => void loadPosts(0) }}
            />
          )}
          {account &&
            posts.map((post) => (
              <SocialPostCard
                key={post.id}
                post={post}
                userId={account.id}
                liked={post.liked_by_me}
                saved={isSaved(post.id)}
                onToggleLike={(postId) => void toggleLike(postId)}
                onToggleSaved={(postId) => void toggleSaved(postId)}
                onRemoved={(postId) =>
                  setPosts((items) => items.filter((item) => item.id !== postId))
                }
              />
            ))}
          {!!postsMoreError && (
            <Notice
              title="More activities unavailable"
              message={postsMoreError}
              action={{ label: 'Retry', onPress: () => void loadPosts(posts.length) }}
            />
          )}
          {posts.length > 0 &&
            postsHasMore &&
            !postsLoading &&
            !postsMoreLoading &&
            !postsMoreError &&
            query.trim() === debouncedQuery && (
            <Button
              secondary
              label="Load more activities"
              onPress={() => void loadPosts(posts.length)}
            />
          )}
          {postsMoreLoading && <FeedSkeleton count={1} />}
        </>
      )}
      {!isLive && demoActivities.length > 0 && (
        <Copy variant="heading">Nearby activities</Copy>
      )}
      {demoActivities.map((post) => (
        <DiscoveryRow
          key={post.id}
          title={post.category + ' · ' + post.place}
          subtitle={post.author.name + ' · ' + post.time}
          photo={post.after}
          onPress={() => router.push({ pathname: '/posts/[id]', params: { id: post.id } })}
        />
      ))}

      {showCommunities && isLive && (
        <>
          {(communities.length > 0 || communitiesLoading || !!communitiesError) && (
            <SectionHeading
              title="Local communities"
              onSeeAll={filter === 'All' && communities.length > 0 ? () => setFilter('Groups') : undefined}
            />
          )}
          {!!communitiesError && communities.length > 0 && (
            <Notice
              title="Community refresh failed"
              message={communitiesError}
              action={{ label: 'Try again', onPress: () => void loadCommunities(0) }}
            />
          )}
          {communitiesLoading && !communities.length && <CommunityListSkeleton />}
          {!!communitiesError && !communities.length && (
            <Notice
              title="Communities unavailable"
              message={communitiesError}
              action={{ label: 'Try again', onPress: () => void loadCommunities(0) }}
            />
          )}
          {communities.map((community) => (
            <CommunityDiscoveryRow key={community.id} community={community} />
          ))}
          {communities.length > 0 &&
            communitiesHasMore &&
            !communitiesLoading &&
            !communitiesMoreLoading &&
            query.trim() === debouncedQuery && (
            <Button
              secondary
              label="Load more communities"
              onPress={() => void loadCommunities(communities.length)}
            />
          )}
          {communitiesMoreLoading && <CommunityListSkeleton />}
        </>
      )}
      {!isLive && demoGroups.length > 0 && <Copy variant="heading">Local groups</Copy>}
      {demoGroups.map((group) => (
        <GroupRow key={group.id} group={group} />
      ))}

      {showPeople && (
        <>
          {(people.length > 0 || peopleLoading || !!peopleError) && (
            <SectionHeading
              title="Members open to messages"
              onSeeAll={filter === 'All' && people.length > 0 ? () => setFilter('People') : undefined}
            />
          )}
          {peopleLoading && !people.length && <CommunityListSkeleton />}
          {!!peopleError && !people.length && (
            <Notice
              title="Members unavailable"
              message={peopleError}
              action={{ label: 'Try again', onPress: () => void loadPeople(0) }}
            />
          )}
          {people.map((person) => (
            <PersonDiscoveryRow
              key={person.user_id}
              person={person}
              busy={messagingUserId === person.user_id}
              onMessage={() => void messagePerson(person.user_id)}
            />
          ))}
          {people.length > 0 && peopleHasMore && !peopleMoreLoading && (
            <Button
              secondary
              label="Load more members"
              onPress={() => void loadPeople(people.length)}
            />
          )}
          {peopleMoreLoading && <CommunityListSkeleton />}
        </>
      )}

      {!hasVisibleResults && !hasLoadingResults && !hasFailedResults && (
        <Notice
          title="No results"
          message="Try a different neighborhood, category or search term."
          action={{
            label: 'Reset search',
            onPress: () => {
              setFilter('All');
              resetFilters();
              setQuery('');
            },
          }}
        />
      )}

      {createEventOpen && account && (
        <EventFormDialog
          visible
          heading="Create environmental event"
          submitLabel="Publish event"
          defaultNeighbourhood={area.name || account.neighbourhood}
          communities={myCommunities}
          onClose={() => setCreateEventOpen(false)}
          onSubmit={handleCreateEvent}
        />
      )}
    </Page>
  );
}
