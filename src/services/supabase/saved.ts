import { getClient } from './client';
import { getSocialPost, type SocialPost } from './social';

export async function listSavedPostIds(userId: string): Promise<string[]> {
  const { data, error } = await getClient()
    .from('saved_posts')
    .select('post_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => row.post_id);
}

export async function setPostSaved(userId: string, postId: string, save: boolean): Promise<void> {
  const table = getClient().from('saved_posts');
  const { error } = save
    ? await table.upsert(
        { user_id: userId, post_id: postId },
        { onConflict: 'user_id,post_id', ignoreDuplicates: true },
      )
    : await table.delete().match({ user_id: userId, post_id: postId });
  if (error) throw error;
}

export async function listSavedPosts(userId: string, limit = 50): Promise<SocialPost[]> {
  const { data, error } = await getClient()
    .from('saved_posts')
    .select('post_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const ids = (data ?? []).map((row) => row.post_id);
  const resolved = await Promise.all(
    ids.map((id) => getSocialPost(id, userId).catch(() => null)),
  );
  // Gracefully omit deleted or no-longer-accessible posts.
  return resolved.filter((item): item is SocialPost => item !== null);
}
