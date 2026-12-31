import { getClient } from './client';
import { normaliseCommunityCity } from './communities';

export type PersonalImpact = {
  posts: number;
  cleanup_posts: number;
  planting_posts: number;
  recycling_posts: number;
  gardening_posts: number;
  comments: number;
  likes_received: number;
  communities_joined: number;
  communities_owned: number;
  events_attended: number;
  events_organized: number;
};

export type AreaImpact = {
  city: string;
  neighbourhood: string;
  posts: number;
  cleanup_posts: number;
  planting_posts: number;
  recycling_posts: number;
  gardening_posts: number;
  active_contributors: number;
  upcoming_events: number;
  completed_events: number;
};

export type ImpactStats = {
  personal: PersonalImpact;
  area: AreaImpact;
};

export type CommunityStats = {
  members: number;
  posts: number;
  announcements: number;
  upcoming_events: number;
  past_events: number;
};

export async function getImpactStats(city?: string, neighbourhood?: string): Promise<ImpactStats> {
  const { data, error } = await getClient().rpc('streetroots_impact_stats', {
    p_city: city ? normaliseCommunityCity(city) : null,
    p_neighbourhood: neighbourhood?.trim() ?? null,
  });
  if (error) throw error;
  return data as ImpactStats;
}

export async function getCommunityStats(communityId: string): Promise<CommunityStats> {
  const { data, error } = await getClient().rpc('streetroots_community_stats', {
    p_community_id: communityId,
  });
  if (error) throw error;
  return data as CommunityStats;
}
