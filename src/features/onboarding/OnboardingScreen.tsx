import { router } from 'expo-router';
import { ImagePlus, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { Button, Chip, Copy } from '@/components/ui';
import { LocationAutocompleteField } from '@/components/LocationAutocompleteField';
import { AccountPage, Field, FormError, SignOut } from '@/features/auth/controls';
import { codeOf, errorMessage } from '@/features/auth/rules';
import { usePhotoPicker } from '@/features/create/usePhotoPicker';
import { saveAccount } from '@/services/supabase/profiles';
import { useAuth } from '@/state/AuthProvider';
import { colors } from '@/theme/tokens.json';
import {
  blankDetails,
  interests,
  normaliseDetails,
  steps,
  toggleInterest,
  validateStep,
  type Details,
} from './model';
import { thumbnail } from './thumbnail';

const instructions = [
  'Choose a username and tell us a little about yourself.',
  'Enter area names only. Leave out your home address. We don’t need your GPS location.',
  'Choose one or more ways you’d like to help.',
];

export function OnboardingScreen() {
  const { access, reload } = useAuth();
  const demo = access.stage === 'demo';
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Details>(blankDetails);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const picker = usePhotoPicker();
  const busy = saving || picker.busy;
  const last = step === steps.length - 1;

  function edit(patch: Partial<Details>) {
    setDraft((current) => ({ ...current, ...patch }));
    setError(undefined);
    picker.clearError();
  }

  async function chooseAvatar() {
    if (busy) return;
    const uri = await picker.pickPhoto();
    if (!uri) return;
    setSaving(true);
    try {
      edit({ avatar: await thumbnail(uri) });
    } catch {
      setError('Couldn’t prepare this picture. Choose another image.');
    } finally {
      setSaving(false);
    }
  }

  function previous() {
    if (busy) return;
    setError(undefined);
    picker.clearError();
    if (step > 0) setStep(step - 1);
    else if (demo) router.replace('/welcome');
  }

  async function next() {
    if (busy) return;
    for (let index = 0; index <= step; index++) {
      const problem = validateStep(draft, index);
      if (problem) {
        setStep(index);
        setError(problem);
        return;
      }
    }
    setError(undefined);
    if (!last) {
      setDraft(normaliseDetails(draft));
      setStep(step + 1);
      return;
    }
    if (demo) {
      router.replace('/welcome');
      return;
    }
    if (access.stage !== 'onboarding') return;
    setSaving(true);
    try {
      await saveAccount(access.id, draft);
      reload();
    } catch (err) {
      if (codeOf(err) === '23505') setStep(0);
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountPage
      key={step}
      title={steps[step]!}
      subtitle={instructions[step]!}
      onBack={step === 0 && !demo ? false : previous}
    >
      <View className="gap-2">
        <Copy variant="small" tone="forest">
          Step {step + 1} of {steps.length}
          {demo ? ' · Preview only. Nothing will be saved.' : ''}
        </Copy>
        <View className="flex-row gap-2">
          {steps.map((item, index) => (
            <View
              key={item}
              className="h-1.5 flex-1 rounded-full"
              style={{ backgroundColor: index <= step ? colors.forest : colors.line }}
            />
          ))}
        </View>
      </View>
      {step === 0 && (
        <>
          <View className="flex-row flex-wrap items-center gap-3">
            <View className="h-20 w-20 items-center justify-center rounded-full bg-mint">
              {draft.avatar ? (
                <Image
                  accessibilityLabel="Selected profile picture"
                  source={{ uri: 'data:image/jpeg;base64,' + draft.avatar }}
                  style={{ width: 80, height: 80, borderRadius: 40 }}
                />
              ) : (
                <UserRound size={34} color={colors.forest} />
              )}
            </View>
            <View className="min-w-36 flex-1 gap-1">
              <Button
                label={draft.avatar ? 'Change picture' : 'Add picture'}
                icon={ImagePlus}
                secondary
                onPress={chooseAvatar}
                disabled={busy}
              />
              {draft.avatar ? (
                <Button
                  label="Remove picture"
                  secondary
                  onPress={() => edit({ avatar: null })}
                  disabled={busy}
                />
              ) : (
                <Copy variant="small" tone="muted">
                  Optional
                </Copy>
              )}
            </View>
          </View>
          <Field
            label="Full name"
            value={draft.fullName}
            onChangeText={(fullName) => edit({ fullName })}
            placeholder="Your name"
            autoCapitalize="words"
            maxLength={80}
            autoComplete={demo ? 'off' : 'name'}
          />
          <Field
            label="Username"
            value={draft.username}
            onChangeText={(username) => edit({ username })}
            placeholder="e.g. green_walker"
            maxLength={24}
          />
          <Copy variant="small" tone="muted">
            Use 3–24 letters, numbers or underscores. Start with a letter.{' '}
            {demo
              ? 'Availability isn’t checked in the demo.'
              : 'Availability is checked when you finish.'}
          </Copy>
          <Field
            label="Bio (optional)"
            value={draft.bio}
            onChangeText={(bio) => edit({ bio })}
            multiline
            maxLength={160}
            autoCapitalize="sentences"
            placeholder="What brings you to StreetRoots?"
            textAlignVertical="top"
          />
        </>
      )}
      {step === 1 && (
        <>
          <LocationAutocompleteField
            kind="state"
            label="State"
            value={draft.state}
            placeholder="Karnataka"
            onChangeText={(value) => edit({ state: value })}
            onSelect={(item) => edit({ state: item.state ?? item.label })}
          />
          <LocationAutocompleteField
            kind="city"
            label="City"
            value={draft.city}
            stateContext={draft.state}
            placeholder="Bengaluru"
            onChangeText={(value) => edit({ city: value })}
            onSelect={(item) =>
              edit({
                city: item.city ?? item.label,
                ...(item.state ? { state: item.state } : {}),
              })
            }
          />
          <LocationAutocompleteField
            kind="neighbourhood"
            label="Neighbourhood"
            value={draft.neighbourhood}
            cityContext={draft.city}
            stateContext={draft.state}
            placeholder="Indiranagar"
            onChangeText={(value) => edit({ neighbourhood: value })}
            onSelect={(item) =>
              edit({
                neighbourhood: item.neighbourhood ?? item.label,
                ...(item.city ? { city: item.city } : {}),
                ...(item.state ? { state: item.state } : {}),
              })
            }
          />
          <Copy variant="small" tone="muted">
            Select a suggestion to avoid spelling mismatches with neighbours. Place search uses OpenStreetMap area names only — no GPS or personal details are sent.
          </Copy>
        </>
      )}
      {step === 2 && (
        <>
          <View className="flex-row flex-wrap gap-2">
            {interests.map((choice) => (
              <Chip
                key={choice}
                label={choice}
                selected={draft.interests.includes(choice)}
                onPress={() => edit({ interests: toggleInterest(draft.interests, choice) })}
              />
            ))}
          </View>
          <View className="gap-1 rounded-card bg-white p-4">
            <Copy variant="label">{draft.fullName}</Copy>
            <Copy tone="forest">@{draft.username}</Copy>
            <Copy tone="muted">
              {draft.neighbourhood}, {draft.city}, {draft.state}
            </Copy>
            {!!draft.bio && <Copy>{draft.bio}</Copy>}
          </View>
        </>
      )}
      <FormError message={error ?? picker.error} />
      <Button
        label={!last ? 'Continue' : demo ? 'Exit preview' : 'Save profile'}
        busy={busy}
        onPress={next}
      />
      {!demo && <SignOut />}
    </AccountPage>
  );
}
