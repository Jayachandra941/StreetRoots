import type { Interest } from '../features/onboarding/model';
import type { ModerationFunctions } from './moderation';

type Timestamps = { created_at: string; updated_at: string };
type Table<Row, Insert, Update = never, Relationships extends unknown[] = []> = {
  Row: Row & Timestamps;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};
type PlainTable<Row, Insert, Update = never> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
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
type PostFields = {
  community_id: string | null;
  city: string;
  neighbourhood: string;
  category: 'Cleanup' | 'Planting' | 'Recycling' | 'Gardening';
  text: string;
  image_path: string | null;
  before_image_path: string | null;
};
type Like = { post_id: string; user_id: string };
type CommentFields = { post_id: string; parent_id: string | null; author_id: string; text: string };
type ReportFields = { post_id: string; reporter_id: string; reason: string };
type ConversationFields = {
  id: string;
  user_low_id: string;
  user_high_id: string;
  created_by: string;
  created_at: string;
};
type MessageFields = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string | null;
  image_path: string | null;
  created_at: string;
};
type NotificationType =
  | 'post_like'
  | 'post_comment'
  | 'comment_reply'
  | 'direct_message'
  | 'community_join'
  | 'community_leave'
  | 'community_announcement'
  | 'event_created'
  | 'event_join'
  | 'event_updated'
  | 'event_cancelled';
type ConversationListRow = {
  conversation_id: string;
  other_user_id: string;
  other_full_name: string;
  other_username: string;
  other_avatar_base64: string | null;
  latest_message_id: string | null;
  latest_body: string | null;
  latest_image_path: string | null;
  latest_sender_id: string | null;
  latest_at: string | null;
  unread_count: number;
  other_read_at: string | null;
  blocked_by_me: boolean;
  blocked_me: boolean;
  created_at: string;
};
type NotificationListRow = {
  notification_id: string;
  notification_type: NotificationType;
  actor_id: string;
  actor_full_name: string;
  actor_username: string;
  actor_avatar_base64: string | null;
  community_name: string | null;
  event_title: string | null;
  post_id: string | null;
  comment_id: string | null;
  conversation_id: string | null;
  community_id: string | null;
  announcement_id: string | null;
  event_id: string | null;
  created_at: string;
  read_at: string | null;
};
type NotificationFields = {
  id: string;
  recipient_id: string;
  actor_id: string;
  type: NotificationType;
  source_id: string;
  post_id: string | null;
  comment_id: string | null;
  conversation_id: string | null;
  community_id: string | null;
  announcement_id: string | null;
  event_id: string | null;
  created_at: string;
  read_at: string | null;
};
export type ProfileRow = ProfileFields & {
  id: string;
  onboarded_at: string;
  message_discoverable: boolean;
} & Timestamps;
export type Account = ProfileRow & { user_interests: Pick<Preference, 'interest'>[] };

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        ProfileRow,
        ProfileFields & { id: string },
        Partial<ProfileFields & { message_discoverable: boolean }>
      >;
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
      posts: Table<
        PostFields & { id: string; author_id: string },
        PostFields & { id?: string; author_id: string },
        Partial<Pick<PostFields, 'community_id' | 'category' | 'text' | 'image_path' | 'before_image_path'>>,
        [Relation<'posts_author_id_fkey', 'author_id', 'profiles'>]
      >;
      post_likes: Table<Like, Like, never>;
      post_comments: Table<
        CommentFields & { id: string },
        CommentFields,
        Partial<Pick<CommentFields, 'text'>>,
        [Relation<'post_comments_author_id_fkey', 'author_id', 'profiles'>]
      >;
      post_reports: Table<
        ReportFields & { id: string; status: 'open' | 'reviewed' | 'dismissed' },
        ReportFields,
        never
      >;
      conversations: PlainTable<
        ConversationFields,
        Pick<ConversationFields, 'user_low_id' | 'user_high_id' | 'created_by'>
      >;
      user_blocks: PlainTable<
        { blocker_id: string; blocked_id: string; created_at: string },
        { blocker_id: string; blocked_id: string }
      >;
      messages: PlainTable<
        MessageFields,
        Pick<MessageFields, 'id' | 'conversation_id' | 'body' | 'image_path'>
      >;
      conversation_reads: PlainTable<
        { conversation_id: string; user_id: string; read_at: string },
        { conversation_id: string; user_id: string; read_at?: string }
      >;
      direct_message_reports: PlainTable<
        {
          id: string;
          conversation_id: string;
          reporter_id: string;
          reported_user_id: string;
          reason: string;
          created_at: string;
        },
        Pick<
          {
            conversation_id: string;
            reporter_id: string;
            reported_user_id: string;
            reason: string;
          },
          'conversation_id' | 'reporter_id' | 'reported_user_id' | 'reason'
        >
      >;
      community_announcements: PlainTable<
        {
          id: string;
          community_id: string;
          author_id: string;
          body: string;
          created_at: string;
        },
        { community_id: string; body: string }
      >;
      notifications: PlainTable<NotificationFields, never>;
      events: Table<
        {
          id: string;
          organizer_id: string;
          community_id: string | null;
          title: string;
          description: string;
          category: 'Cleanup' | 'Planting' | 'Recycling' | 'Gardening';
          city: string;
          neighbourhood: string;
          location_label: string;
          starts_at: string;
          ends_at: string;
          capacity: number | null;
          status: 'scheduled' | 'cancelled';
        },
        {
          organizer_id: string;
          community_id?: string | null;
          title: string;
          description: string;
          category: 'Cleanup' | 'Planting' | 'Recycling' | 'Gardening';
          city: string;
          neighbourhood: string;
          location_label: string;
          starts_at: string;
          ends_at: string;
          capacity?: number | null;
        },
        Partial<{
          title: string;
          description: string;
          category: 'Cleanup' | 'Planting' | 'Recycling' | 'Gardening';
          neighbourhood: string;
          location_label: string;
          starts_at: string;
          ends_at: string;
          capacity: number | null;
          status: 'scheduled' | 'cancelled';
        }>
      >;
      event_participants: PlainTable<
        { event_id: string; user_id: string; created_at: string },
        never
      >;
      saved_posts: PlainTable<
        { user_id: string; post_id: string; created_at: string },
        { user_id: string; post_id: string }
      >;
      notification_preferences: PlainTable<
        {
          user_id: string;
          likes: boolean;
          comments: boolean;
          messages: boolean;
          communities: boolean;
          events: boolean;
          push_enabled: boolean;
          updated_at: string;
        },
        {
          user_id: string;
          likes?: boolean;
          comments?: boolean;
          messages?: boolean;
          communities?: boolean;
          events?: boolean;
          push_enabled?: boolean;
        },
        Partial<{
          likes: boolean;
          comments: boolean;
          messages: boolean;
          communities: boolean;
          events: boolean;
          push_enabled: boolean;
        }>
      >;
      push_tokens: Table<
        {
          id: string;
          user_id: string;
          expo_push_token: string;
          platform: 'ios' | 'android' | 'web';
          device_name: string | null;
        },
        {
          user_id: string;
          expo_push_token: string;
          platform: 'ios' | 'android' | 'web';
          device_name?: string | null;
        }
      >;
    };
    Views: Record<never, never>;
    Functions: ModerationFunctions & {
      complete_onboarding: {
        Args: { [K in keyof ProfileFields as `p_${K}`]: ProfileFields[K] } & {
          p_user_id: string;
          p_interests: Interest[];
        };
        Returns: undefined;
      };
      update_profile: {
        Args: { [K in keyof ProfileFields as `p_${K}`]: ProfileFields[K] } & {
          p_user_id: string;
          p_interests: Interest[];
        };
        Returns: undefined;
      };
      streetroots_join_event: {
        Args: { p_event_id: string };
        Returns: number;
      };
      streetroots_leave_event: {
        Args: { p_event_id: string };
        Returns: number;
      };
      streetroots_get_event: {
        Args: { p_event_id: string };
        Returns: {
          id: string;
          organizer_id: string;
          organizer_name: string;
          organizer_username: string | null;
          organizer_avatar_base64: string | null;
          community_id: string | null;
          community_name: string | null;
          title: string;
          description: string;
          category: 'Cleanup' | 'Planting' | 'Recycling' | 'Gardening';
          city: string;
          neighbourhood: string;
          location_label: string;
          starts_at: string;
          ends_at: string;
          capacity: number | null;
          status: 'scheduled' | 'cancelled';
          participant_count: number;
          joined_by_me: boolean;
          created_at: string;
        }[];
      };
      streetroots_list_events: {
        Args: {
          p_city?: string | null;
          p_scope?: string;
          p_category?: string | null;
          p_query?: string;
          p_community_id?: string | null;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          id: string;
          organizer_id: string;
          organizer_name: string;
          organizer_username: string | null;
          organizer_avatar_base64: string | null;
          community_id: string | null;
          community_name: string | null;
          title: string;
          description: string;
          category: 'Cleanup' | 'Planting' | 'Recycling' | 'Gardening';
          city: string;
          neighbourhood: string;
          location_label: string;
          starts_at: string;
          ends_at: string;
          capacity: number | null;
          status: 'scheduled' | 'cancelled';
          participant_count: number;
          joined_by_me: boolean;
          created_at: string;
        }[];
      };
      streetroots_impact_stats: {
        Args: { p_city?: string | null; p_neighbourhood?: string | null };
        Returns: Record<string, unknown>;
      };
      streetroots_community_stats: {
        Args: { p_community_id: string };
        Returns: Record<string, unknown>;
      };
      streetroots_explore_posts: {
        Args: {
          p_city?: string | null;
          p_neighbourhood?: string;
          p_query?: string;
          p_category?: string | null;
          p_sort?: string;
          p_interest_only?: boolean;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: Record<string, unknown>[];
      };
      streetroots_search_communities: {
        Args: {
          p_city?: string | null;
          p_query?: string;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: Record<string, unknown>[];
      };
      streetroots_discover_people: {
        Args: {
          p_city?: string | null;
          p_query?: string;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          user_id: string;
          full_name: string;
          username: string;
          avatar_base64: string | null;
          city: string;
        }[];
      };
      streetroots_register_push_token: {
        Args: {
          p_token: string;
          p_platform: 'ios' | 'android' | 'web';
          p_device_name?: string | null;
        };
        Returns: undefined;
      };
      streetroots_unregister_push_token: {
        Args: { p_token: string };
        Returns: undefined;
      };
      streetroots_create_direct_conversation: {
        Args: { p_other_user_id: string };
        Returns: string;
      };
      streetroots_search_message_recipients: {
        Args: { p_query: string };
        Returns: {
          user_id: string;
          full_name: string;
          username: string;
          avatar_base64: string | null;
        }[];
      };
      streetroots_list_my_conversations: {
        Args: Record<never, never>;
        Returns: ConversationListRow[];
      };
      streetroots_mark_conversation_read: {
        Args: { p_conversation_id: string };
        Returns: undefined;
      };
      streetroots_list_my_notifications: {
        Args: { p_limit?: number };
        Returns: NotificationListRow[];
      };
      streetroots_unread_notification_count: {
        Args: Record<never, never>;
        Returns: number;
      };
      streetroots_unread_message_count: {
        Args: Record<never, never>;
        Returns: number;
      };
      streetroots_mark_notification_read: {
        Args: { p_notification_id: string };
        Returns: undefined;
      };
      streetroots_mark_all_notifications_read: {
        Args: Record<never, never>;
        Returns: undefined;
      };
    };
  };
};
