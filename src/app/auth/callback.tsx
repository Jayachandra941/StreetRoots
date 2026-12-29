import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Frame, Notice } from '@/components/layout';
import { backend } from '@/config/env';
import { callbackCode } from '@/features/auth/rules';
import { exchangeCode } from '@/services/supabase/auth';
import { landingFor } from '@/state/access';
import { useAuth } from '@/state/AuthProvider';
import { colors } from '@/theme/tokens.json';

export default function Callback() {
  const params = useLocalSearchParams();
  const parsed = callbackCode(params);
  const { access } = useAuth();
  const code = parsed?.code;
  const flowId = parsed?.flowId;
  const pending = useRef<{ code: string; promise: Promise<string> } | null>(null);
  const [outcome, setOutcome] = useState<{ code: string; id: string | null }>();
  useEffect(() => {
    if (Platform.OS === 'web') window.history.replaceState(window.history.state, '', '/auth/callback');
    if (backend.mode !== 'live' || !code) return;
    let active = true;
    if (pending.current?.code !== code) pending.current = { code, promise: exchangeCode(code, flowId) };
    pending.current.promise.then(
      (id) => {
        if (active) setOutcome({ code, id });
      },
      () => {
        if (active) setOutcome({ code, id: null });
      },
    );
    return () => {
      active = false;
    };
  }, [code, flowId]);
  const done = !!outcome && outcome.code === code;
  const invalid =
    backend.mode !== 'live' ||
    !code ||
    (done && (!outcome.id || access.stage === 'guest' || ('id' in access && access.id !== outcome.id)));
  const target = landingFor(access.stage);
  if (done && outcome.id && (('id' in access && access.id === outcome.id) || access.stage === 'error')) {
    return <Redirect href={target} />;
  }
  return (
    <Frame detail>
      <View className="flex-1 justify-center px-gutter">
        {invalid ? (
          <Notice
            title="Link unavailable"
            message={
              backend.mode !== 'live'
                ? 'Email links require a configured Supabase project.'
                : 'Request a new link and open it on the same device and in the same app or browser.'
            }
            action={{ label: 'Continue', onPress: () => router.replace(target) }}
          />
        ) : (
          <ActivityIndicator
            accessibilityLabel="Checking email link"
            color={colors.forest}
            size="large"
          />
        )}
      </View>
    </Frame>
  );
}
