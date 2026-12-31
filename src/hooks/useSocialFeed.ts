import { useCallback, useRef, useState } from 'react';
import { listSocialPosts, setPostLike, type SocialPost } from '@/services/supabase/social';
import { useScreenFocus } from './useScreenFocus';

type FeedResult =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; posts: SocialPost[] };

export function useSocialFeed(
  city: string | undefined,
  userId: string,
  communityId?: string,
  authorId?: string,
) {
  const [result, setResult] = useState<FeedResult>({ status: 'loading' });
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [moreError, setMoreError] = useState('');
  const [actionError, setActionError] = useState('');
  const generation = useRef(0);

  const load = useCallback(async (refresh = false) => {
    const request = ++generation.current;
    if (!userId) {
      setPosts([]);
      setResult({ status: 'ready', posts: [] });
      setHasMore(false);
      return;
    }
    if (refresh) {
      setResult({ status: 'loading' });
      setLoadingMore(false);
      setMoreError('');
    }
    try {
      const next = await listSocialPosts({
        city,
        userId,
        communityId,
        authorId,
        limit: 20,
      });
      if (generation.current !== request) return;
      setPosts(next);
      setHasMore(next.length === 20);
      setResult({ status: 'ready', posts: next });
    } catch {
      if (generation.current !== request) return;
      setResult({ status: 'error', message: 'We couldn’t load the feed. Try again.' });
    }
  }, [authorId, city, communityId, userId]);

  useScreenFocus(
    useCallback(() => {
      void load(true);
      return () => {
        generation.current++;
      };
    }, [load]),
  );

  const refresh = useCallback(() => load(true), [load]);

  async function loadMore() {
    if (loadingMore || !hasMore || !posts.length) return;
    const request = generation.current;
    const lastPost = posts[posts.length - 1];
    if (!lastPost) return;
    setLoadingMore(true);
    setMoreError('');
    const cursor = { createdAt: lastPost.created_at, id: lastPost.id };
    try {
      const next = await listSocialPosts({
        city,
        userId,
        communityId,
        authorId,
        cursor,
        limit: 20,
      });
      if (generation.current !== request) return;
      const existing = new Set(posts.map((post) => post.id));
      const merged = [...posts, ...next.filter((post) => !existing.has(post.id))];
      setHasMore(next.length === 20);
      setPosts(merged);
      setResult({ status: 'ready', posts: merged });
    } catch {
      if (generation.current === request) {
        setMoreError('We couldn’t load more posts. Try again.');
      }
    } finally {
      if (generation.current === request) setLoadingMore(false);
    }
  }

  async function toggleLike(postId: string) {
    const current = posts.find((post) => post.id === postId);
    if (!current) return;
    const liked = !current.liked_by_me;
    setActionError('');
    setPosts((items) =>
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
      await setPostLike(postId, userId, liked);
    } catch {
      setPosts((items) =>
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
      setActionError('Your reaction could not be saved. Try again.');
    }
  }

  async function removePost(postId: string) {
    const remaining = posts.filter((post) => post.id !== postId);
    setPosts(remaining);
    setResult((current) =>
      current.status === 'ready'
        ? { status: 'ready', posts: current.posts.filter((post) => post.id !== postId) }
        : current,
    );
  }

  return {
    result,
    posts,
    loadingMore,
    moreError,
    actionError,
    hasMore,
    refresh,
    loadMore,
    toggleLike,
    removePost,
  };
}
