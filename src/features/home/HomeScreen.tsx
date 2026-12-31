import { router } from 'expo-router';
import { Bell, MessageCircle, SlidersHorizontal } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, View, useWindowDimensions } from 'react-native';
import { CategoryOptions } from '@/components/Category';
import { Frame, Notice } from '@/components/layout';
import { Avatar, Chip, Copy, DemoBadge, IconButton } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens.json';
import type { Category, Activity } from '@/types/domain';
import { feedTabs, filterActivities, filterLiveActivities, type FeedTab } from '@/utils/discovery';
import { ImpactBanner } from './ImpactBanner';
import { PostCard } from '@/components/PostCard';
import type { SocialPost } from '@/services/supabase/social';
import { SocialPostCard } from '@/components/SocialPostCard';
import { FeedSkeleton } from '@/components/Skeleton';
import { useSocialFeed } from '@/hooks/useSocialFeed';
import { useAuth } from '@/state/AuthProvider';
import { listSavedPosts } from '@/services/supabase/saved';
import { useNotifications } from '@/state/NotificationsProvider';
import { useMessaging } from '@/state/MessagingProvider';
import { useSavedPosts } from '@/state/SavedPostsProvider';
import { backend } from '@/config/env';

function Masthead() {
  const { data, session } = useSession();
  const { access } = useAuth();
  const { unreadCount: unreadNotifications } = useNotifications();
  const { unreadCount: unreadMessages } = useMessaging();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 380;
  const narrow = width / fontScale < 350;
  const markSize = compact ? 31 : 36;
  return (
    <View className="min-h-16 flex-row items-center px-gutter py-2" style={{ gap: compact ? 3 : 6 }}>
      <Image
        source={require('../../../assets/brand/mark.png')}
        style={{ width: markSize, height: markSize }}
        accessible={false}
      />
      <View className="flex-1 flex-row flex-wrap items-center gap-2">
        <Copy
          accessibilityRole="header"
          variant="title"
          tone="forest"
          maxFontSizeMultiplier={1.2}
          style={{ fontSize: narrow ? 20 : compact ? 23 : 26, letterSpacing: -1.15 }}
        >
          StreetRoots
        </Copy>
        {!narrow && backend.mode === 'demo' && <DemoBadge />}
      </View>
      {access.stage === 'ready' && (
        <IconButton
          icon={MessageCircle}
          label={unreadMessages ? `Messages, ${unreadMessages} unread` : 'Messages'}
          onPress={() => router.push('/messages')}
          dot={unreadMessages > 0}
        />
      )}
      <IconButton
        icon={Bell}
        label={
          access.stage === 'ready'
            ? unreadNotifications
              ? `Notifications, ${unreadNotifications} unread`
              : 'Notifications'
            : session.read
              ? 'Notifications'
              : 'Notifications, unread'
        }
        onPress={() => router.push('/notifications')}
        dot={access.stage === 'ready' ? unreadNotifications > 0 : !session.read}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open profile"
        onPress={() => router.navigate('/profile')}
        className="-mr-1 min-h-target min-w-target items-center justify-center active:opacity-70"
      >
        <Avatar person={data.profile} size={38} />
      </Pressable>
    </View>
  );
}

export function HomeScreen() {
  const { data, area, session } = useSession();
  const { access } = useAuth();
  const { error: messagingError, retry: retryMessaging } = useMessaging();
  const { savedIds, error: savedError, isSaved, toggleSaved } = useSavedPosts();
  const account = access.stage === 'ready' ? access.profile : null;
  const liveFeed = useSocialFeed(account?.city ?? area.city, account?.id ?? '', undefined);
  const [tab, setTab] = useState<FeedTab>('For you');
  const [category, setCategory] = useState<Category>();
  const [showFilters, setShowFilters] = useState(false);
  const [savedItems, setSavedItems] = useState<SocialPost[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedLoadError, setSavedLoadError] = useState('');

  const loadSaved = useCallback(async () => {
    if (!account) return;
    setSavedLoading(true);
    setSavedLoadError('');
    try {
      setSavedItems(await listSavedPosts(account.id));
    } catch {
      setSavedLoadError('Could not load saved posts. Try again.');
    } finally {
      setSavedLoading(false);
    }
  }, [account]);

  useEffect(() => {
    if (account && tab === 'Saved') {
      const timer = setTimeout(() => void loadSaved(), 0);
      return () => clearTimeout(timer);
    }
  }, [account, loadSaved, tab]);

  const posts = filterActivities(data.activities, tab, area.id, session.saved, category);
  const socialPosts =
    tab === 'Saved'
      ? savedItems.filter((item) => (!category || item.category === category) && isSaved(item.id))
      : filterLiveActivities(liveFeed.posts, tab, area.name, savedIds, category);
  const visiblePosts = account ? socialPosts : posts;
  return (
    <Frame>
      <Masthead />
      <FlatList
        data={visiblePosts as (Activity | SocialPost)[]}
        keyExtractor={(post) => post.id}
        refreshing={account ? liveFeed.result.status === 'loading' : false}
        onRefresh={account ? liveFeed.refresh : undefined}
        onEndReached={account ? liveFeed.loadMore : undefined}
        onEndReachedThreshold={0.55}
        contentContainerStyle={{ paddingHorizontal: spacing.gutter, paddingBottom: spacing.section }}
        ListHeaderComponent={
          <View className="gap-2 pb-3 pt-1">
            {account && liveFeed.result.status === 'error' && liveFeed.posts.length > 0 && (
              <Notice
                title="Feed refresh failed"
                message={liveFeed.result.message}
                action={{ label: 'Try again', onPress: liveFeed.refresh }}
              />
            )}
            {account && !!liveFeed.actionError && (
              <Notice title="Reaction unavailable" message={liveFeed.actionError} />
            )}
            {account && !!(savedError || savedLoadError) && (
              <Notice
                title="Saved posts issue"
                message={savedLoadError || savedError}
                action={tab === 'Saved' ? { label: 'Try again', onPress: () => void loadSaved() } : undefined}
              />
            )}
            {account && !!messagingError && (
              <Notice
                title="Message updates unavailable"
                message={messagingError}
                action={{ label: 'Reconnect', onPress: retryMessaging }}
              />
            )}
            <ImpactBanner />
            <View className="flex-row items-center gap-2">
              <View className="flex-1 flex-row flex-wrap gap-x-6">
                {feedTabs.map((label) => (
                  <Pressable
                    key={label}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: label === tab }}
                    onPress={() => setTab(label)}
                    className="min-h-target min-w-target items-center justify-center active:opacity-70"
                  >
                    <Copy variant="label" tone={label === tab ? 'forest' : 'muted'}>
                      {label}
                    </Copy>
                    {tab === label && (
                      <View className="absolute bottom-0.5 h-1 w-6 self-center rounded-full bg-forest" />
                    )}
                  </Pressable>
                ))}
              </View>
              <View
                className="-mr-2 rounded-full"
                style={{ backgroundColor: showFilters ? colors.mint : undefined }}
              >
                <IconButton
                  icon={SlidersHorizontal}
                  label="Filter activities"
                  selected={showFilters}
                  dot={!!category}
                  onPress={() => setShowFilters(!showFilters)}
                />
              </View>
            </View>
            {showFilters && (
              <View className="flex-row flex-wrap gap-x-2">
                <Chip selected={!category} label="All" onPress={() => setCategory(undefined)} />
                <CategoryOptions value={category} onChange={setCategory} />
              </View>
            )}
          </View>
        }
        ListFooterComponent={
          account && liveFeed.moreError ? (
            <Notice
              title="More posts unavailable"
              message={liveFeed.moreError}
              action={{ label: 'Retry', onPress: liveFeed.loadMore }}
            />
          ) : account && liveFeed.loadingMore ? (
            <FeedSkeleton count={1} />
          ) : undefined
        }
        ItemSeparatorComponent={() => <View className="h-4" />}
        renderItem={({ item }) =>
          account ? (
            <SocialPostCard
              post={item as SocialPost}
              userId={account.id}
              liked={(item as SocialPost).liked_by_me}
              saved={isSaved(item.id)}
              onToggleLike={liveFeed.toggleLike}
              onToggleSaved={(postId) => void toggleSaved(postId)}
              onRemoved={(postId) => {
                void liveFeed.removePost(postId);
                setSavedItems((current) => current.filter((p) => p.id !== postId));
              }}
            />
          ) : (
            <PostCard post={item as Activity} />
          )
        }
        ListEmptyComponent={
          account && (tab === 'Saved' ? savedLoading : liveFeed.result.status === 'loading') ? (
            <FeedSkeleton />
          ) : account && tab !== 'Saved' && liveFeed.result.status === 'error' ? (
            <Notice
              title="Feed unavailable"
              message={liveFeed.result.message}
              action={{ label: 'Try again', onPress: liveFeed.refresh }}
            />
          ) : account ? (
            tab === 'Saved' ? (
              <Notice
                title="No saved posts yet"
                message="Tap the bookmark on a post to save it across devices and sessions."
                action={{ label: 'Browse feed', onPress: () => setTab('For you') }}
              />
            ) : (
              <Notice
                title="No posts here yet"
                message="Create the first activity for your city."
                action={{ label: 'Create a post', onPress: () => router.push('/create') }}
              />
            )
          ) : category ? (
            <Notice
              title="No matching activities"
              message="Try another category or show all activities."
              action={{ label: 'Clear filter', onPress: () => setCategory(undefined) }}
            />
          ) : (
            <Notice
              title={tab === 'Saved' ? 'No saved posts yet' : 'No activities here yet'}
              message={
                tab === 'Saved'
                  ? 'Tap the bookmark on a post to keep it here for this session.'
                  : 'Browse posts from other neighborhoods.'
              }
              action={{ label: 'Browse feed', onPress: () => setTab('For you') }}
            />
          )
        }
      />
    </Frame>
  );
}
