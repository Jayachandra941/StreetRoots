import type {
  Action,
  Directory,
  ModerationFunctions,
  ReportKind,
  ReportRow,
  Section,
} from '@/types/moderation';
import { getClient } from './client';

export async function getModerationAccess(id: string) {
  const { data, error } = await getClient().rpc('moderation_self');
  // During the staged rollout a Phase 5 database has no staff capability.
  if (error?.code === 'PGRST202') return null;
  if (error || !data || data.id !== id) throw error ?? new Error('Account changed');
  return data;
}

export async function loadOverview() {
  const { data, error } = await getClient().rpc('moderation_dashboard');
  if (error) throw error;
  return data;
}

export async function loadRows<S extends Section>(
  section: S,
  query = '',
  filter = 'all',
  page = 0,
) {
  const args: ModerationFunctions['moderation_list']['Args'] = {
    p_section: section,
    p_query: query.trim().slice(0, 100),
    p_filter: filter,
    p_page: page,
  };
  const { data, error } = await getClient().rpc('moderation_list', args);
  if (error) throw error;
  // Each SQL branch returns the fields of exactly one directory.
  return data as Directory[S][];
}

export async function openEvidence(item: ReportRow) {
  const client = getClient();
  const { data, error } = await client.rpc('moderation_evidence', { p_case: item.id });
  if (error) throw error;
  const bucket = item.kind === 'message' ? 'streetroots-messages' : 'streetroots-posts';
  async function sign(path: string | null) {
    if (!path) return null;
    const { data, error } = await client.storage.from(bucket).createSignedUrl(path, 60);
    if (error) throw error;
    return data.signedUrl;
  }
  const [before, image] = await Promise.all([sign(data.before), sign(data.image)]);
  return { review_id: data.review_id, body: data.body, before, image };
}

export async function moderate(action: Action, id: string, reason: string, review?: string) {
  const { error } = await getClient().rpc('moderation_action', {
    p_action: action,
    p_review: review ?? null,
    p_id: id,
    p_reason: reason.trim(),
  });
  if (error) throw error;
}

export async function reportContent(kind: ReportKind, id: string, reason: string) {
  const { error } = await getClient().rpc('report_content', {
    p_kind: kind,
    p_id: id,
    p_reason: reason.trim(),
  });
  if (error) throw error;
}
