import { router } from 'expo-router';
import { CheckCircle2, Circle, MailCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Notice } from '@/components/layout';
import { Button, Copy } from '@/components/ui';
import { changePassword, isExpoGo, logIn, register, requestLink } from '@/services/supabase/auth';
import { useAuth } from '@/state/AuthProvider';
import { colors } from '@/theme/tokens.json';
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
  const expoGoEmailNotice =
    !demo && isExpoGo() && (mode === 'register' || mode === 'verify' || mode === 'forgot');
  const locked = access.stage === 'verify';
  const [email, setEmail] = useState(locked ? access.email : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<'forgot' | 'verify'>();
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [title, subtitle, action] = content[mode];
  const newPassword = mode === 'register' || mode === 'reset';
  const passwordLengthOk = password.trim().length >= 6 && password.length <= 128;
  const passwordMatches = confirm.length > 0 && confirm === password;
  const passwordNotBlank = password.trim().length > 0;
  const canLeave = !locked && mode !== 'reset';

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!passwordUpdated) return;
    const timer = setTimeout(reload, 700);
    return () => clearTimeout(timer);
  }, [passwordUpdated, reload]);

  async function submit(resend?: 'forgot' | 'verify') {
    if (busy || (resend && cooldown > 0)) return;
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
        const result = await register(email, password);
        if (result === 'exists') {
          setError('This email is already registered. Log in or reset your password instead.');
          return;
        }
        if (result === 'verify') {
          setSent('verify');
          setCooldown(60);
        }
      } else if (operation === 'reset') {
        await changePassword(password);
        setPasswordUpdated(true);
      } else {
        await requestLink(email, operation);
        setSent(operation);
        setCooldown(60);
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
      {expoGoEmailNotice && (
        <Notice
          title="Open email links on web or a native build"
          message="Expo Go cannot open streetroots:// email links (they show a blank browser page). Confirm your email or reset your password on the web app, or install a StreetRoots native build — then log in here."
        />
      )}
      {sent ? (
        <View className="gap-3">
          <Notice
            icon={MailCheck}
            title={sent === 'verify' ? 'Email verification' : 'Password recovery'}
            message={
              sent === 'verify' && mode === 'register'
                ? 'We sent a verification link to your email (check your spam folder too). Open the latest email in this exact browser window.'
                : sent === 'verify'
                  ? 'If an unverified account exists for this email, a new verification link will arrive shortly (check spam too). Already verified? Log in instead.'
                  : 'If an account exists for this email, a password reset link will arrive shortly (check spam too). No link is sent for unregistered emails. Open the latest email in this exact browser window.'
            }
          />
          <FormError message={error} />
          <Button
            label={cooldown > 0 ? `Request another link (${cooldown}s)` : 'Request another link'}
            busy={busy}
            disabled={cooldown > 0}
            secondary
            onPress={() => submit(sent)}
          />
        </View>
      ) : passwordUpdated ? (
        <Notice
          title="Password updated"
          message="Your new password is saved. Opening your account…"
        />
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
              placeholder={newPassword ? 'At least 6 characters' : 'Enter your password'}
              value={password}
              onChangeText={setPassword}
              editable={!busy}
              onSubmitEditing={mode === 'login' ? () => submit() : undefined}
            />
          )}
          {newPassword && (
            <>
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
              <View className="gap-1.5 rounded-card border border-line bg-white p-3.5">
                {[
                  { label: '6 to 128 characters', met: passwordLengthOk },
                  {
                    label: 'Not just spaces',
                    met: password.length > 0 && passwordNotBlank,
                  },
                  { label: 'Both passwords match', met: passwordMatches },
                ].map((rule) => {
                  const Icon = rule.met ? CheckCircle2 : Circle;
                  return (
                    <View
                      key={rule.label}
                      className="flex-row items-center gap-2"
                      accessibilityState={{ checked: rule.met }}
                    >
                      <Icon
                        size={16}
                        color={rule.met ? colors.forest : colors.muted}
                        strokeWidth={2}
                      />
                      <Copy variant="small" tone={rule.met ? 'forest' : 'muted'}>
                        {rule.label}
                      </Copy>
                    </View>
                  );
                })}
              </View>
            </>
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
      {mode === 'register' && !sent && !!error && error.includes('already registered') && (
        <TextLink label="Forgot password?" href="/forgot-password" />
      )}
      {canLeave && mode !== 'login' && <TextLink label="Back to login" href="/login" />}
      {!canLeave && <SignOut />}
    </AccountPage>
  );
}
