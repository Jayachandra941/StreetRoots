import { router, type Href } from 'expo-router';
import { ArrowLeft, Eye, EyeOff, LogOut } from 'lucide-react-native';
import { useState, type PropsWithChildren } from 'react';
import { Pressable, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import { Frame, goBack } from '@/components/layout';
import { Button, ConfirmDialog, Copy, DemoBadge, IconButton } from '@/components/ui';
import { logOut } from '@/services/supabase/auth';
import { useAuth } from '@/state/AuthProvider';
import { colors, fonts, spacing } from '@/theme/tokens.json';

export function AccountPage({
  children,
  title,
  subtitle,
  onBack,
}: PropsWithChildren<{
  title: string;
  subtitle: string;
  onBack?: (() => void) | false;
}>) {
  const { access } = useAuth();
  return (
    <Frame detail>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: spacing.gutter, paddingBottom: 36, gap: 18 }}
      >
        <View className="flex-row items-center justify-between">
          {onBack !== false ? (
            <View className="-ml-3">
              <IconButton label="Go back" icon={ArrowLeft} onPress={onBack ?? goBack} />
            </View>
          ) : (
            <Copy variant="label" tone="forest">
              StreetRoots
            </Copy>
          )}
          {access.stage === 'demo' && <DemoBadge />}
        </View>
        <View className="gap-2">
          <Copy variant="title" accessibilityRole="header">
            {title}
          </Copy>
          <Copy tone="muted">{subtitle}</Copy>
        </View>
        {children}
      </ScrollView>
    </Frame>
  );
}

export function Field({
  label,
  password = false,
  ...props
}: TextInputProps & { label: string; password?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View className="gap-1.5">
      <Copy variant="button">{label}</Copy>
      <View
        className="min-h-target flex-row items-center rounded-control border bg-white pl-3.5"
        style={{ borderColor: focused ? colors.forest : colors.line }}
      >
        <TextInput
          accessibilityLabel={label}
          autoCorrect={false}
          autoCapitalize="none"
          placeholderTextColor={colors.muted}
          secureTextEntry={password && !visible}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className="min-h-target flex-1 py-3 pr-3 text-ink"
          style={{ fontFamily: fonts.regular, fontSize: 16, minWidth: 0 }}
          {...props}
        />
        {password && (
          <IconButton
            icon={visible ? EyeOff : Eye}
            label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
            onPress={() => setVisible(!visible)}
          />
        )}
      </View>
    </View>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Copy accessibilityRole="alert" accessibilityLiveRegion="polite" tone="danger">
      {message}
    </Copy>
  );
}

export function TextLink({ label, href }: { label: string; href: Href }) {
  return (
    <Pressable
      className="min-h-target items-center justify-center active:opacity-60"
      accessibilityRole="link"
      onPress={() => router.navigate(href)}
    >
      <Copy variant="button" tone="forest" style={{ textAlign: 'center' }}>
        {label}
      </Copy>
    </Pressable>
  );
}

export function SignOut() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function confirmLogOut() {
    setBusy(true);
    setError(undefined);
    try {
      await logOut();
      setConfirmOpen(false);
    } catch {
      setError('Couldn’t log out. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-2">
      <Button
        label="Log out"
        secondary
        icon={LogOut}
        busy={busy}
        onPress={() => {
          setError(undefined);
          setConfirmOpen(true);
        }}
      />
      <ConfirmDialog
        visible={confirmOpen}
        title="Log out?"
        message="You’ll need to sign in again to access your account."
        confirmLabel="Log out"
        destructive={false}
        busy={busy}
        error={error}
        onConfirm={() => void confirmLogOut()}
        onCancel={() => {
          setError(undefined);
          setConfirmOpen(false);
        }}
      />
    </View>
  );
}
