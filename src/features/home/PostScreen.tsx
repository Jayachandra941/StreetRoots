import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Missing, Notice, Page } from '@/components/layout';
import { Avatar, Copy } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { PostCard } from '@/components/PostCard';

export function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useSession();
  const post = data.activities.find((item) => item.id === id);
  if (!post) return <Missing title="Activity" />;
  return (
    <Page title="Activity" detail>
      <PostCard post={post} detail />
      <Copy variant="heading">Comments ({post.comments.length})</Copy>
      {post.comments.length === 0 ? (
        <Notice title="No comments yet" message="Comments are read-only in this demo." />
      ) : (
        <View className="gap-5 rounded-card bg-white p-4">
          {post.comments.map((comment) => (
            <View key={comment.id} className="flex-row gap-3">
              <Avatar person={comment.author} size={36} />
              <View className="flex-1 gap-1">
                <Copy variant="button">
                  {comment.author.name}{' '}
                  <Copy variant="small" tone="muted">
                    {' '}
                    · {comment.time}
                  </Copy>
                </Copy>
                <Copy>{comment.body}</Copy>
              </View>
            </View>
          ))}
          <Copy variant="small" tone="muted">
            Sample comments · Read only
          </Copy>
        </View>
      )}
    </Page>
  );
}
