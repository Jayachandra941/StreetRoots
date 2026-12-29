import { AreaPicker } from '@/components/Discovery';
import { Sprout, Trash2, type LucideIcon } from 'lucide-react-native';
import { View, useWindowDimensions } from 'react-native';
import { Landscape } from '@/components/Landscape';
import { Copy, DemoBadge } from '@/components/ui';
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
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 350;
  return (
    <View className="overflow-hidden rounded-card bg-mint">
      <Landscape subdued={compact} />
      <View className="px-4 pb-5 pt-1.5" style={{ minHeight: Math.min(164, width * 0.3) }}>
        <View className="flex-row flex-wrap items-center gap-x-2">
          <AreaPicker short />
          {compact && <DemoBadge />}
        </View>
        <View
          accessibilityLabel="Neighborhood impact"
          className="mt-1 flex-row flex-wrap items-center"
          style={{ gap: width / fontScale < 400 ? 8 : 12 }}
        >
          <Metric icon={Sprout} value={String(area.trees)} caption="Trees planted" />
          <View className="h-9 w-px bg-sage" />
          <Metric icon={Trash2} value={area.wasteKg + ' kg'} caption="Waste cleared" />
        </View>
      </View>
    </View>
  );
}
