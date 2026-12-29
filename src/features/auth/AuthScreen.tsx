import { router } from 'expo-router';
import { MailCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Notice } from '@/components/layout';
import { Button, Copy } from '@/components/ui';
import { changePassword, logIn, register, requestLink } from '@/services/supabase/auth';
import { useAuth } from '@/state/AuthProvider';
import { AccountPage, Field, FormError, SignOut, TextLink } from './controls';
import { codeOf, errorMessage, validateAuth, type FormMode } from './rules';

const content = {
  login: ['Welcome back', 'Log in to your StreetRoots account.', 'Log in'],
  register: ['Create an account', 'Use your email to join StreetRoots.', 'Create account'],
  forgot: ['Forgot password?', 'Enter your email to request a password reset link.', 'Send reset link'],
  verify: [
    'Verify your email',
    'Open the latest verification link on this device. You can also request another email.',
    'Resend verification',
  ],
  reset: ['Reset password', 'Choose a new password for your account.', 'Update password'],
} as const;

export function AuthScreen({ mode }: { mode: FormMode }) {
  const { access, reload } = useAuth();
  const demo = access.stage === 'demo';
  const locked = access.stage === 'verify';
  const [email, setEmail] = useState(locked ? access.email : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<'forgot' | 'verify'>();
  const [title, subtitle, action] = content[mode];
  const newPassword = mode === 'register' || mode === 'reset';
  const canLeave = !locked && mode !== 'reset';

  async function submit(resend?: 'forgot' | 'verify') {
    if (busy) return;
    const problem = validateAuth(resend ?? mode, email, password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    if (demo) {
      setError('Demo only. Configure Supabase to use account services.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const operation = resend ?? mode;
      if (operation === 'login') await logIn(email, password);
      else if (operation === 'register') {
        if (await register(email, password)) setSent('verify');
      } else if (operation === 'reset') {
        await changePassword(password);
        reload();
      } else {
        await requestLink(email, operation);
        setSent(operation);
      }
      setPassword('');
      setConfirm('');
    } catch (err) {
      setError(errorMessage(err));
      if (codeOf(err) === 'email_not_confirmed') setPassword('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <AccountPage
      title={sent ? 'Check your inbox' : title}
      onBack={
        canLeave
          ? () => {
              if (sent) {
                setSent(undefined);
                setError(undefined);
              } else if (router.canGoBack()) router.back();
              else router.replace('/welcome');
            }
          : false
      }
      subtitle={
        sent
          ? 'Open the latest link on this device and in the same browser or app that requested it.'
          : subtitle
      }
    >
      {demo && (
        <Copy variant="small" tone="forest">
          Form preview only. Use sample details. Account services are offline.
        </Copy>
      )}
      {sent ? (
        <View className="gap-3">
          <Notice
            icon={MailCheck}
            title={sent === 'verify' ? 'Email verification' : 'Password recovery'}
            message="If the address is eligible, a link will arrive shortly. Check your spam folder too."
          />
          <FormError message={error} />
          <Button label="Request another link" busy={busy} secondary onPress={() => submit(sent)} />
        </View>
      ) : (
        <>
          {mode !== 'reset' && (
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              autoComplete={demo ? 'off' : 'email'}
              keyboardType="email-address"
              editable={!busy && !locked}
            />
          )}
          {(mode === 'login' || newPassword) && (
            <Field
              password
              label={mode === 'reset' ? 'New password' : 'Password'}
              autoComplete={demo ? 'off' : newPassword ? 'new-password' : 'current-password'}
              placeholder={newPassword ? 'At least 10 characters' : 'Enter your password'}
              value={password}
              onChangeText={setPassword}
              editable={!busy}
              onSubmitEditing={mode === 'login' ? () => submit() : undefined}
            />
          )}
          {newPassword && (
            <Field
              password
              label="Confirm password"
              placeholder="Repeat your password"
              autoComplete={demo ? 'off' : 'new-password'}
              value={confirm}
              onChangeText={setConfirm}
              editable={!busy}
              onSubmitEditing={() => submit()}
            />
          )}
          <FormError message={error} />
          <Button label={action} busy={busy} onPress={() => submit()} />
        </>
      )}
      {mode === 'login' && !sent && (
        <View>
          <TextLink label="Forgot password?" href="/forgot-password" />
          <TextLink label="Resend verification email" href="/verify" />
          <TextLink label="Create an account" href="/register" />
        </View>
      )}
      {canLeave && mode !== 'login' && <TextLink label="Back to login" href="/login" />}
      {!canLeave && <SignOut />}
    </AccountPage>
  );
}
