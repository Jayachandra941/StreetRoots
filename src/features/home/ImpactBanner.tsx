import { AreaPicker } from '@/components/Discovery';
import { CalendarDays, Sprout, Trash2, Users, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Landscape } from '@/components/Landscape';
import { Copy, DemoBadge } from '@/components/ui';
import { backend } from '@/config/env';
import { getImpactStats, type AreaImpact } from '@/services/supabase/impact';
import { useAuth } from '@/state/AuthProvider';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';

function Metric({ icon: Icon, value, caption }: { icon: LucideIcon; value: string; caption: string }) {
  return (
    <View className="gap-0.5">
      <View className="flex-row items-center gap-1.5">
        <Icon color={colors.forest} size={19} strokeWidth={2} />
        <Copy variant="heading" tone="forest">
          {value}
        </Copy>
      </View>
      <Copy variant="small" tone="forest" style={{ fontSize: 12 }}>
        {caption}
      </Copy>
    </View>
  );
}

export function ImpactBanner() {
  const { area } = useSession();
  const { access } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 350;
  const [liveStats, setLiveStats] = useState<AreaImpact | null>(null);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    if (backend.mode !== 'live' || !account) return;
    let active = true;
    void getImpactStats(area.city || account.city, area.name || account.neighbourhood).then(
      (result) => {
        if (active) {
          setLiveStats(result.area);
          setStatsError(false);
        }
      },
      () => {
        if (active) setStatsError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [account, area.city, area.name]);

  return (
    <View className="overflow-hidden rounded-card bg-mint">
      <Landscape subdued={compact || backend.mode === 'live'} />
      <View className="px-4 pb-5 pt-1.5" style={{ minHeight: Math.min(164, width * 0.3) }}>
        <View className="flex-row flex-wrap items-center gap-x-2">
          <AreaPicker short />
          {compact && backend.mode === 'demo' && <DemoBadge />}
        </View>
        {backend.mode === 'demo' ? (
          <View
            accessibilityLabel="Neighborhood impact"
            className="mt-1 flex-row flex-wrap items-center"
            style={{ gap: width / fontScale < 400 ? 8 : 12 }}
          >
            <Metric icon={Sprout} value={String(area.trees)} caption="Trees planted" />
            <View className="h-9 w-px bg-sage" />
            <Metric icon={Trash2} value={area.wasteKg + ' kg'} caption="Waste cleared" />
          </View>
        ) : liveStats ? (
          <View
            accessibilityLabel="Neighborhood activity statistics"
            className="mt-1 flex-row flex-wrap items-center"
            style={{ gap: width / fontScale < 400 ? 10 : 14 }}
          >
            <Metric icon={Sprout} value={String(liveStats.posts)} caption="Activities" />
            <View className="h-9 w-px bg-sage" />
            <Metric icon={Users} value={String(liveStats.active_contributors)} caption="Contributors" />
            <View className="h-9 w-px bg-sage" />
            <Metric icon={CalendarDays} value={String(liveStats.upcoming_events)} caption="Upcoming events" />
          </View>
        ) : (
          <Copy variant="small" tone="forest" style={{ marginTop: 6 }}>
            {statsError
              ? 'Neighborhood statistics are temporarily unavailable.'
              : 'Loading neighborhood activity statistics…'}
          </Copy>
        )}
      </View>
    </View>
  );
}
