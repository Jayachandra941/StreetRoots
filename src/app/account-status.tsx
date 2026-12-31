import { ActivityIndicator, View } from 'react-native';
import { Frame, Notice } from '@/components/layout';
import { SignOut } from '@/features/auth/controls';
import { useAuth } from '@/state/AuthProvider';
import { colors } from '@/theme/tokens.json';

export default function AccountStatus() {
  const { access, reload } = useAuth();
  return (
    <Frame detail>
      <View className="flex-1 justify-center gap-4 px-gutter">
        {access.stage === 'restricted' ? (
          <>
            <Notice
              title={access.moderation.status === 'banned' ? 'Account banned' : 'Account suspended'}
              message={access.moderation.notice ?? 'This account cannot access StreetRoots.'}
              action={{ label: 'Check account status', onPress: reload }}
            />
            <SignOut />
          </>
        ) : access.stage === 'error' ? (
          <>
            <Notice
              title="Couldn’t load your account"
              message="Check your connection and Supabase setup, then try again."
              action={{ label: 'Try again', onPress: reload }}
            />
            <SignOut />
          </>
        ) : access.stage === 'invalid' ? (
          <Notice
            title="Check Supabase configuration"
            message="Supply a valid project URL and publishable key or clear both to use the local demo. Restart Expo after changing the settings."
          />
        ) : (
          <ActivityIndicator
            size="large"
            accessibilityLabel="Checking your account"
            color={colors.forest}
          />
        )}
      </View>
    </Frame>
  );
}
