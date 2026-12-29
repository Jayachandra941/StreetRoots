import type { Interest } from '../features/onboarding/model';

type Timestamps = { created_at: string; updated_at: string };
type Table<Row, Insert, Update = never, Relationships extends unknown[] = []> = {
  Row: Row & Timestamps;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};
type Relation<Name extends string, Column extends string, Target extends string> = {
  foreignKeyName: Name;
  columns: [Column];
  isOneToOne: false;
  referencedRelation: Target;
  referencedColumns: ['id'];
};
type ProfileFields = {
  full_name: string;
  username: string;
  bio: string;
  avatar_base64: string | null;
  state: string;
  city: string;
  neighbourhood: string;
};
type CommunityFields = { name: string; description: string; city: string; is_open: boolean };
type Membership = { community_id: string; user_id: string };
type Preference = { user_id: string; interest: Interest };
export type ProfileRow = ProfileFields & { id: string; onboarded_at: string } & Timestamps;
export type Account = ProfileRow & { user_interests: Pick<Preference, 'interest'>[] };

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, ProfileFields & { id: string }, Partial<ProfileFields>>;
      user_interests: Table<
        Preference,
        Preference,
        never,
        [Relation<'user_interests_user_id_fkey', 'user_id', 'profiles'>]
      >;
      communities: Table<
        CommunityFields & { id: string; owner_id: string },
        Pick<CommunityFields, 'name' | 'city'> & Partial<CommunityFields> & { owner_id: string },
        Partial<CommunityFields>,
        [Relation<'communities_owner_id_fkey', 'owner_id', 'profiles'>]
      >;
      community_members: Table<
        Membership,
        Membership,
        never,
        [
          Relation<'community_members_community_id_fkey', 'community_id', 'communities'>,
          Relation<'community_members_user_id_fkey', 'user_id', 'profiles'>,
        ]
      >;
    };
    Views: Record<never, never>;
    Functions: {
      complete_onboarding: {
        Args: { [K in keyof ProfileFields as `p_${K}`]: ProfileFields[K] } & {
          p_user_id: string;
          p_interests: Interest[];
        };
        Returns: undefined;
      };
    };
  };
};
