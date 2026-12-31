import { router, useLocalSearchParams } from 'expo-router';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { CalendarPlus, Check, Plus } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Image, TextInput, View } from 'react-native';
import { LiveEventCard } from '@/components/EventCard';
import { Missing, Notice, Page } from '@/components/layout';
import { CommunityDetailSkeleton, FeedSkeleton } from '@/components/Skeleton';
import { SocialPostCard } from '@/components/SocialPostCard';
import { Avatar, Button, ConfirmDialog, Copy } from '@/components/ui';
import { EventFormDialog, type EventFormValues } from '@/features/explore/EventFormDialog';
import { ReportButton } from '@/features/moderation/ReasonDialog';
import { createEvent, listEvents, type LiveEvent } from '@/services/supabase/events';
import { getCommunityStats, type CommunityStats } from '@/services/supabase/impact';
import { listSocialPosts, setPostLike, type SocialPost } from '@/services/supabase/social';
import {
  getCommunity,
  listMyMemberships,
  setMembership,
  type CommunityRow,
} from '@/services/supabase/communities';
import {
  createCommunityAnnouncement,
  listCommunityAnnouncements,
} from '@/services/supabase/messaging';
import { useAuth } from '@/state/AuthProvider';
import { useSavedPosts } from '@/state/SavedPostsProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, fonts } from '@/theme/tokens.json';
import { backend } from '@/config/env';

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, session, dispatch } = useSession();
  const { access } = useAuth();
  const { isSaved, toggleSaved, error: savedError } = useSavedPosts();
  const account = access.stage === 'ready' ? access.profile : null;
  const group = backend.mode === 'demo' ? data.groups.find((item) => item.id === id) : undefined;
  const [realGroup, setRealGroup] = useState<CommunityRow | null>(null);
  const [realLoading, setRealLoading] = useState(backend.mode === 'live');
  const [realError, setRealError] = useState('');
  const [joined, setJoined] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [membershipError, setMembershipError] = useState('');
  const [stats, setStats] = useState<CommunityStats | null>(null);
  const [communityEvents, setCommunityEvents] = useState<LiveEvent[]>([]);
  const [eventsError, setEventsError] = useState('');
  const [createEventOpen, setCreateEventOpen] = useState(false);
  const [communityPosts, setCommunityPosts] = useState<SocialPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsError, setPostsError] = useState('');
  const [postsActionError, setPostsActionError] = useState('');
  const [announcements, setAnnouncements] = useState<
    Awaited<ReturnType<typeof listCommunityAnnouncements>>
  >([]);
  const [announcementText, setAnnouncementText] = useState('');
  const [announcementError, setAnnouncementError] = useState('');
  const [announcementBusy, setAnnouncementBusy] = useState(false);
  const loadGeneration = useRef(0);

  const loadRealGroup = useCallback(async () => {
    if (!account || group) return;
    const generation = ++loadGeneration.current;
    setRealLoading(true);
    setRealError('');
    setMembershipError('');
    setPostsLoading(true);
    setPostsError('');
    setAnnouncementError('');
    setEventsError('');
    try {
      const [community, memberships] = await Promise.all([
        getCommunity(id),
        listMyMemberships(account.id),
      ]);
      if (loadGeneration.current === generation) {
        setRealGroup(community);
        setJoined(memberships.includes(id));
      }
      if (!community) {
        if (loadGeneration.current === generation) {
          setCommunityPosts([]);
          setAnnouncements([]);
          setCommunityEvents([]);
          setStats(null);
        }
        return;
      }
      const [postResult, announcementResult, eventsResult, statsResult] = await Promise.allSettled([
        listSocialPosts({
          city: community.city,
          userId: account.id,
          communityId: community.id,
          limit: 20,
        }),
        listCommunityAnnouncements(community.id),
        listEvents({ communityId: community.id, scope: 'all', limit: 20 }),
        getCommunityStats(community.id),
      ]);
      if (loadGeneration.current === generation) {
        if (postResult.status === 'fulfilled') setCommunityPosts(postResult.value);
        else setPostsError('We couldn’t load community posts. Try again.');
        if (announcementResult.status === 'fulfilled') setAnnouncements(announcementResult.value);
        else setAnnouncementError('We couldn’t load community announcements. Try again.');
        if (eventsResult.status === 'fulfilled') setCommunityEvents(eventsResult.value);
        else setEventsError('We couldn’t load community events. Try again.');
        if (statsResult.status === 'fulfilled') setStats(statsResult.value);
      }
    } catch {
      if (loadGeneration.current === generation) {
        setRealError('We couldn’t load this community.');
      }
    } finally {
      if (loadGeneration.current === generation) {
        setRealLoading(false);
        setPostsLoading(false);
      }
    }
  }, [account, group, id]);

  useScreenFocus(
    useCallback(() => {
      if (!account || group) return;
      void loadRealGroup();
      return () => {
        loadGeneration.current++;
      };
    }, [account, group, loadRealGroup]),
  );

  if (!group && realLoading) {
    return (
      <Page title="Community" detail>
        <CommunityDetailSkeleton />
      </Page>
    );
  }
  if (!group && realError) {
    return (
      <Page title="Community" detail>
        <Notice
          title="Community unavailable"
          message={realError}
          action={{ label: 'Try again', onPress: () => void loadRealGroup() }}
        />
      </Page>
    );
  }
  if (!group && realGroup) {
    const currentGroup = realGroup;
    const owner = currentGroup.owner_id === account?.id;
    async function changeMembership(join: boolean) {
      if (!account) return;
      setMembershipBusy(true);
      setMembershipError('');
      try {
        await setMembership(currentGroup.id, account.id, join);
        setJoined(join);
        if (!join) setLeaveOpen(false);
        void loadRealGroup();
      } catch {
        setMembershipError(
          join
            ? 'This community is not accepting new members.'
            : 'You couldn’t leave this community. Try again.',
        );
      } finally {
        setMembershipBusy(false);
      }
    }
    async function togglePostLike(postId: string) {
      const current = communityPosts.find((post) => post.id === postId);
      if (!current) return;
      const liked = !current.liked_by_me;
      setPostsActionError('');
      setCommunityPosts((items) =>
        items.map((post) =>
          post.id === postId
            ? {
                ...post,
                liked_by_me: liked,
                like_count: Math.max(0, post.like_count + (liked ? 1 : -1)),
              }
            : post,
        ),
      );
      try {
        await setPostLike(postId, account!.id, liked);
      } catch {
        setCommunityPosts((items) =>
          items.map((post) =>
            post.id === postId
              ? {
                  ...post,
                  liked_by_me: !liked,
                  like_count: Math.max(0, post.like_count + (liked ? -1 : 1)),
                }
              : post,
          ),
        );
        setPostsActionError('Your reaction could not be saved. Try again.');
      }
    }
    async function publishAnnouncement() {
      if (!announcementText.trim()) return;
      setAnnouncementBusy(true);
      setAnnouncementError('');
      try {
        await createCommunityAnnouncement(currentGroup.id, announcementText);
        setAnnouncementText('');
        setAnnouncements(await listCommunityAnnouncements(currentGroup.id));
      } catch {
        setAnnouncementError('Your announcement could not be published. Try again.');
      } finally {
        setAnnouncementBusy(false);
      }
    }
    async function handleCreateEvent(values: EventFormValues) {
      if (!account) return;
      const newEventId = await createEvent({
        organizerId: account.id,
        communityId: currentGroup.id,
        city: currentGroup.city,
        title: values.title,
        description: values.description,
        category: values.category,
        neighbourhood: values.neighbourhood,
        locationLabel: values.locationLabel,
        startsAt: values.startsAt,
        endsAt: values.endsAt,
        capacity: values.capacity,
      });
      setCreateEventOpen(false);
      void loadRealGroup();
      router.push({ pathname: '/events/[id]', params: { id: newEventId } });
    }
    return (
      <Page
        title="Community"
        detail
        refreshing={realLoading}
        onRefresh={() => void loadRealGroup()}
      >
        <View className="gap-3 rounded-card bg-white p-4">
          <Copy variant="heading">{realGroup.name}</Copy>
          <Copy variant="small" tone="muted">
            {realGroup.city} · {realGroup.is_open ? 'Open membership' : 'Invite-only'}
          </Copy>
          {stats && (
            <View className="flex-row flex-wrap gap-2">
              {[
                `${stats.members} ${stats.members === 1 ? 'member' : 'members'}`,
                `${stats.posts} ${stats.posts === 1 ? 'post' : 'posts'}`,
                `${stats.upcoming_events} upcoming`,
                `${stats.announcements} ${stats.announcements === 1 ? 'update' : 'updates'}`,
              ].map((item) => (
                <View key={item} className="rounded-full bg-mint px-2.5 py-1">
                  <Copy variant="caption" tone="forest">
                    {item}
                  </Copy>
                </View>
              ))}
            </View>
          )}
          {!!realGroup.description && <Copy>{realGroup.description}</Copy>}
          {!owner && <ReportButton kind="community" id={currentGroup.id} />}
          {account && !owner && (realGroup.is_open || joined) && (
            <Button
              secondary={joined}
              selected={joined}
              icon={joined ? Check : Plus}
              label={joined ? 'Leave community' : 'Join community'}
              busy={membershipBusy}
              onPress={() => {
                setMembershipError('');
                if (joined) setLeaveOpen(true);
                else void changeMembership(true);
              }}
            />
          )}
          {owner && (
            <Copy variant="small" tone="forest">
              You manage this community.
            </Copy>
          )}
          {!realGroup.is_open && !owner && !joined && (
            <Notice
              title="Private community"
              message="This community is invite-only. Ask its owner for an invitation."
            />
          )}
          {!!membershipError && !leaveOpen && (
            <Notice title="Membership unavailable" message={membershipError} />
          )}
        </View>
        <View className="gap-3">
          <Copy variant="heading">Announcements</Copy>
          {owner && (
            <View className="gap-2 rounded-card bg-white p-4">
              <TextInput
                accessibilityLabel="Community announcement"
                value={announcementText}
                onChangeText={setAnnouncementText}
                placeholder="Share an update with members…"
                placeholderTextColor={colors.muted}
                maxLength={1000}
                multiline
                className="min-h-20 rounded-control border border-line p-3.5 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 16 }}
              />
              <Button
                label="Publish announcement"
                busy={announcementBusy}
                disabled={!announcementText.trim()}
                onPress={() => void publishAnnouncement()}
              />
            </View>
          )}
          {!!announcementError && (
            <Notice
              title="Announcements unavailable"
              message={announcementError}
              action={{ label: 'Retry', onPress: () => void loadRealGroup() }}
            />
          )}
          {announcements.length ? (
            <View className="gap-2">
              {announcements.map((announcement) => (
                <View key={announcement.id} className="gap-1 rounded-card bg-white p-4">
                  <Copy>{announcement.body}</Copy>
                  <Copy variant="small" tone="muted">
                    {new Intl.DateTimeFormat(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    }).format(new Date(announcement.created_at))}
                  </Copy>
                </View>
              ))}
            </View>
          ) : !announcementError ? (
            <Copy variant="small" tone="muted">No announcements yet.</Copy>
          ) : null}
        </View>
        <View className="gap-3">
          <View className="flex-row items-center justify-between gap-2">
            <Copy variant="heading" style={{ flexShrink: 1 }}>
              Community events
            </Copy>
            {account && (owner || joined) && (
              <Button
                secondary
                compact
                icon={CalendarPlus}
                label="Create event"
                onPress={() => setCreateEventOpen(true)}
              />
            )}
          </View>
          {!!eventsError && (
            <Notice
              title="Events unavailable"
              message={eventsError}
              action={{ label: 'Retry', onPress: () => void loadRealGroup() }}
            />
          )}
          {communityEvents.length ? (
            <View className="gap-3">
              {communityEvents.map((event) => (
                <LiveEventCard key={event.id} event={event} />
              ))}
            </View>
          ) : !eventsError ? (
            <Copy variant="small" tone="muted">No community events yet.</Copy>
          ) : null}
        </View>
        <Copy variant="heading">Community posts</Copy>
        {!!savedError && (
          <Copy accessibilityRole="alert" tone="danger">
            {savedError}
          </Copy>
        )}
        {!!postsActionError && (
          <Notice title="Reaction unavailable" message={postsActionError} />
        )}
        {postsError ? (
          <Notice
            title="Posts unavailable"
            message={postsError}
            action={{ label: 'Try again', onPress: () => void loadRealGroup() }}
          />
        ) : postsLoading ? (
          <FeedSkeleton count={1} />
        ) : communityPosts.length ? (
          <View className="gap-4">
            {communityPosts.map((post) => (
              <SocialPostCard
                key={post.id}
                post={post}
                userId={account!.id}
                liked={post.liked_by_me}
                saved={isSaved(post.id)}
                onToggleLike={(postId) => void togglePostLike(postId)}
                onToggleSaved={(postId) => void toggleSaved(postId)}
                onRemoved={(postId) =>
                  setCommunityPosts((items) => items.filter((item) => item.id !== postId))
                }
              />
            ))}
          </View>
        ) : (
          <Notice title="No community posts yet" message="Be the first to share an update here." />
        )}
        {createEventOpen && account && (
          <EventFormDialog
            visible
            heading="Create community event"
            submitLabel="Publish event"
            defaultNeighbourhood={account.neighbourhood}
            defaultCommunityId={currentGroup.id}
            onClose={() => setCreateEventOpen(false)}
            onSubmit={handleCreateEvent}
          />
        )}
        <ConfirmDialog
          visible={leaveOpen}
          title="Leave community?"
          message={
            currentGroup.is_open
              ? 'You’ll stop receiving updates from this community. You can rejoin later.'
              : 'This community is invite-only. You’ll need an invitation to rejoin.'
          }
          confirmLabel="Leave"
          busy={membershipBusy}
          error={membershipError}
          onConfirm={() => void changeMembership(false)}
          onCancel={() => {
            setMembershipError('');
            setLeaveOpen(false);
          }}
        />
      </Page>
    );
  }
  if (!group) {
    return (
      <Missing
        title="Group"
        message={
          backend.mode === 'live'
            ? 'This community is unavailable or you don’t have access to it.'
            : undefined
        }
      />
    );
  }
  const following = session.following.includes(id);
  return (
    <Page title="Group chat" detail>
      <View className="gap-3 rounded-card bg-white p-4">
        <View className="flex-row items-center gap-3">
          <Image
            source={group.photo}
            className="rounded-full"
            style={{ width: 56, height: 56 }}
            accessible={false}
          />
          <View className="flex-1">
            <Copy variant="label">{group.name}</Copy>
            <Copy variant="small" tone="muted">
              {group.members} members
            </Copy>
          </View>
        </View>
        <Copy>{group.description}</Copy>
        <Button
          secondary={following}
          selected={following}
          icon={following ? Check : Plus}
          label={following ? 'Following this session' : 'Follow for this session'}
          onPress={() => dispatch({ type: 'toggle', list: 'following', id })}
        />
      </View>
      <Copy variant="label">Sample conversation</Copy>
      {group.messages.map((message) => {
        const mine = message.author.id === data.profile.id;
        return (
          <View
            key={message.id}
            className="flex-row items-end gap-2"
            style={{ justifyContent: mine ? 'flex-end' : 'flex-start' }}
          >
            {!mine && <Avatar person={message.author} size={30} />}
            <View
              className="gap-1 rounded-card px-4 py-3"
              style={{
                maxWidth: '82%',
                backgroundColor: mine ? colors.forest : colors.white,
                borderBottomLeftRadius: mine ? 20 : 4,
                borderBottomRightRadius: mine ? 4 : 20,
              }}
            >
              <Copy tone={mine ? 'mint' : 'forest'} variant="caption">
                {mine ? 'You' : message.author.name} · {message.time}
              </Copy>
              <Copy tone={mine ? 'white' : 'ink'}>{message.body}</Copy>
            </View>
          </View>
        );
      })}
      {!group.messages.length && (
        <Notice title="No messages yet" message="This group has no sample messages." />
      )}
      <TextInput
        multiline
        accessibilityLabel="Private reply draft"
        placeholder="Draft a reply…"
        maxLength={800}
        value={session.replies[id] ?? ''}
        onChangeText={(text) => dispatch({ type: 'reply', text, id })}
        placeholderTextColor={colors.muted}
        textAlignVertical="top"
        className="min-h-20 rounded-control border border-line bg-white p-3.5 text-ink"
        style={{ fontFamily: fonts.regular, fontSize: 16 }}
      />
      <Copy variant="small" tone="muted">
        Private draft for this session. Sending is unavailable in the demo.
      </Copy>
    </Page>
  );
}
