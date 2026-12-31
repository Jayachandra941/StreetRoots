import { useCallback, useEffect, useState } from 'react';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { RefreshCw } from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';
import { Notice, Page } from '@/components/layout';
import { Button, Chip, Copy, IconButton, SearchField } from '@/components/ui';
import { useAuth } from '@/state/AuthProvider';
import { canModerate } from '@/state/access';
import { loadOverview, loadRows, moderate } from '@/services/supabase/moderation';
import { colors } from '@/theme/tokens.json';
import type { Action, Directory, Overview, Section } from '@/types/moderation';
import { HistoryItem, labels, OverviewPanel } from './OverviewPanel';
import { AccountCard, CaseCard, GroupCard, type Decision } from './Records';
import { ReasonDialog } from './ReasonDialog';

type Tab = 'overview' | Section;
const tabs: Tab[] = ['overview', 'reports', 'users', 'communities', 'history'];
const filters: Record<Tab, string[]> = {
  overview: [],
  reports: ['pending', 'resolved', 'dismissed', 'all'],
  users: ['all', 'active', 'suspended', 'banned', 'admin', 'moderator', 'user'],
  communities: ['all', 'active', 'suspended'],
  history: [],
};
const search: Record<Section, string> = {
  reports: 'Search reason, type or ID',
  users: 'Search name, username or ID',
  communities: 'Search name or ID',
  history: 'Search action, actor or ID',
};
const descriptions: Record<Action, string> = {
  warn: 'This replaces the warning on their profile. The person will see your reason.',
  suspend:
    'This blocks app access until an administrator reactivates the account. The person will see your reason.',
  ban: 'This blocks app access indefinitely. The person will see your reason.',
  reactivate: 'This restores app access and clears the current notice.',
  pause: 'This hides the community and stops membership changes, posts and announcements.',
  restore: 'The original membership and privacy settings will apply again.',
  dismiss: 'Close the report without taking action. This decision is final.',
  resolve: 'Close the report and record the action you took. Content stays in place.',
  remove:
    'Permanently delete the reported content and resolve this report. Removing a post also deletes its comments and likes.',
};
type Results =
  { overview: Overview; history: Directory['history'][] } | { rows: Directory[Section][] };

function ResultsPane({
  tab,
  admin,
  query,
  filter,
  page,
  setPage,
  navigate,
  decide,
  refresh,
}: {
  tab: Tab;
  admin: boolean;
  query: string;
  filter: string;
  page: number;
  setPage: (page: number) => void;
  navigate: (section: Tab, query?: string) => void;
  decide: (next: Decision) => void;
  refresh: () => void;
}) {
  const [result, setResult] = useState<Results>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let valid = true;
    async function load() {
      try {
        if (tab === 'overview') {
          const [overview, history] = await Promise.all([loadOverview(), loadRows('history')]);
          if (valid) setResult({ overview, history });
        } else {
          const rows = await loadRows(tab, query, filter, page);
          if (valid) setResult({ rows });
        }
      } catch {
        if (valid) setError(true);
      }
    }
    const handle = setTimeout(() => void load(), query ? 300 : 0);
    return () => {
      valid = false;
      clearTimeout(handle);
    };
  }, [tab, query, filter, page]);
  if (error)
    return (
      <Notice
        title="Couldn’t load this section"
        message="Check your connection and staff access."
        action={{ label: 'Try again', onPress: refresh }}
      />
    );
  if (!result)
    return (
      <ActivityIndicator
        accessibilityLabel="Loading moderation data"
        size="large"
        color={colors.forest}
      />
    );
  if ('overview' in result)
    return <OverviewPanel data={result.overview} history={result.history} onOpen={navigate} />;
  const visible = result.rows.slice(0, 20);
  return (
    <>
      {!visible.length && (
        <Notice
          title={'No ' + tab + ' found'}
          message={
            query || filter !== 'all'
              ? 'Try a different filter or search.'
              : 'There’s nothing to display here yet.'
          }
        />
      )}
      {visible.map((row) => {
        if ('username' in row)
          return <AccountCard key={row.id} item={row} {...{ admin, navigate, decide }} />;
        if ('is_open' in row)
          return <GroupCard key={row.id} item={row} {...{ admin, navigate, decide }} />;
        if ('action' in row) return <HistoryItem key={row.id} item={row} />;
        return <CaseCard key={row.id} item={row} {...{ navigate, decide }} />;
      })}
      {(page > 0 || result.rows.length > 20) && (
        <View className="gap-2">
          <Copy variant="small" tone="muted">
            Page {page + 1}
          </Copy>
          {page > 0 && <Button secondary label="Previous page" onPress={() => setPage(page - 1)} />}
          {result.rows.length > 20 && (
            <Button secondary label="Next page" onPress={() => setPage(page + 1)} />
          )}
        </View>
      )}
    </>
  );
}

function Console({ admin }: { admin: boolean }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [decision, setDecision] = useState<Decision>();
  const [feedback, setFeedback] = useState('');
  const [focused, setFocused] = useState(true);
  useScreenFocus(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        setDecision(undefined);
      };
    }, []),
  );
  function refresh() {
    setRevision((prev) => prev + 1);
  }
  function navigate(next: Tab, term = '') {
    setTab(next);
    setQuery(term);
    setFilter(filters[next][0] ?? 'all');
    setPage(0);
    setFeedback('');
    refresh();
  }
  async function confirm(reason: string) {
    if (!decision) return;
    await moderate(decision.action, decision.id, reason, decision.review);
    setDecision(undefined);
    setFeedback(labels[decision.action] + ' recorded in history.');
    refresh();
  }
  return (
    <Page
      key={tab + '-' + page + '-' + revision}
      title="Moderation"
      detail
      right={
        <IconButton
          label="Refresh dashboard"
          icon={RefreshCw}
          onPress={() => {
            setFeedback('');
            refresh();
          }}
        />
      }
    >
      <View className="gap-2">
        <Copy variant="caption" tone="forest">
          {admin ? 'ADMINISTRATOR' : 'MODERATOR'} WORKSPACE
        </Copy>
        <View className="flex-row flex-wrap gap-x-2">
          {tabs.map((item) => (
            <Chip
              key={item}
              selected={tab === item}
              label={item.charAt(0).toUpperCase() + item.slice(1)}
              onPress={() => navigate(item)}
            />
          ))}
        </View>
      </View>
      {!!feedback && (
        <Copy accessibilityLiveRegion="polite" tone="forest">
          {feedback}
        </Copy>
      )}
      {tab !== 'overview' && (
        <View className="gap-2">
          <SearchField
            value={query}
            onChange={(text) => {
              setQuery(text);
              setPage(0);
              setFeedback('');
            }}
            placeholder={search[tab]}
          />
          {filters[tab].length > 0 && (
            <View className="flex-row flex-wrap gap-x-1">
              {filters[tab].map((item) => (
                <Chip
                  key={item}
                  selected={filter === item}
                  label={item.charAt(0).toUpperCase() + item.slice(1)}
                  onPress={() => {
                    setFilter(item);
                    setPage(0);
                    setFeedback('');
                  }}
                />
              ))}
            </View>
          )}
        </View>
      )}
      {focused && (
        <ResultsPane
          key={JSON.stringify([tab, query, page, filter, revision])}
          decide={setDecision}
          {...{ tab, admin, query, filter, page, setPage, navigate, refresh }}
        />
      )}
      {decision && (
        <ReasonDialog
          title={labels[decision.action] + ' · ' + decision.subject}
          label={'Confirm ' + labels[decision.action].toLowerCase()}
          onClose={() => setDecision(undefined)}
          description={descriptions[decision.action] + ' Your reason is recorded in the audit log.'}
          destructive={['suspend', 'remove', 'pause', 'ban'].includes(decision.action)}
          onSubmit={confirm}
        />
      )}
    </Page>
  );
}

export function ModerationScreen() {
  const { access } = useAuth();
  if (!canModerate(access) || access.stage !== 'ready') return null;
  return (
    <Console
      key={access.id + access.moderation?.role}
      admin={access.moderation?.role === 'admin'}
    />
  );
}
