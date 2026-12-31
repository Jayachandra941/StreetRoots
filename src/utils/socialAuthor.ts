import type { SocialProfile } from '../services/supabase/social';
import type { Member, Photo } from '../types/domain';

type Authored = { author_id: string; author: SocialProfile | null };

export function socialAuthor(
  { author_id, author }: Authored,
  fallbackAvatar: Photo = require('../../assets/brand/icon.png'),
): Member & { username: string | null } {
  const profile = author?.id === author_id ? author : null;
  return {
    id: author_id,
    name: profile?.full_name.trim() || 'StreetRoots member',
    username: profile?.username.trim() || null,
    avatar: profile?.avatar_base64
      ? { uri: 'data:image/jpeg;base64,' + profile.avatar_base64 }
      : fallbackAvatar,
  };
}
