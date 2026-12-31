import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Missing, Notice, Page, goBack } from '@/components/layout';
import { Avatar, Button, ConfirmDialog, Copy } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { useSavedPosts } from '@/state/SavedPostsProvider';
import { PostCard } from '@/components/PostCard';
import { SocialPostCard } from '@/components/SocialPostCard';
import { ReportButton } from '@/features/moderation/ReasonDialog';
import { PostDetailSkeleton } from '@/components/Skeleton';
import { useAuth } from '@/state/AuthProvider';
import {
  createSocialComment,
  deleteSocialComment,
  getSocialPost,
  listSocialComments,
  setPostLike,
  type SocialComment,
  type SocialPost,
} from '@/services/supabase/social';
import { colors, fonts } from '@/theme/tokens.json';
import { socialAuthor } from '@/utils/socialAuthor';

export function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useSession();
  const { isSaved, toggleSaved, error: savedError } = useSavedPosts();
  const { access } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const post = data.activities.find((item) => item.id === id);
  const [realPost, setRealPost] = useState<SocialPost | null>(null);
  const [loadedPostId, setLoadedPostId] = useState<string>();
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'deleted' | 'error'>('loading');
  const [comments, setComments] = useState<SocialComment[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [replyTo, setReplyTo] = useState<string>();
  const [deleteCommentTarget, setDeleteCommentTarget] = useState<string>();
  const [deleteCommentBusy, setDeleteCommentBusy] = useState(false);
  const [deleteCommentError, setDeleteCommentError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!account) return;
    let active = true;
    void Promise.all([
      getSocialPost(id, account.id),
      listSocialComments(id),
    ]).then(
      ([post, comments]) => {
        if (!active) return;
        setLoadedPostId(id);
        setRealPost(post);
        setComments(comments);
        if (!post) {
          setError('This post is unavailable or you no longer have access to it.');
          setLoadState('error');
        } else {
          setError('');
          setLoadState('ready');
        }
      },
      () => {
        if (active) {
          setError('Couldn’t load this post. Try again.');
          setLoadState('error');
        }
      },
    );
    return () => {
      active = false;
    };
  }, [account, id, reload]);

  if (account) {
    if (loadState === 'loading' || loadedPostId !== id) {
      return (
        <Page title="Activity" detail>
          <PostDetailSkeleton />
        </Page>
      );
    }
    if (loadState === 'deleted') {
      return (
        <Page title="Activity" detail>
          <Notice
            title="Post deleted"
            message="This post has been removed."
            action={{ label: 'Go back', onPress: goBack }}
          />
        </Page>
      );
    }
    if (loadState === 'error' || !realPost) {
      return (
        <Page title="Activity" detail>
          <Notice
            title="Activity unavailable"
            message={error}
            action={{
              label: 'Try again',
              onPress: () => {
                setError('');
                setLoadState('loading');
                setReload((value) => value + 1);
              },
            }}
          />
        </Page>
      );
    }
    async function toggleLike() {
      const liked = !realPost!.liked_by_me;
      setRealPost({ ...realPost!, liked_by_me: liked, like_count: Math.max(0, realPost!.like_count + (liked ? 1 : -1)) });
      try {
        await setPostLike(realPost!.id, account!.id, liked);
      } catch {
        setRealPost({ ...realPost!, liked_by_me: !liked, like_count: Math.max(0, realPost!.like_count + (liked ? -1 : 1)) });
        setError('Your reaction could not be saved. Try again.');
      }
    }
    async function addComment() {
      if (!text.trim()) return;
      setBusy(true);
      setError('');
      try {
        await createSocialComment({ postId: id, userId: account!.id, text, parentId: replyTo });
        setText('');
        setReplyTo(undefined);
        setComments(await listSocialComments(id));
      } catch {
        setError('Couldn’t add your comment.');
      } finally {
        setBusy(false);
      }
    }
    async function removeComment(commentId: string) {
      setDeleteCommentBusy(true);
      setDeleteCommentError('');
      try {
        await deleteSocialComment(commentId);
        setDeleteCommentTarget(undefined);
        setComments(await listSocialComments(id));
      } catch {
        setDeleteCommentError('Couldn’t delete your comment. Try again.');
      } finally {
        setDeleteCommentBusy(false);
      }
    }
    const replyingTo = comments.find((comment) => comment.id === replyTo);
    return (
      <Page title="Activity" detail>
        <SocialPostCard
          post={realPost}
          userId={account.id}
          liked={realPost.liked_by_me}
          saved={isSaved(realPost.id)}
          onToggleLike={() => void toggleLike()}
          onToggleSaved={(postId) => void toggleSaved(postId)}
          onRemoved={() => {
            setRealPost(null);
            setError('');
            setLoadState('deleted');
          }}
          detail
        />
        {!!savedError && (
          <Copy accessibilityRole="alert" tone="danger">
            {savedError}
          </Copy>
        )}
        <Copy variant="heading">Comments ({comments.length})</Copy>
        {comments.length ? (
          <View className="gap-5 rounded-card bg-white p-4">
            {comments.map((comment) => {
              const author = socialAuthor(comment);
              return (
                <View
                  key={comment.id}
                  className="flex-row gap-3"
                  style={{ marginLeft: comment.parent_id ? 24 : 0 }}
                >
                  <Avatar person={author} size={36} />
                  <View className="flex-1 gap-1">
                    <Copy variant="button">{author.name}</Copy>
                    <Copy>{comment.text}</Copy>
                    <View className="-ml-2 mt-0.5 flex-row flex-wrap items-center gap-1">
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Reply"
                        onPress={() => setReplyTo(comment.id)}
                        className="min-h-target justify-center px-2 active:opacity-60"
                      >
                        <Copy variant="small" tone="forest">Reply</Copy>
                      </Pressable>
                      {comment.author_id === account.id && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Delete"
                          onPress={() => {
                            setDeleteCommentError('');
                            setDeleteCommentTarget(comment.id);
                          }}
                          className="min-h-target justify-center px-2 active:opacity-60"
                        >
                          <Copy variant="small" tone="danger">Delete</Copy>
                        </Pressable>
                      )}
                      {comment.author_id !== account.id && <ReportButton kind="comment" id={comment.id} />}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <Notice title="No comments yet" message="Be the first to reply." />
        )}
        {!!error && <Copy accessibilityRole="alert" tone="danger">{error}</Copy>}
        {replyingTo && (
          <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-control bg-mint px-3 py-2">
            <Copy variant="small" style={{ flexShrink: 1 }}>
              Replying to {socialAuthor(replyingTo).name}
            </Copy>
            <Button secondary label="Cancel reply" onPress={() => setReplyTo(undefined)} />
          </View>
        )}
        <TextInput
          accessibilityLabel="Comment"
          value={text}
          onChangeText={setText}
          maxLength={500}
          multiline
          placeholder={replyTo ? 'Write a reply…' : 'Add a comment…'}
          placeholderTextColor={colors.muted}
          className="min-h-20 rounded-control border border-line bg-white p-3.5 text-ink"
          style={{ fontFamily: fonts.regular, fontSize: 16 }}
        />
        <Button label="Post comment" busy={busy} disabled={!text.trim()} onPress={() => void addComment()} />
        <ConfirmDialog
          visible={!!deleteCommentTarget}
          title="Delete comment?"
          message="This removes your comment from the post."
          confirmLabel="Delete comment"
          busy={deleteCommentBusy}
          error={deleteCommentError}
          onConfirm={() => {
            if (deleteCommentTarget) void removeComment(deleteCommentTarget);
          }}
          onCancel={() => {
            if (!deleteCommentBusy) setDeleteCommentTarget(undefined);
          }}
        />
      </Page>
    );
  }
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
