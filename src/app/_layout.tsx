import '../../global.css';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Notice } from '@/components/layout';
import { useNeighborhoodData } from '@/hooks/useNeighborhoodData';
import { AuthProvider, useAuth } from '@/state/AuthProvider';
import { canModerate, landingFor, routesFor } from '@/state/access';
import { withAccount } from '@/services/repository';
import { SessionProvider } from '@/state/SessionProvider';
import { NotificationsProvider } from '@/state/NotificationsProvider';
import { MessagingProvider } from '@/state/MessagingProvider';
import { SavedPostsProvider } from '@/state/SavedPostsProvider';
import { PushProvider } from '@/state/PushProvider';
import { colors } from '@/theme/tokens.json';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AuthProvider>
      <NotificationsProvider>
        <MessagingProvider>
          <SavedPostsProvider>
            <PushProvider>
              <Navigator />
            </PushProvider>
          </SavedPostsProvider>
        </MessagingProvider>
      </NotificationsProvider>
    </AuthProvider>
  );
}

function Navigator() {
  const { access } = useAuth();
  const routes = routesFor(access.stage);
  const destination = landingFor(access.stage);
  const redirectTo = destination === '/' ? '(tabs)' : destination.slice(1);
  const [loaded, fontError] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_700Bold });
  const { result, retry } = useNeighborhoodData();
  const ready = (loaded || !!fontError) && access.stage !== 'initial';
  const data = useMemo(() => {
    if (result.status !== 'ready') return null;
    return access.stage === 'ready' ? withAccount(result.data, access.profile) : result.data;
  }, [result, access]);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready || !data) {
    return (
      <View className="flex-1 justify-center bg-canvas px-gutter">
        {result.status === 'error' ? (
          <Notice
            title="Can’t load your neighborhood"
            message="The local demo data is unavailable."
            action={{ label: 'Try again', onPress: retry }}
          />
        ) : (
          <ActivityIndicator
            accessibilityLabel="Loading StreetRoots"
            color={colors.forest}
            size="large"
          />
        )}
      </View>
    );
  }

  return (
    <SessionProvider data={data}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
          <Stack.Protected redirectTo={redirectTo} guard={routes.main}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="area" />
            <Stack.Screen name="notifications" />
            <Stack.Screen name="notification-preferences" />
            <Stack.Screen name="messages" />
            <Stack.Screen name="messages/[id]" />
            <Stack.Screen name="posts/[id]" />
            <Stack.Screen name="groups/[id]" />
            <Stack.Screen name="events/[id]" />
          </Stack.Protected>
          <Stack.Protected redirectTo={redirectTo} guard={canModerate(access)}>
            <Stack.Screen name="admin" />
          </Stack.Protected>
          <Stack.Protected redirectTo={redirectTo} guard={routes.guest}>
            <Stack.Screen name="welcome" />
            <Stack.Screen name="login" />
            <Stack.Screen name="register" />
            <Stack.Screen name="forgot-password" />
          </Stack.Protected>
          <Stack.Protected redirectTo={redirectTo} guard={routes.verify}>
            <Stack.Screen name="verify" />
          </Stack.Protected>
          <Stack.Protected redirectTo={redirectTo} guard={routes.recovery}>
            <Stack.Screen name="reset-password" />
          </Stack.Protected>
          <Stack.Protected redirectTo={redirectTo} guard={routes.onboarding}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
          <Stack.Protected redirectTo={redirectTo} guard={routes.status}>
            <Stack.Screen name="account-status" />
          </Stack.Protected>
          <Stack.Screen name="auth/callback" />
        </Stack>
      </GestureHandlerRootView>
    </SessionProvider>
  );
}
