import { normaliseDetails, type Details } from '@/features/onboarding/model';
import type { Account } from '@/types/database';
import { getClient } from './client';

export async function getAccount(id: string): Promise<Account | null> {
  const { data, error } = await getClient()
    .from('profiles')
    .select('*,user_interests(interest)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveAccount(id: string, input: Details) {
  const profile = normaliseDetails(input);
  const { error } = await getClient().rpc('complete_onboarding', {
    p_user_id: id,
    p_full_name: profile.fullName,
    p_username: profile.username,
    p_avatar_base64: profile.avatar,
    p_bio: profile.bio,
    p_state: profile.state,
    p_city: profile.city,
    p_neighbourhood: profile.neighbourhood,
    p_interests: profile.interests,
  });
  if (error) throw error;
}

export async function updateProfile(id: string, input: Details) {
  const profile = normaliseDetails(input);
  const { error } = await getClient().rpc('update_profile', {
    p_user_id: id,
    p_full_name: profile.fullName,
    p_username: profile.username,
    p_avatar_base64: profile.avatar,
    p_bio: profile.bio,
    p_state: profile.state,
    p_city: profile.city,
    p_neighbourhood: profile.neighbourhood,
    p_interests: profile.interests,
  });
  if (error) throw error;
}

export async function setMessageDiscoverability(id: string, discoverable: boolean) {
  const { data, error } = await getClient()
    .from('profiles')
    .update({ message_discoverable: discoverable })
    .eq('id', id)
    .select('message_discoverable')
    .single();
  if (error) throw error;
  if (data.message_discoverable !== discoverable) {
    throw new Error('The message discovery preference could not be confirmed.');
  }
}
