import { router } from 'expo-router';
import {
  Bell,
  CalendarDays,
  Clock3,
  Heart,
  MapPin,
  MessageSquare,
  Pencil,
  ShieldCheck,
  Sprout,
  Trash2,
  Users,
} from 'lucide-react-native';
import { canModerate } from '@/state/access';
import { useCallback, useRef, useState } from 'react';
import { Switch, View } from 'react-native';
import { DiscoveryRow } from '@/components/Discovery';
import { LiveEventCard } from '@/components/EventCard';
import { Notice, Page } from '@/components/layout';
import { Avatar, Button, Chip, Copy } from '@/components/ui';
import { Landscape } from '@/components/Landscape';
import { PostCard } from '@/components/PostCard';
import { SignOut } from '@/features/auth/controls';
import { EditProfileDialog } from '@/features/profile/EditProfileDialog';
import { useAuth } from '@/state/AuthProvider';
import { useSavedPosts } from '@/state/SavedPostsProvider';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';
import { listEvents, type LiveEvent } from '@/services/supabase/events';
import { getImpactStats, type ImpactStats } from '@/services/supabase/impact';
import { setMessageDiscoverability } from '@/services/supabase/profiles';
import { useSocialFeed } from '@/hooks/useSocialFeed';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { SocialPostCard } from '@/components/SocialPostCard';
import { FeedSkeleton } from '@/components/Skeleton';
import { backend } from '@/config/env';

export function ProfileScreen() {
  const { access, refreshProfile } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const { data, session } = useSession();
  const { isSaved, toggleSaved, error: savedError } = useSavedPosts();
  const liveFeed = useSocialFeed(undefined, account?.id ?? '', undefined, account?.id);
  const [discoverability, setDiscoverability] = useState(() => ({
    accountId: account?.id,
    enabled: account?.message_discoverable ?? false,
  }));
  if (discoverability.accountId !== account?.id) {
    setDiscoverability({
      accountId: account?.id,
      enabled: account?.message_discoverable ?? false,
    });
  }
  const messageDiscoverable =
    discoverability.accountId === account?.id
      ? discoverability.enabled
      : account?.message_discoverable ?? false;
  const [messageDiscoverabilityBusy, setMessageDiscoverabilityBusy] = useState(false);
  const [messageDiscoverabilityError, setMessageDiscoverabilityError] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [impact, setImpact] = useState<ImpactStats | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState('');
  const [eventScope, setEventScope] = useState<'joined' | 'mine'>('joined');
  const [myEvents, setMyEvents] = useState<LiveEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState('');
  const impactGen = useRef(0);
  const eventsGen = useRef(0);

  const loadImpact = useCallback(async () => {
    if (!account) return;
    const gen = ++impactGen.current;
    setImpactLoading(true);
    setImpactError('');
    try {
      const next = await getImpactStats(account.city, account.neighbourhood);
      if (impactGen.current === gen) setImpact(next);
    } catch {
      if (impactGen.current === gen) {
        setImpactError('Live activity statistics could not be loaded. Try again.');
      }
    } finally {
      if (impactGen.current === gen) setImpactLoading(false);
    }
  }, [account]);

  const loadMyEvents = useCallback(async () => {
    if (!account) return;
    const gen = ++eventsGen.current;
    setEventsLoading(true);
    setEventsError('');
    try {
      const next = await listEvents({ scope: eventScope, limit: 20 });
      if (eventsGen.current === gen) setMyEvents(next);
    } catch {
      if (eventsGen.current === gen) {
        setEventsError('Your events could not be loaded. Try again.');
      }
    } finally {
      if (eventsGen.current === gen) setEventsLoading(false);
    }
  }, [account, eventScope]);

  useScreenFocus(
    useCallback(() => {
      if (!account) return;
      void loadImpact();
      void loadMyEvents();
      return () => {
        impactGen.current++;
        eventsGen.current++;
      };
    }, [account, loadImpact, loadMyEvents]),
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([liveFeed.refresh(), loadImpact(), loadMyEvents()]);
  }, [liveFeed, loadImpact, loadMyEvents]);

  const { profile } = data;
  const contributions = data.activities.filter((post) => post.author.id === profile.id);
  const interested =
    backend.mode === 'demo'
      ? data.events.filter((event) => session.interested.includes(event.id))
      : [];
  const metrics = [
    { icon: Sprout, value: profile.trees, label: 'Trees planted' },
    { icon: Trash2, value: profile.wasteKg + ' kg', label: 'Waste cleared' },
    { icon: Clock3, value: profile.hours, label: 'Hours given' },
  ];
  const liveMetrics = impact
    ? [
        { icon: Sprout, value: impact.personal.posts, label: 'Activities' },
        { icon: MessageSquare, value: impact.personal.comments, label: 'Comments' },
        { icon: Heart, value: impact.personal.likes_received, label: 'Likes received' },
        { icon: Users, value: impact.personal.communities_joined, label: 'Communities joined' },
        { icon: CalendarDays, value: impact.personal.events_attended, label: 'Events joined' },
        { icon: CalendarDays, value: impact.personal.events_organized, label: 'Events organized' },
      ]
    : [];
  async function updateMessageDiscoverability(discoverable: boolean) {
    if (!account) return;
    setMessageDiscoverabilityBusy(true);
    setMessageDiscoverabilityError('');
    try {
      await setMessageDiscoverability(account.id, discoverable);
      setDiscoverability({ accountId: account.id, enabled: discoverable });
    } catch {
      setMessageDiscoverabilityError('Your message discovery preference could not be saved.');
    } finally {
      setMessageDiscoverabilityBusy(false);
    }
  }
  return (
    <Page
      title="Profile"
      refreshing={!!account && (liveFeed.result.status === 'loading' || impactLoading || eventsLoading)}
      onRefresh={account ? () => void refreshAll() : undefined}
      right={
        account ? (
          <Copy variant="small" tone="forest">
            My account
          </Copy>
        ) : undefined
      }
    >
      {access.stage === 'ready' && access.moderation?.notice && (
        <Notice title="Account warning" message={access.moderation.notice} />
      )}
      {canModerate(access) && (
        <Button label="Moderation" icon={ShieldCheck} onPress={() => router.push('/admin')} />
      )}
      <View className="overflow-hidden rounded-card bg-white">
        <View className="w-full bg-mint" style={{ aspectRatio: 3.1 }}>
          <Landscape />
        </View>
        <View className="-mt-12 gap-2 px-5 pb-5">
          <View className="self-start rounded-full border-4 border-white">
            <Avatar person={profile} size={88} />
          </View>
          <Copy variant="title">{profile.name}</Copy>
          {account && <Copy tone="forest">@{account.username}</Copy>}
          <View className="flex-row items-center gap-1">
            <MapPin size={16} color={colors.forest} />
            <Copy variant="small" tone="forest" style={{ flexShrink: 1 }}>
              {profile.home}
            </Copy>
          </View>
          {!!profile.bio && <Copy>{profile.bio}</Copy>}
          {account && account.user_interests.length > 0 && (
            <Copy variant="small" tone="forest">
              {account.user_interests.map((item) => item.interest).join(' · ')}
            </Copy>
          )}
          {account && (
            <View className="gap-2 pt-2">
              <Button
                secondary
                label="Edit profile"
                icon={Pencil}
                onPress={() => setEditOpen(true)}
              />
              <Button
                secondary
                label="Notification preferences"
                icon={Bell}
                onPress={() => router.push('/notification-preferences')}
              />
            </View>
          )}
        </View>
      </View>
      {account && (
        <>
          <View className="flex-row items-center gap-3 rounded-card bg-white p-4">
            <View className="flex-1 gap-1">
              <Copy variant="label">Message discovery</Copy>
              <Copy variant="small" tone="muted">
                Let signed-in users find your name, username and profile photo to start a conversation. Your profile remains private.
              </Copy>
            </View>
            <Switch
              accessibilityLabel="Allow other signed-in users to find me for messages"
              accessibilityState={{ checked: messageDiscoverable, disabled: messageDiscoverabilityBusy }}
              value={messageDiscoverable}
              disabled={messageDiscoverabilityBusy}
              onValueChange={(value) => void updateMessageDiscoverability(value)}
              trackColor={{ false: colors.line, true: colors.sage }}
              thumbColor={messageDiscoverable ? colors.forest : colors.white}
            />
          </View>
          {!!messageDiscoverabilityError && (
            <Copy accessibilityRole="alert" tone="danger">
              {messageDiscoverabilityError}
            </Copy>
          )}
          <SignOut />
          <Copy variant="small" tone="muted">
            Your profile is private. Your name and avatar appear in message search only when you opt in.
          </Copy>
        </>
      )}
      <Copy variant="heading">My impact</Copy>
      {backend.mode === 'demo' ? (
        <View className="flex-row flex-wrap gap-y-4 rounded-card bg-white px-2 py-5">
          {metrics.map(({ icon: Icon, value, label }) => (
            <View key={label} className="min-w-20 flex-1 items-center gap-1">
              <Icon size={22} color={colors.forest} />
              <Copy variant="heading" tone="forest">
                {value}
              </Copy>
              <Copy variant="small" tone="muted" style={{ textAlign: 'center' }}>
                {label}
              </Copy>
            </View>
          ))}
        </View>
      ) : impactLoading && !impact ? (
        <FeedSkeleton count={1} />
      ) : !!impactError && !impact ? (
        <Notice
          title="Statistics unavailable"
          message={impactError}
          action={{ label: 'Try again', onPress: () => void loadImpact() }}
        />
      ) : impact ? (
        <View className="gap-3 rounded-card bg-white p-4">
          {!!impactError && (
            <Notice
              title="Refresh failed"
              message={impactError}
              action={{ label: 'Try again', onPress: () => void loadImpact() }}
            />
          )}
          <View className="flex-row flex-wrap gap-y-4">
            {liveMetrics.map(({ icon: Icon, value, label }) => (
              <View key={label} className="items-center gap-1 px-1" style={{ width: '33.3%' }}>
                <Icon size={20} color={colors.forest} />
                <Copy variant="heading" tone="forest">
                  {value}
                </Copy>
                <Copy variant="small" tone="muted" style={{ textAlign: 'center' }}>
                  {label}
                </Copy>
              </View>
            ))}
          </View>
          <View className="gap-1 border-t border-line pt-3">
            <Copy variant="small" tone="forest">
              By category: Cleanup {impact.personal.cleanup_posts} · Planting {impact.personal.planting_posts} · Recycling {impact.personal.recycling_posts} · Gardening {impact.personal.gardening_posts}
            </Copy>
            <Copy variant="small" tone="muted">
              Communities owned: {impact.personal.communities_owned} · {impact.area.neighbourhood || impact.area.city}: {impact.area.posts} activities, {impact.area.active_contributors} contributors, {impact.area.upcoming_events} upcoming events, {impact.area.completed_events} completed events
            </Copy>
          </View>
        </View>
      ) : null}
      {session.draft && (
        <Button
          label="Open private draft"
          icon={Pencil}
          secondary
          onPress={() => router.navigate('/create')}
        />
      )}
      {account && (
        <>
          <Copy variant="heading">My events</Copy>
          <View className="flex-row flex-wrap gap-x-1.5">
            <Chip
              label="Joined"
              selected={eventScope === 'joined'}
              onPress={() => setEventScope('joined')}
            />
            <Chip
              label="Organized"
              selected={eventScope === 'mine'}
              onPress={() => setEventScope('mine')}
            />
          </View>
          {eventsLoading && !myEvents.length && <FeedSkeleton count={1} />}
          {!!eventsError && !myEvents.length && (
            <Notice
              title="Events unavailable"
              message={eventsError}
              action={{ label: 'Try again', onPress: () => void loadMyEvents() }}
            />
          )}
          {myEvents.map((event) => (
            <LiveEventCard key={event.id} event={event} />
          ))}
          {!eventsLoading && !eventsError && !myEvents.length && (
            <Notice
              title={eventScope === 'joined' ? 'No joined events yet' : 'No organized events yet'}
              message={
                eventScope === 'joined'
                  ? 'Join an upcoming neighborhood event from Explore.'
                  : 'Create an environmental event from Explore or a community page.'
              }
              action={{ label: 'Open Explore', onPress: () => router.navigate('/explore') }}
            />
          )}
        </>
      )}
      {interested.length > 0 && <Copy variant="heading">Interested this session</Copy>}
      {interested.map((event) => (
        <DiscoveryRow
          key={event.id}
          title={event.title}
          photo={event.photo}
          subtitle={event.when}
          onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
        />
      ))}
      <Copy variant="heading">My contributions</Copy>
      {account && !!savedError && (
        <Copy accessibilityRole="alert" tone="danger">
          {savedError}
        </Copy>
      )}
      {account && liveFeed.result.status === 'error' && liveFeed.posts.length > 0 && (
        <Notice
          title="Contributions refresh failed"
          message={liveFeed.result.message}
          action={{ label: 'Try again', onPress: liveFeed.refresh }}
        />
      )}
      {account && liveFeed.result.status === 'error' && !liveFeed.posts.length && (
        <Notice
          title="Contributions unavailable"
          message={liveFeed.result.message}
          action={{ label: 'Try again', onPress: liveFeed.refresh }}
        />
      )}
      {account && liveFeed.result.status === 'loading' && !liveFeed.posts.length && (
        <FeedSkeleton count={1} />
      )}
      {account && liveFeed.posts.map((post) => (
        <SocialPostCard
          key={post.id}
          post={post}
          userId={account.id}
          liked={post.liked_by_me}
          saved={isSaved(post.id)}
          onToggleLike={liveFeed.toggleLike}
          onToggleSaved={(postId) => void toggleSaved(postId)}
          onRemoved={liveFeed.removePost}
        />
      ))}
      {!account && contributions.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
      {account &&
        liveFeed.result.status === 'ready' &&
        !liveFeed.posts.length && (
          <Notice title="No contributions yet" message="Your activities will appear here." />
        )}
      {!account && !contributions.length && (
        <Notice title="No contributions yet" message="Your activities will appear here." />
      )}
      {account && !!liveFeed.moreError && (
        <Notice
          title="More contributions unavailable"
          message={liveFeed.moreError}
          action={{ label: 'Retry', onPress: liveFeed.loadMore }}
        />
      )}
      {account && liveFeed.loadingMore && <FeedSkeleton count={1} />}
      {account &&
        liveFeed.result.status === 'ready' &&
        liveFeed.hasMore &&
        !liveFeed.loadingMore &&
        !liveFeed.moreError && (
        <Button secondary label="Load more contributions" onPress={() => void liveFeed.loadMore()} />
        )}
      {!account && <Button secondary label="Account setup" onPress={() => router.push('/welcome')} />}
      {editOpen && account && (
        <EditProfileDialog
          visible
          account={account}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            void refreshProfile();
          }}
        />
      )}
    </Page>
  );
}
