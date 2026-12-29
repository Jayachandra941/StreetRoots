import { getClient } from './client';

// Backend contract for future community features. Local demo follows stay separate.
export async function listCommunities(city: string) {
  const { data, error } = await getClient()
    .from('communities')
    .select('*')
    .eq('city', city)
    .order('name')
    .limit(50);
  if (error) throw error;
  return data;
}
export async function setMembership(communityId: string, userId: string, join: boolean) {
  const table = getClient().from('community_members');
  const member = { community_id: communityId, user_id: userId };
  const { error } = await (join ? table.insert(member) : table.delete().match(member));
  if (error) throw error;
}
