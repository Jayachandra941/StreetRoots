import { isLoaded } from 'expo-font';
import { Check, Search, X, type LucideIcon } from 'lucide-react-native';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextProps,
} from 'react-native';
import { colors, fonts, spacing } from '@/theme/tokens.json';
import type { Member } from '@/types/domain';

const typography = StyleSheet.create({
  title: { fontSize: 29, lineHeight: 36, letterSpacing: -1.1, fontFamily: fonts.bold },
  heading: { fontSize: 21, lineHeight: 28, letterSpacing: -0.6, fontFamily: fonts.bold },
  label: { fontSize: 16, lineHeight: 22, letterSpacing: -0.3, fontFamily: fonts.bold },
  body: { fontSize: 15, lineHeight: 22, fontFamily: fonts.regular },
  button: { fontSize: 15, lineHeight: 21, fontFamily: fonts.bold },
  small: { fontSize: 13, lineHeight: 18, fontFamily: fonts.medium },
  caption: { fontSize: 12, lineHeight: 17, fontFamily: fonts.bold },
});

type CopyProps = TextProps & { variant?: keyof typeof typography; tone?: keyof typeof colors };

export function Copy({ variant = 'body', tone = 'ink', style, ...props }: CopyProps) {
  const type = typography[variant];
  return (
    <Text
      {...props}
      style={[
        type,
        { color: colors[tone] },
        !isLoaded(type.fontFamily) && {
          fontFamily: undefined,
          fontWeight: type.fontFamily === fonts.bold ? '700' : '400',
        },
        style,
      ]}
    />
  );
}

export function Avatar({ person, size = 42 }: { person: Member; size?: number }) {
  return (
    <Image
      accessible={false}
      source={person.avatar}
      style={{ height: size, width: size, borderRadius: size / 2, backgroundColor: colors.mint }}
    />
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  secondary?: boolean;
  busy?: boolean;
  disabled?: boolean;
  selected?: boolean;
}

export function Button({
  label,
  onPress,
  icon: Icon,
  secondary,
  selected,
  busy = false,
  disabled = false,
}: ButtonProps) {
  const tone = secondary ? 'forest' : 'white';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      className="min-h-target flex-row items-center justify-center gap-2 rounded-control px-4 py-3 active:opacity-70"
      style={{ backgroundColor: secondary ? colors.mint : colors.forest, opacity: disabled ? 0.6 : 1 }}
    >
      {busy ? (
        <ActivityIndicator color={colors[tone]} />
      ) : (
        Icon && <Icon size={19} color={colors[tone]} />
      )}
      <Copy variant="button" tone={tone} style={{ flexShrink: 1, textAlign: 'center' }}>
        {label}
      </Copy>
    </Pressable>
  );
}

export function IconButton({
  icon: Icon,
  onPress,
  label,
  selected,
  dot,
}: Omit<ButtonProps, 'icon'> & {
  icon: LucideIcon;
  dot?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className="items-center justify-center rounded-full active:bg-mint"
      style={{ width: spacing.target, height: spacing.target }}
    >
      <Icon size={23} color={selected ? colors.forest : colors.ink} strokeWidth={1.9} />
      {dot && (
        <View className="absolute right-3 top-2.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-accent" />
      )}
    </Pressable>
  );
}

export function Chip({ label, onPress, selected, icon: Icon }: ButtonProps) {
  const tone = selected ? 'white' : 'forest';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className="min-h-target min-w-target justify-center active:opacity-70"
    >
      <View
        className="flex-row items-center gap-1.5 rounded-full border px-3.5 py-2.5"
        style={{
          borderColor: selected ? colors.forest : colors.line,
          backgroundColor: selected ? colors.forest : colors.white,
        }}
      >
        {Icon ? (
          <Icon size={16} color={colors[tone]} />
        ) : (
          selected && <Check size={15} color={colors.white} />
        )}
        <Copy variant="small" tone={tone}>
          {label}
        </Copy>
      </View>
    </Pressable>
  );
}

export function DemoBadge() {
  return (
    <View className="self-center rounded-full bg-mint px-2.5 py-1">
      <Copy variant="caption" tone="forest">
        Demo
      </Copy>
    </View>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
}) {
  return (
    <View className="min-h-target flex-row items-center gap-2 rounded-control border border-line bg-white pl-3.5">
      <Search color={colors.muted} size={21} />
      <TextInput
        className="min-h-target flex-1 text-ink"
        style={{ fontFamily: fonts.regular, fontSize: 15 }}
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChange}
        returnKeyType="search"
        autoCorrect={false}
      />
      {value.length > 0 && <IconButton label="Clear search" onPress={() => onChange('')} icon={X} />}
    </View>
  );
}
