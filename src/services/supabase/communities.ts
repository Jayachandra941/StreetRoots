import { getClient } from './client';

export type CommunityRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  city: string;
  is_open: boolean;
  created_at: string;
  updated_at: string;
};

export function normaliseCommunityCity(city: string): string {
  const cleaned = city.trim().replace(/\s+/g, ' ');
  return ['bangalore', 'bengaluru'].includes(cleaned.toLowerCase()) ? 'Bengaluru' : cleaned;
}

export async function listCommunities(city: string): Promise<CommunityRow[]> {
  const canonicalCity = normaliseCommunityCity(city);
  const { data, error } = await getClient()
    .from('communities')
    .select('*')
    .ilike('city', canonicalCity)
    .order('name')
    .limit(50);
  if (error) throw error;
  return data as CommunityRow[];
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getCommunity(communityId: string): Promise<CommunityRow | null> {
  if (!uuidPattern.test(communityId)) return null;
  const { data, error } = await getClient()
    .from('communities')
    .select('*')
    .eq('id', communityId)
    .maybeSingle();
  if (error) throw error;
  return data as CommunityRow | null;
}

export async function listMyMemberships(userId: string): Promise<string[]> {
  const { data, error } = await getClient()
    .from('community_members')
    .select('community_id')
    .eq('user_id', userId);
  if (error) throw error;
  return (data ?? []).map((item) => item.community_id);
}

export async function createCommunity(input: {
  ownerId: string;
  name: string;
  description: string;
  city: string;
  isOpen: boolean;
}) {
  const { data, error } = await getClient()
    .from('communities')
    .insert({
      owner_id: input.ownerId,
      name: input.name.trim(),
      description: input.description.trim(),
      city: normaliseCommunityCity(input.city),
      is_open: input.isOpen,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as CommunityRow;
}
export async function setMembership(communityId: string, userId: string, join: boolean) {
  const table = getClient().from('community_members');
  const member = { community_id: communityId, user_id: userId };
  const { error } = await (join ? table.insert(member) : table.delete().match(member));
  if (error) throw error;
}
