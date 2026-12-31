import { ArrowUpRight, ShieldCheck } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Button, Copy } from '@/components/ui';
import { colors } from '@/theme/tokens.json';
import type { AuditRow, Overview, Section } from '@/types/moderation';

export const labels = {
  warn: 'Warn',
  suspend: 'Suspend',
  ban: 'Ban',
  reactivate: 'Reactivate',
  pause: 'Suspend community',
  restore: 'Restore community',
  review: 'Review evidence',
  resolve: 'Resolve',
  dismiss: 'Dismiss',
  remove: 'Remove content',
  role: 'Staff role change',
};
export function date(value: string | null) {
  return value
    ? new Date(value).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Never';
}

export function HistoryItem({ item }: { item: AuditRow }) {
  return (
    <View className="gap-1 rounded-card bg-white p-4">
      <Copy variant="label">
        {labels[item.action]} · {item.kind}
      </Copy>
      <Copy variant="small" tone="muted">
        {item.actor ? '@' + item.actor : item.actor_id ? 'Former staff' : 'Database operator'} ·{' '}
        {new Date(item.created_at).toLocaleString()}
      </Copy>
      <Copy>{item.reason}</Copy>
      <Copy selectable variant="small" tone="muted">
        Target {item.target_id}
      </Copy>
      {!!item.case_id && (
        <Copy selectable variant="small" tone="muted">
          Report {item.case_id}
        </Copy>
      )}
    </View>
  );
}

function Week({
  days,
  metric,
  label,
}: {
  days: Overview['days'];
  metric: 'growth' | 'engagement';
  label: string;
}) {
  const max = Math.max(1, ...days.map((d) => d[metric]));
  const total = days.reduce((sum, d) => sum + d[metric], 0);
  return (
    <View className="gap-2">
      <Copy variant="label">
        {label} · {total.toLocaleString()}
      </Copy>
      <View className="flex-row items-end gap-1">
        {days.map((day) => (
          <View
            key={day.date}
            accessible
            accessibilityLabel={day.date + ', ' + day[metric] + ' ' + label}
            className="flex-1 items-center gap-1"
          >
            <Copy variant="caption" tone="forest" adjustsFontSizeToFit numberOfLines={1}>
              {day[metric].toLocaleString()}
            </Copy>
            <View className="w-full justify-end rounded-lg bg-canvas" style={{ height: 64 }}>
              <View
                className="rounded-lg"
                style={{
                  height: (64 * day[metric]) / max,
                  backgroundColor: metric === 'growth' ? colors.forest : colors.sage,
                }}
              />
            </View>
            <Copy variant="caption" tone="muted">
              {day.date.slice(-2)}
            </Copy>
          </View>
        ))}
      </View>
    </View>
  );
}

export function OverviewPanel({
  data,
  history,
  onOpen,
}: {
  data: Overview;
  history: AuditRow[];
  onOpen: (section: Section) => void;
}) {
  const metrics = [
    ['Registered users', data.users],
    ['Active users · 30 days', data.active_users],
    ['Communities', data.communities],
    ['Active communities', data.active_communities],
    ['Posts', data.posts],
    ['Comments', data.comments],
    ['Messages', data.messages],
    ['Resolved reports', data.resolved],
    ['Dismissed reports', data.dismissed],
  ] as const;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Review ' + data.pending + ' pending reports'}
        onPress={() => onOpen('reports')}
        className="gap-2 rounded-card bg-forest p-5 active:opacity-80"
      >
        <View className="flex-row items-center justify-between">
          <ShieldCheck color={colors.white} size={28} />
          <ArrowUpRight color={colors.white} size={25} />
        </View>
        <Copy variant="title" tone="white">
          {data.pending.toLocaleString()} pending {data.pending === 1 ? 'report' : 'reports'}
        </Copy>
        <Copy tone="mint">
          {data.pending ? 'Open the review queue' : 'All caught up. View the report queue.'}
        </Copy>
      </Pressable>
      <View className="flex-row flex-wrap gap-2">
        {metrics.map(([label, value]) => (
          <View
            key={label}
            style={{ flexBasis: 128, flexGrow: 1 }}
            className="rounded-media bg-white p-3"
          >
            <Copy variant="heading" tone="forest">
              {value.toLocaleString()}
            </Copy>
            <Copy variant="small" tone="muted">
              {label}
            </Copy>
          </View>
        ))}
      </View>
      <View className="gap-4 rounded-card bg-white p-4">
        <View>
          <Copy variant="heading">Last 7 days</Copy>
          <Copy variant="small" tone="muted">
            {data.days[0]?.date} – {data.days.at(-1)?.date} · UTC
          </Copy>
        </View>
        <Week days={data.days} metric="growth" label="New accounts" />
        <Week days={data.days} metric="engagement" label="Interactions" />
        <Copy variant="small" tone="muted">
          Interactions include posts, comments, likes and messages. Active users signed in or
          interacted in the last 30 days. Suspended accounts and communities are excluded from
          active counts.
        </Copy>
      </View>
      <Copy variant="heading">Recent activity</Copy>
      {!history.length && <Copy tone="muted">No moderation activity yet.</Copy>}
      {history.slice(0, 3).map((item) => (
        <HistoryItem key={item.id} item={item} />
      ))}
      <Button secondary label="View full history" onPress={() => onOpen('history')} />
    </>
  );
}
