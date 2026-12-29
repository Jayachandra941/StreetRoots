import { router } from 'expo-router';
import { Bell, SlidersHorizontal } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Image, Pressable, View, useWindowDimensions } from 'react-native';
import { CategoryOptions } from '@/components/Category';
import { Frame, Notice } from '@/components/layout';
import { Avatar, Chip, Copy, DemoBadge, IconButton } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens.json';
import type { Category } from '@/types/domain';
import { feedTabs, filterActivities, type FeedTab } from '@/utils/discovery';
import { ImpactBanner } from './ImpactBanner';
import { PostCard } from '@/components/PostCard';

function Masthead() {
  const { data, session } = useSession();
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
        {!narrow && <DemoBadge />}
      </View>
      <IconButton
        icon={Bell}
        label={session.read ? 'Notifications' : 'Notifications, unread'}
        onPress={() => router.push('/notifications')}
        dot={!session.read}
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
  const [tab, setTab] = useState<FeedTab>('For you');
  const [category, setCategory] = useState<Category>();
  const [showFilters, setShowFilters] = useState(false);
  const posts = filterActivities(data.activities, tab, area.id, session.saved, category);
  return (
    <Frame>
      <Masthead />
      <FlatList
        data={posts}
        keyExtractor={(post) => post.id}
        contentContainerStyle={{ paddingHorizontal: spacing.gutter, paddingBottom: spacing.section }}
        ListHeaderComponent={
          <View className="gap-2 pb-3 pt-1">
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
        ItemSeparatorComponent={() => <View className="h-4" />}
        renderItem={({ item }) => <PostCard post={item} />}
        ListEmptyComponent={
          category ? (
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
