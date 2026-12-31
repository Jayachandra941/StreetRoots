export type Role = 'user' | 'admin' | 'moderator';
export type AccountStatus = 'active' | 'suspended' | 'banned';
export type ModerationAccess = {
  id: string;
  role: Role;
  status: AccountStatus;
  notice: string | null;
};

export type Overview = {
  users: number;
  active_users: number;
  communities: number;
  active_communities: number;
  posts: number;
  comments: number;
  messages: number;
  pending: number;
  resolved: number;
  dismissed: number;
  days: { date: string; growth: number; engagement: number }[];
};
type Row = { id: string; created_at: string };
export type AccountRow = Row & {
  username: string | null;
  full_name: string | null;
  verified: boolean;
  last_sign_in_at: string | null;
  role: Role;
  status: AccountStatus;
  warnings: number;
};
export type GroupRow = Row & {
  name: string | null;
  city: string | null;
  is_open: boolean;
  can_manage: boolean;
  pending: number;
  status: 'active' | 'suspended';
};
export type ReportKind = 'message' | 'community' | 'comment';
export type ReportRow = Row & {
  kind: ReportKind | 'person' | 'post';
  reason: string;
  status: 'pending' | 'resolved' | 'dismissed';
  author_id: string | null;
  community_id: string | null;
  closed_at: string | null;
  reviewable: boolean;
  conflict: boolean;
};
export type Action =
  | 'warn'
  | 'suspend'
  | 'ban'
  | 'reactivate'
  | 'pause'
  | 'restore'
  | 'resolve'
  | 'dismiss'
  | 'remove';
export type AuditRow = Row & {
  actor: string | null;
  actor_id: string | null;
  kind: string;
  action: Action | 'review' | 'role';
  reason: string;
  target_id: string;
  case_id: string | null;
};
export type Directory = {
  users: AccountRow;
  communities: GroupRow;
  reports: ReportRow;
  history: AuditRow;
};
export type Section = keyof Directory;
export type Evidence = {
  review_id: string;
  body: string | null;
  image: string | null;
  before: string | null;
};
export type ModerationFunctions = {
  moderation_self: { Args: Record<never, never>; Returns: ModerationAccess };
  moderation_dashboard: { Args: Record<never, never>; Returns: Overview };
  moderation_list: {
    Args: { p_section: Section; p_query: string; p_filter: string; p_page: number };
    Returns: Directory[Section][];
  };
  moderation_evidence: { Args: { p_case: string }; Returns: Evidence };
  moderation_action: {
    Args: { p_action: Action; p_id: string; p_reason: string; p_review: string | null };
    Returns: undefined;
  };
  report_content: {
    Args: { p_kind: ReportKind; p_id: string; p_reason: string };
    Returns: undefined;
  };
};
