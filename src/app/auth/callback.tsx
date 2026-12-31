import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Frame, Notice } from '@/components/layout';
import { backend } from '@/config/env';
import { callbackCode, codeOf } from '@/features/auth/rules';
import { exchangeCode } from '@/services/supabase/auth';
import { landingFor } from '@/state/access';
import { useAuth } from '@/state/AuthProvider';
import { colors } from '@/theme/tokens.json';

type Outcome = { code: string; id: string | null; reason?: 'verifier' | 'expired' };

function classifyCallbackError(err: unknown): 'verifier' | 'expired' {
  const code = String(codeOf(err) ?? '');
  const message = err instanceof Error ? err.message.toLowerCase() : '';
  if (
    code.includes('pkce') ||
    message.includes('code verifier') ||
    message.includes('verifier')
  ) {
    return 'verifier';
  }
  return 'expired';
}

export default function Callback() {
  const params = useLocalSearchParams();
  const parsed = callbackCode(params);
  const { access } = useAuth();
  const code = parsed?.code;
  const flowId = parsed?.flowId;
  const pending = useRef<{ code: string; promise: Promise<string> } | null>(null);
  const [outcome, setOutcome] = useState<Outcome>();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (backend.mode !== 'live' || !code) return;
    let active = true;
    if (pending.current?.code !== code) {
      pending.current = { code, promise: exchangeCode(code, flowId) };
    }
    pending.current.promise
      .then(
        (id) => {
          if (active) setOutcome({ code, id });
        },
        (err) => {
          if (active) setOutcome({ code, id: null, reason: classifyCallbackError(err) });
        },
      )
      .finally(() => {
        if (Platform.OS === 'web') {
          window.history.replaceState(window.history.state, '', '/auth/callback');
        }
      });
    return () => {
      active = false;
    };
  }, [code, flowId]);

  const done = !!outcome && outcome.code === code;
  const awaitingAuth =
    done && !!outcome.id && (access.stage === 'guest' || access.stage === 'initial' || access.stage === 'checking');

  useEffect(() => {
    if (!awaitingAuth) return;
    const timer = setTimeout(() => setTimedOut(true), 10_000);
    return () => clearTimeout(timer);
  }, [awaitingAuth]);

  const target = landingFor(access.stage);
  if (done && outcome.id && (('id' in access && access.id === outcome.id) || access.stage === 'error')) {
    return <Redirect href={target} />;
  }

  const invalid =
    backend.mode !== 'live' ||
    !code ||
    (done && (!outcome.id || ('id' in access && access.id !== outcome.id))) ||
    (awaitingAuth && timedOut);

  const hasLinkError = Boolean(params.error || params.error_code);
  const errorMessage =
    backend.mode !== 'live'
      ? 'Email links require a configured Supabase project.'
      : hasLinkError
        ? 'This link has expired, was already used, or is invalid. Request a new email link from StreetRoots.'
        : !code
          ? 'This link is missing a valid verification code. Request a new email link from StreetRoots.'
          : outcome?.reason === 'verifier'
            ? 'Open the email link in the exact same browser window and site address (e.g. localhost:8081 vs 127.0.0.1:8083) where you requested it.'
            : 'This link has expired, was already used, or could not be verified. Request a new link and open the latest email.';

  return (
    <Frame detail>
      <View className="flex-1 justify-center px-gutter">
        {invalid ? (
          <Notice
            title="Link unavailable"
            message={errorMessage}
            action={{ label: 'Continue', onPress: () => router.replace(target) }}
          />
        ) : (
          <View className="items-center gap-3">
            <ActivityIndicator
              accessibilityLabel="Checking email link"
              color={colors.forest}
              size="large"
            />
            <Notice
              title="Verifying link"
              message="Checking your email link. Please keep this page open…"
            />
          </View>
        )}
      </View>
    </Frame>
  );
}
