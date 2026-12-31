import { useEffect, useState, type PropsWithChildren } from 'react';
import { Image, View } from 'react-native';
import { Button, Copy } from '@/components/ui';
import { openEvidence } from '@/services/supabase/moderation';
import type {
  AccountRow,
  Action,
  Evidence,
  GroupRow,
  ReportRow,
  Section,
} from '@/types/moderation';
import { date, labels } from './OverviewPanel';

export type Decision = { action: Action; id: string; subject: string; review?: string };
type Controls = {
  decide: (next: Decision) => void;
  navigate: (section: Section, query: string) => void;
};

function RecordCard({
  caption,
  title,
  children,
}: { caption: string; title: string } & PropsWithChildren) {
  return (
    <View className="gap-3 rounded-card bg-white p-4">
      <View className="gap-1">
        <Copy variant="caption" tone="forest">
          {caption}
        </Copy>
        <Copy variant="heading">{title}</Copy>
      </View>
      {children}
    </View>
  );
}

function Choices({
  actions,
  subject,
  id,
  decide,
}: {
  actions: Action[];
  subject: string;
  id: string;
  decide: Controls['decide'];
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {actions.map((action) => (
        <View key={action} style={{ flexGrow: 1, flexBasis: 110 }}>
          <Button
            label={labels[action]}
            secondary
            onPress={() => decide({ action, id, subject })}
          />
        </View>
      ))}
    </View>
  );
}

export function AccountCard({
  item,
  admin,
  decide,
  navigate,
}: { item: AccountRow; admin: boolean } & Controls) {
  const name = item.username ? '@' + item.username : 'Account ' + item.id.slice(0, 8);
  const actions: Action[] = [];
  if (item.role === 'user') {
    if (item.status === 'active') actions.push('warn', 'suspend');
    if (admin && item.status !== 'banned') actions.push('ban');
    if (admin && item.status !== 'active') actions.push('reactivate');
  }
  return (
    <RecordCard
      caption={item.role.toUpperCase() + '  ·  ' + item.status.toUpperCase()}
      title={item.full_name ?? 'Onboarding incomplete'}
    >
      <Copy tone="forest">
        {name} · {item.verified ? 'Email verified' : 'Unverified'}
      </Copy>
      <Copy variant="small" tone="muted">
        Joined {date(item.created_at)} · Last sign-in {date(item.last_sign_in_at)} · {item.warnings}{' '}
        {item.warnings === 1 ? 'warning' : 'warnings'}
      </Copy>
      <Copy selectable variant="small" tone="muted">
        {item.id}
      </Copy>
      {!!actions.length && <Choices {...{ actions, decide }} subject={name} id={item.id} />}
      <Button secondary label="Account history" onPress={() => navigate('history', item.id)} />
    </RecordCard>
  );
}

export function GroupCard({
  item,
  admin,
  decide,
  navigate,
}: { item: GroupRow; admin: boolean } & Controls) {
  const title = item.name ?? 'Private community';
  return (
    <RecordCard
      title={title}
      caption={(item.is_open ? 'OPEN' : 'INVITE ONLY') + '  ·  ' + item.status.toUpperCase()}
    >
      <Copy>
        {item.city ?? 'Details limited to members'} · {date(item.created_at)}
      </Copy>
      <Copy selectable variant="small" tone="muted">
        {item.id}
      </Copy>
      {item.pending > 0 && (
        <Button
          label={'Review reports (' + item.pending + ')'}
          onPress={() => navigate('reports', item.id)}
        />
      )}
      {admin && item.can_manage && (
        <Choices
          actions={[item.status === 'active' ? 'pause' : 'restore']}
          subject={title + ' · ' + item.id.slice(0, 8)}
          id={item.id}
          decide={decide}
        />
      )}
      <Button secondary label="Community history" onPress={() => navigate('history', item.id)} />
    </RecordCard>
  );
}

function EvidencePanel({ item, decide }: { item: ReportRow; decide: Controls['decide'] }) {
  const [data, setData] = useState<Evidence>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!data) return;
    const timeout = setTimeout(() => setData(undefined), 60000);
    return () => clearTimeout(timeout);
  }, [data]);
  async function load() {
    setBusy(true);
    setError('');
    try {
      setData(await openEvidence(item));
    } catch {
      setError('Evidence unavailable. Refresh to check access and report status.');
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <>
        {!!error && (
          <Copy tone="danger" accessibilityRole="alert">
            {error}
          </Copy>
        )}
        <Button label="Review evidence" busy={busy} onPress={() => void load()} />
      </>
    );
  return (
    <View className="gap-3 rounded-media bg-canvas p-3">
      <Copy variant="caption" tone="muted">
        REPORTED {item.kind.toUpperCase()} · ACCESS LOGGED
      </Copy>
      {!!data.body && <Copy>{data.body}</Copy>}
      {[data.before, data.image].map(
        (uri, index) =>
          uri && (
            <Image
              key={index}
              accessibilityLabel="Reported photo"
              source={{ uri }}
              resizeMode="contain"
              className="w-full rounded-media"
              style={{ aspectRatio: 1.25 }}
            />
          ),
      )}
      {item.kind !== 'community' && (
        <Button
          label={'Remove ' + item.kind}
          destructive
          onPress={() =>
            decide({
              id: item.id,
              action: 'remove',
              review: data.review_id,
              subject: item.kind + ' from report ' + item.id.slice(0, 8),
            })
          }
        />
      )}
      <Button secondary label="Hide evidence" onPress={() => setData(undefined)} />
    </View>
  );
}

export function CaseCard({ item, decide, navigate }: { item: ReportRow } & Controls) {
  const pending = item.status === 'pending';
  return (
    <RecordCard
      caption={item.status.toUpperCase() + '  ·  ' + date(item.created_at)}
      title={'Reported ' + item.kind}
    >
      <Copy variant="small" tone="muted">
        Report {item.id.slice(0, 8)}
      </Copy>
      <View className="gap-1 rounded-media bg-mint p-3">
        <Copy variant="caption" tone="forest">
          REASON
        </Copy>
        <Copy>{item.reason}</Copy>
      </View>
      {pending && item.conflict ? (
        <Copy tone="muted">Another staff member must handle this report.</Copy>
      ) : (
        pending && (
          <>
            {item.reviewable ? (
              <EvidencePanel item={item} decide={decide} />
            ) : (
              <Copy tone="muted">
                {item.kind === 'person'
                  ? 'Person report only. Conversation content is private.'
                  : 'Content unavailable or restricted to community members.'}
              </Copy>
            )}
            {item.author_id && (
              <Button
                secondary
                label="View account"
                onPress={() => navigate('users', item.author_id!)}
              />
            )}
            {item.community_id && (
              <Button
                secondary
                label="View community"
                onPress={() => navigate('communities', item.community_id!)}
              />
            )}
            <Choices
              actions={['dismiss', 'resolve']}
              id={item.id}
              subject={'report ' + item.id.slice(0, 8)}
              decide={decide}
            />
          </>
        )
      )}
      {!pending && item.closed_at && (
        <Copy variant="small" tone="muted">
          Closed {date(item.closed_at)}
        </Copy>
      )}
      <Button secondary label="Report history" onPress={() => navigate('history', item.id)} />
    </RecordCard>
  );
}
