import { Leaf, Recycle, Sprout, Trash2, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import type { Category } from '@/types/domain';
import { colors } from '@/theme/tokens.json';
import { Chip, Copy } from './ui';

const icons: Record<Category, LucideIcon> = {
  Cleanup: Trash2,
  Planting: Sprout,
  Recycling: Recycle,
  Gardening: Leaf,
};

export function CategoryBadge({ category }: { category: Category }) {
  const Icon = icons[category];
  return (
    <View className="flex-row items-center gap-1.5 self-center rounded-full bg-mint px-2.5 py-1.5">
      <Icon size={14} color={colors.forest} />
      <Copy variant="caption" tone="forest">
        {category}
      </Copy>
    </View>
  );
}

export function CategoryOptions({
  value,
  onChange,
}: {
  value?: Category;
  onChange: (value: Category) => void;
}) {
  return (Object.keys(icons) as Category[]).map((category) => (
    <Chip
      key={category}
      label={category}
      icon={icons[category]}
      selected={category === value}
      onPress={() => onChange(category)}
    />
  ));
}
