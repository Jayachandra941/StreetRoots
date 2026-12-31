import { getClient } from './client';
import { normaliseCommunityCity, type CommunityRow } from './communities';
import type { SocialPost } from './social';
import type { Category } from '@/types/domain';

export type ExploreSort = 'recent' | 'relevant' | 'trending';

export type ExploreCommunity = CommunityRow & { member_count: number };

export type DiscoverablePerson = {
  user_id: string;
  full_name: string;
  username: string;
  avatar_base64: string | null;
  city: string;
};

export type ExplorePostResult = SocialPost & {
  saved_by_me: boolean;
  engagement_score: number;
};

async function signedPostUrls(paths: string[]) {
  const unique = [...new Set(paths)];
  const map = new Map<string, string>();
  if (!unique.length) return map;
  const { data, error } = await getClient().storage
    .from('streetroots-posts')
    .createSignedUrls(unique, 3600);
  if (error) return map;
  for (const item of data ?? []) {
    if (!item.error && item.path && item.signedUrl) map.set(item.path, item.signedUrl);
  }
  return map;
}

export async function explorePosts(input: {
  city?: string;
  neighbourhood?: string;
  query?: string;
  category?: Category;
  sort?: ExploreSort;
  interestOnly?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ items: ExplorePostResult[]; hasMore: boolean }> {
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 40);
  const { data, error } = await getClient().rpc('streetroots_explore_posts', {
    p_city: input.city ? normaliseCommunityCity(input.city) : null,
    p_neighbourhood: (input.neighbourhood ?? '').trim(),
    p_query: (input.query ?? '').trim(),
    p_category: input.category ?? null,
    p_sort: input.sort ?? 'recent',
    p_interest_only: input.interestOnly ?? false,
    p_limit: limit + 1,
    p_offset: input.offset ?? 0,
  });
  if (error) throw error;
  const rows = (data ?? []) as {
    id: string;
    author_id: string;
    author_full_name: string | null;
    author_username: string | null;
    author_avatar_base64: string | null;
    community_id: string | null;
    city: string;
    neighbourhood: string;
    category: Category;
    text: string;
    image_path: string | null;
    before_image_path: string | null;
    created_at: string;
    updated_at: string;
    like_count: number;
    comment_count: number;
    liked_by_me: boolean;
    saved_by_me: boolean;
    engagement_score: number;
  }[];
  const hasMore = rows.length > limit;
  const sliced = rows.slice(0, limit);
  const paths = sliced.flatMap((row) =>
    [row.image_path, row.before_image_path].filter((p): p is string => !!p),
  );
  const urls = await signedPostUrls(paths);
  return {
    hasMore,
    items: sliced.map((row) => ({
      ...row,
      author:
        row.author_full_name && row.author_username
          ? {
              id: row.author_id,
              full_name: row.author_full_name,
              username: row.author_username,
              avatar_base64: row.author_avatar_base64,
            }
          : null,
      like_count: Number(row.like_count),
      comment_count: Number(row.comment_count),
      engagement_score: Number(row.engagement_score),
      image_url: row.image_path ? urls.get(row.image_path) : undefined,
      before_image_url: row.before_image_path ? urls.get(row.before_image_path) : undefined,
    })),
  };
}

export async function searchCommunitiesServer(input: {
  city?: string;
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: ExploreCommunity[]; hasMore: boolean }> {
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 40);
  const { data, error } = await getClient().rpc('streetroots_search_communities', {
    p_city: input.city ? normaliseCommunityCity(input.city) : null,
    p_query: (input.query ?? '').trim(),
    p_limit: limit + 1,
    p_offset: input.offset ?? 0,
  });
  if (error) throw error;
  const rows = (data ?? []) as ExploreCommunity[];
  return {
    hasMore: rows.length > limit,
    items: rows.slice(0, limit).map((row) => ({
      ...row,
      member_count: Number(row.member_count),
    })),
  };
}

export async function discoverPeople(input: {
  city?: string;
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: DiscoverablePerson[]; hasMore: boolean }> {
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 40);
  const { data, error } = await getClient().rpc('streetroots_discover_people', {
    p_city: input.city ? normaliseCommunityCity(input.city) : null,
    p_query: (input.query ?? '').trim(),
    p_limit: limit + 1,
    p_offset: input.offset ?? 0,
  });
  if (error) throw error;
  const rows = (data ?? []) as DiscoverablePerson[];
  return {
    hasMore: rows.length > limit,
    items: rows.slice(0, limit),
  };
}
