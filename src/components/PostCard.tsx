import { router } from 'expo-router';
import { Bookmark, Heart, MapPin, MessageCircle, type LucideIcon } from 'lucide-react-native';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { ActivityPhoto } from '@/components/ActivityPhoto';
import { CategoryBadge } from '@/components/Category';
import { Avatar, Copy } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';
import type { Activity } from '@/types/domain';

interface PostActionProps {
  icon: LucideIcon;
  count?: number;
  label: string;
  onPress: () => void;
  selected?: boolean;
}

function PostAction({ icon: Icon, count, label, onPress, selected }: PostActionProps) {
  const color = selected ? colors.forest : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className="min-h-target min-w-target flex-row items-center justify-center gap-1.5 px-2 active:opacity-60"
    >
      <Icon size={22} strokeWidth={1.85} color={color} fill={selected ? color : 'none'} />
      {count !== undefined && (
        <Copy variant="button" style={{ color }}>
          {count}
        </Copy>
      )}
    </Pressable>
  );
}

export function PostCard({ post, detail = false }: { post: Activity; detail?: boolean }) {
  const { session, dispatch } = useSession();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 380;
  const liked = session.liked.includes(post.id);
  const saved = session.saved.includes(post.id);
  const likes = post.likes + Number(liked);
  const open = () => router.push({ pathname: '/posts/[id]', params: { id: post.id } });

  return (
    <View className="rounded-card border border-line bg-white px-3 pb-1 pt-3.5">
      <View className="mb-3 flex-row flex-wrap items-center gap-2.5 px-1">
        <Avatar person={post.author} />
        <View className="flex-1 gap-0.5">
          <View className="flex-row flex-wrap items-center gap-x-1.5">
            <Copy variant="label">{post.author.name}</Copy>
            {!compact && (
              <Copy variant="small" tone="muted">
                · {post.time}
              </Copy>
            )}
          </View>
          <View className="flex-row items-center gap-1">
            <MapPin size={13} color={colors.muted} />
            <Copy variant="small" tone="muted" style={{ flexShrink: 1 }}>
              {post.place}
              {compact ? ' · ' + post.time : ''}
            </Copy>
          </View>
        </View>
        {!compact && <CategoryBadge category={post.category} />}
      </View>
      <ActivityPhoto
        before={post.before}
        after={post.after}
        label={post.category + ' at ' + post.place}
      />
      <View className="gap-2 px-1 pt-3">
        {compact && (
          <View className="flex-row">
            <CategoryBadge category={post.category} />
          </View>
        )}
        <Copy>{post.description}</Copy>
      </View>
      <View className="-mx-1 mt-0.5 flex-row items-center gap-1.5">
        <PostAction
          icon={Heart}
          count={likes}
          label={(liked ? 'Unlike' : 'Like') + ' post, ' + likes + ' likes'}
          selected={liked}
          onPress={() => dispatch({ type: 'toggle', list: 'liked', id: post.id })}
        />
        {!detail && (
          <PostAction
            icon={MessageCircle}
            count={post.comments.length}
            label={'View comments, ' + post.comments.length}
            onPress={open}
          />
        )}
        <View className="flex-1" />
        <PostAction
          icon={Bookmark}
          label={saved ? 'Remove saved post' : 'Save post'}
          selected={saved}
          onPress={() => dispatch({ type: 'toggle', list: 'saved', id: post.id })}
        />
      </View>
    </View>
  );
}
