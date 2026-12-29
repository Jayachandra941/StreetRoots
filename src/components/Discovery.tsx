import { router } from 'expo-router';
import { ChevronDown, ChevronRight, MapPin } from 'lucide-react-native';
import { Image, Pressable, View } from 'react-native';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';
import type { Photo } from '@/types/domain';
import { Copy } from './ui';

export function AreaPicker({ short = false }: { short?: boolean }) {
  const { area } = useSession();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Choose neighborhood, ' + area.name}
      onPress={() => router.push('/area')}
      className="min-h-target flex-row items-center gap-1.5 self-start active:opacity-70"
    >
      <MapPin color={colors.forest} size={18} />
      <Copy variant={short ? 'label' : 'button'} tone="forest" style={{ flexShrink: 1 }}>
        {short ? area.name : area.name + ', ' + area.city}
      </Copy>
      <ChevronDown color={colors.forest} size={16} />
    </Pressable>
  );
}

export function DiscoveryRow({
  title,
  subtitle,
  photo,
  onPress,
}: {
  title: string;
  subtitle: string;
  photo: Photo;
  onPress: () => void;
}) {
  return (
    <Pressable
      className="flex-row items-center gap-3 rounded-card border border-line bg-white p-3 active:opacity-70"
      accessibilityRole="button"
      onPress={onPress}
    >
      <Image
        source={photo}
        className="rounded-control"
        style={{ width: 64, height: 64 }}
        accessible={false}
      />
      <View className="flex-1 gap-1">
        <Copy variant="label">{title}</Copy>
        <Copy variant="small" tone="muted">
          {subtitle}
        </Copy>
      </View>
      <ChevronRight size={19} color={colors.muted} />
    </Pressable>
  );
}
