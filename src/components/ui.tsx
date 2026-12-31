import type { PropsWithChildren } from 'react';
import { isLoaded } from 'expo-font';
import { Check, Search, X, type LucideIcon } from 'lucide-react-native';
import {
  ActivityIndicator,
  Modal,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextProps,
} from 'react-native';
import { colors, fonts, layout, spacing } from '@/theme/tokens.json';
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
  destructive?: boolean;
  busy?: boolean;
  disabled?: boolean;
  selected?: boolean;
  compact?: boolean;
}

export function Button({
  label,
  onPress,
  icon: Icon,
  secondary,
  destructive,
  selected,
  busy = false,
  disabled = false,
  compact = false,
}: ButtonProps) {
  const tone = secondary ? 'forest' : 'white';
  const backgroundColor = destructive
    ? colors.danger
    : secondary
      ? colors.mint
      : colors.forest;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      className={`min-h-target flex-row items-center justify-center gap-2 rounded-control active:opacity-70 ${
        compact ? 'px-3 py-2' : 'px-4 py-3'
      }`}
      style={{ backgroundColor, opacity: disabled ? 0.6 : 1 }}
    >
      {busy ? (
        <View style={{ flexShrink: 0 }}>
          <ActivityIndicator color={colors[tone]} />
        </View>
      ) : (
        Icon && (
          <View style={{ flexShrink: 0 }}>
            <Icon size={compact ? 17 : 19} color={colors[tone]} />
          </View>
        )
      )}
      <Copy
        variant={compact ? 'small' : 'button'}
        tone={tone}
        style={{ flexShrink: 1, textAlign: 'center' }}
      >
        {label}
      </Copy>
    </Pressable>
  );
}

export function AppDialog({
  visible,
  onClose,
  children,
}: PropsWithChildren<{ visible: boolean; onClose: () => void }>) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        className="flex-1 items-center justify-center px-5"
        style={{ backgroundColor: 'rgba(23,35,28,0.5)' }}
      >
        <View
          accessibilityViewIsModal
          className="w-full gap-3 rounded-card bg-white p-5"
          style={{ maxWidth: layout.contentMax }}
        >
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = true,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const close = () => {
    if (!busy) onCancel();
  };
  return (
    <AppDialog visible={visible} onClose={close}>
      <Copy variant="heading">{title}</Copy>
      <Copy tone="muted">{message}</Copy>
      {!!error && <Copy accessibilityRole="alert" tone="danger">{error}</Copy>}
      <View className="flex-row gap-2 pt-1">
        <View className="flex-1">
          <Button secondary label={cancelLabel} disabled={busy} onPress={close} />
        </View>
        <View className="flex-1">
          <Button
            destructive={destructive}
            label={confirmLabel}
            busy={busy}
            onPress={onConfirm}
          />
        </View>
      </View>
    </AppDialog>
  );
}

export function IconButton({
  icon: Icon,
  onPress,
  label,
  selected,
  dot,
  busy = false,
  disabled = false,
}: Omit<ButtonProps, 'icon'> & {
  icon: LucideIcon;
  dot?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, busy, disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      className="items-center justify-center rounded-full active:bg-mint"
      style={{ width: spacing.target, height: spacing.target, opacity: disabled ? 0.6 : 1 }}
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
