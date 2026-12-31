import { router } from 'expo-router';
import { ArrowLeft, Leaf, type LucideIcon } from 'lucide-react-native';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { backend } from '@/config/env';
import { colors, layout, spacing } from '@/theme/tokens.json';
import { Button, Copy, DemoBadge, IconButton } from './ui';

export function Frame({ children, detail = false }: PropsWithChildren<{ detail?: boolean }>) {
  return (
    <SafeAreaView
      edges={detail ? undefined : ['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: colors.canvas }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="w-full flex-1 self-center"
        style={{ maxWidth: layout.contentMax }}
      >
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Page({
  children,
  title,
  detail = false,
  right,
  refreshing = false,
  onRefresh,
}: PropsWithChildren<{
  title: string;
  detail?: boolean;
  right?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}>) {
  return (
    <Frame detail={detail}>
      <View className="min-h-16 flex-row items-center gap-2 px-gutter py-2">
        {detail && (
          <View className="-ml-3">
            <IconButton icon={ArrowLeft} label="Go back" onPress={goBack} />
          </View>
        )}
        <Copy accessibilityRole="header" variant={detail ? 'heading' : 'title'} style={{ flex: 1 }}>
          {title}
        </Copy>
        {right ?? (backend.mode === 'demo' ? <DemoBadge /> : null)}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.forest} />
          ) : undefined
        }
        contentContainerStyle={{
          gap: spacing.gutter,
          paddingHorizontal: spacing.gutter,
          paddingBottom: 36,
        }}
      >
        {children}
      </ScrollView>
    </Frame>
  );
}

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function Notice({
  title,
  message,
  action,
  icon: Icon = Leaf,
}: {
  title: string;
  message: string;
  action?: { label: string; onPress: () => void };
  icon?: LucideIcon;
}) {
  return (
    <View
      className="items-center gap-2 rounded-card bg-white px-5 py-8"
      accessibilityLiveRegion="polite"
    >
      <View className="mb-1.5 rounded-full bg-mint p-3">
        <Icon size={26} color={colors.forest} />
      </View>
      <Copy variant="label" style={{ textAlign: 'center' }}>
        {title}
      </Copy>
      <Copy tone="muted" style={{ textAlign: 'center' }}>
        {message}
      </Copy>
      {action && (
        <View className="mt-3">
          <Button {...action} />
        </View>
      )}
    </View>
  );
}

export function Missing({
  title = 'Page unavailable',
  message,
}: {
  title?: string;
  message?: string;
}) {
  return (
    <Page title={title} detail>
      <Notice
        title="We couldn’t find this page"
        message={
          message ??
          (backend.mode === 'demo'
            ? 'This link doesn’t match anything in the demo.'
            : 'This link doesn’t match anything available to your account.')
        }
        action={{ label: 'Return home', onPress: () => router.replace('/') }}
      />
    </Page>
  );
}
