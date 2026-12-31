import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { Database, ProfileRow } from '@/types/database';
import { getClient } from './client';
import { normaliseCommunityCity } from './communities';

export type SocialProfile = Pick<ProfileRow, 'id' | 'full_name' | 'username' | 'avatar_base64'>;

// A visible post or comment can have an embedded profile hidden by its own RLS policy.
type WithAuthor = { author: SocialProfile | null };
type PostRow = Database['public']['Tables']['posts']['Row'] & WithAuthor;
export type SocialComment = Database['public']['Tables']['post_comments']['Row'] & WithAuthor;

export type SocialPost = PostRow & {
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  image_url?: string;
  before_image_url?: string;
};

const postSelection = '*,author:profiles!posts_author_id_fkey(id,full_name,username,avatar_base64)';

function base64ToBytes(base64: string) {
  const normalized = globalThis.atob ? globalThis.atob(base64) : '';
  const bytes = new Uint8Array(normalized.length);
  for (let index = 0; index < normalized.length; index++) bytes[index] = normalized.charCodeAt(index);
  return bytes;
}

async function signedImageUrl(path: string | null): Promise<string | undefined> {
  if (!path) return undefined;
  const { data, error } = await getClient().storage
    .from('streetroots-posts')
    .createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function preparePostImage(uri: string) {
  const context = ImageManipulator.manipulate(uri);
  try {
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.72,
        base64: true,
      });
      if (!saved.base64 || saved.base64.length > 700000) throw new Error('Image is too large');
      return base64ToBytes(saved.base64);
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

export async function listSocialPosts(input: {
  city?: string;
  cursor?: { createdAt: string; id: string };
  limit?: number;
  communityId?: string;
  authorId?: string;
  userId: string;
}) {
  const client = getClient();
  const limit = Math.min(input.limit ?? 20, 50);
  let query = client
    .from('posts')
    .select(postSelection)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (input.city?.trim()) query = query.eq('city', normaliseCommunityCity(input.city));
  if (input.communityId) query = query.eq('community_id', input.communityId);
  if (input.authorId) query = query.eq('author_id', input.authorId);
  if (input.cursor) {
    query = query.or(
      `created_at.lt.${input.cursor.createdAt},and(created_at.eq.${input.cursor.createdAt},id.lt.${input.cursor.id})`,
    );
  }
  const { data, error } = await query;
  if (error) throw error;

  return hydrateSocialPosts(data ?? [], input.userId);
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getSocialPost(postId: string, userId: string): Promise<SocialPost | null> {
  if (!uuidPattern.test(postId)) return null;
  const { data, error } = await getClient()
    .from('posts')
    .select(postSelection)
    .eq('id', postId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [post] = await hydrateSocialPosts([data], userId);
  return post ?? null;
}

async function hydrateSocialPosts(posts: PostRow[], userId: string): Promise<SocialPost[]> {
  const client = getClient();
  if (!posts.length) return [];
  const ids = posts.map((post) => post.id);
  const [likes, comments, mine] = await Promise.all([
    client.from('post_likes').select('post_id').in('post_id', ids),
    client.from('post_comments').select('post_id').in('post_id', ids),
    client.from('post_likes').select('post_id').in('post_id', ids).eq('user_id', userId),
  ]);
  if (likes.error) throw likes.error;
  if (comments.error) throw comments.error;
  if (mine.error) throw mine.error;
  const likeCount = new Map<string, number>();
  for (const row of likes.data ?? []) likeCount.set(row.post_id, (likeCount.get(row.post_id) ?? 0) + 1);
  const commentCount = new Map<string, number>();
  for (const row of comments.data ?? []) commentCount.set(row.post_id, (commentCount.get(row.post_id) ?? 0) + 1);
  const mineIds = new Set((mine.data ?? []).map((row) => row.post_id));

  return Promise.all(
    posts.map(async (post) => {
      const [imageUrl, beforeImageUrl] = await Promise.all([
        signedImageUrl(post.image_path),
        signedImageUrl(post.before_image_path),
      ]);
      return {
        ...post,
        like_count: likeCount.get(post.id) ?? 0,
        comment_count: commentCount.get(post.id) ?? 0,
        liked_by_me: mineIds.has(post.id),
        image_url: imageUrl,
        before_image_url: beforeImageUrl,
      };
    }),
  );
}

export async function createSocialPost(input: {
  category: SocialPost['category'];
  text: string;
  communityId?: string;
  beforeImageUri?: string;
  afterImageUri?: string;
}) {
  const client = getClient();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error('Sign in before publishing.');
  const userId = authData.user.id;
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('city,neighbourhood')
    .eq('id', userId)
    .single();
  if (profileError) throw profileError;
  const postId = crypto.randomUUID();
  const imagePath = input.afterImageUri ? `${userId}/${postId}.jpg` : null;
  const beforeImagePath = input.beforeImageUri ? `${userId}/${postId}-before.jpg` : null;
  const uploadedPaths: string[] = [];
  try {
    for (const image of [
      input.beforeImageUri && beforeImagePath
        ? { uri: input.beforeImageUri, path: beforeImagePath }
        : undefined,
      input.afterImageUri && imagePath
        ? { uri: input.afterImageUri, path: imagePath }
        : undefined,
    ]) {
      if (!image) continue;
      const bytes = await preparePostImage(image.uri);
      const uploaded = await client.storage
        .from('streetroots-posts')
        .upload(image.path, bytes, { contentType: 'image/jpeg', upsert: false });
      if (uploaded.error) throw uploaded.error;
      uploadedPaths.push(image.path);
    }
    const { error } = await client.from('posts').insert({
      id: postId,
      author_id: userId,
      community_id: input.communityId ?? null,
      city: normaliseCommunityCity(profile.city),
      neighbourhood: profile.neighbourhood,
      category: input.category,
      text: input.text.trim(),
      image_path: imagePath,
      before_image_path: beforeImagePath,
    });
    if (error) throw error;
  } catch (error) {
    if (uploadedPaths.length) {
      const { error: cleanupError } = await client.storage.from('streetroots-posts').remove(uploadedPaths);
      if (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Publishing failed and uploaded images could not be cleaned up.');
      }
    }
    throw error;
  }
  return postId;
}

export async function updateSocialPost(postId: string, text: string, category: SocialPost['category']) {
  const { error } = await getClient()
    .from('posts')
    .update({ text: text.trim(), category })
    .eq('id', postId);
  if (error) throw error;
}

export async function deleteSocialPost(postId: string) {
  const client = getClient();
  const { data, error: readError } = await client
    .from('posts')
    .select('image_path,before_image_path')
    .eq('id', postId)
    .maybeSingle();
  if (readError) throw readError;
  const { error } = await client.from('posts').delete().eq('id', postId);
  if (error) throw error;
  const imagePaths = [data?.image_path, data?.before_image_path].filter(
    (path): path is string => !!path,
  );
  if (imagePaths.length) {
    const { error: cleanupError } = await client.storage.from('streetroots-posts').remove(imagePaths);
    if (cleanupError) {
      throw new AggregateError(
        [cleanupError],
        'The post was deleted, but its photos could not be cleaned up.',
      );
    }
  }
}

export async function setPostLike(postId: string, userId: string, liked: boolean) {
  const client = getClient();
  const { error } = liked
    ? await client.from('post_likes').insert({ post_id: postId, user_id: userId })
    : await client.from('post_likes').delete().match({ post_id: postId, user_id: userId });
  if (error) throw error;
}

export async function listSocialComments(postId: string): Promise<SocialComment[]> {
  const { data, error } = await getClient()
    .from('post_comments')
    .select('*,author:profiles!post_comments_author_id_fkey(id,full_name,username,avatar_base64)')
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function createSocialComment(input: {
  postId: string;
  userId: string;
  text: string;
  parentId?: string;
}) {
  const { error } = await getClient().from('post_comments').insert({
    post_id: input.postId,
    parent_id: input.parentId ?? null,
    author_id: input.userId,
    text: input.text.trim(),
  });
  if (error) throw error;
}

export async function updateSocialComment(commentId: string, text: string) {
  const { error } = await getClient()
    .from('post_comments')
    .update({ text: text.trim() })
    .eq('id', commentId);
  if (error) throw error;
}

export async function deleteSocialComment(commentId: string) {
  const { error } = await getClient().from('post_comments').delete().eq('id', commentId);
  if (error) throw error;
}

export async function reportSocialPost(postId: string, userId: string, reason: string) {
  const { error } = await getClient().from('post_reports').insert({
    post_id: postId,
    reporter_id: userId,
    reason: reason.trim(),
  });
  if (error) throw error;
}
