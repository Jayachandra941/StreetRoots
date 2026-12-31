import { ImagePlus, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Chip, Copy } from '@/components/ui';
import { LocationAutocompleteField } from '@/components/LocationAutocompleteField';
import { codeOf, errorMessage } from '@/features/auth/rules';
import { usePhotoPicker } from '@/features/create/usePhotoPicker';
import {
  interests,
  toggleInterest,
  validateStep,
  type Details,
  type Interest,
} from '@/features/onboarding/model';
import { thumbnail } from '@/features/onboarding/thumbnail';
import { updateProfile } from '@/services/supabase/profiles';
import { colors, fonts, layout } from '@/theme/tokens.json';
import type { Account } from '@/types/database';

export function EditProfileDialog({
  visible,
  account,
  onClose,
  onSaved,
}: {
  visible: boolean;
  account: Account;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [initial] = useState<Details>(() => ({
    fullName: account.full_name,
    username: account.username,
    bio: account.bio,
    avatar: account.avatar_base64,
    state: account.state,
    city: account.city,
    neighbourhood: account.neighbourhood,
    interests: account.user_interests.map((item) => item.interest as Interest),
  }));
  const [draft, setDraft] = useState<Details>(initial);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = usePhotoPicker();

  const isDirty =
    draft.fullName !== initial.fullName ||
    draft.username !== initial.username ||
    draft.bio !== initial.bio ||
    draft.avatar !== initial.avatar ||
    draft.state !== initial.state ||
    draft.city !== initial.city ||
    draft.neighbourhood !== initial.neighbourhood ||
    [...draft.interests].sort().join('|') !== [...initial.interests].sort().join('|');

  function requestClose() {
    if (busy) return;
    if (isDirty) setConfirmDiscard(true);
    else onClose();
  }

  function edit(patch: Partial<Details>) {
    setDraft((current) => ({ ...current, ...patch }));
    setError('');
    picker.clearError();
  }

  async function pickAvatar() {
    if (busy || picker.busy) return;
    const uri = await picker.pickPhoto();
    if (!uri) return;
    setBusy(true);
    try {
      edit({ avatar: await thumbnail(uri) });
    } catch {
      setError('Could not prepare this picture. Choose another image.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (busy || picker.busy) return;
    for (let step = 0; step < 3; step++) {
      const problem = validateStep(draft, step);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setBusy(true);
    setError('');
    try {
      await updateProfile(account.id, draft);
      onSaved();
    } catch (err) {
      setError(
        codeOf(err) === '23505'
          ? 'That username is already taken. Try a different one.'
          : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (confirmDiscard) setConfirmDiscard(false);
        else requestClose();
      }}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(23,35,28,0.55)' }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: 'center',
              alignItems: 'center',
              padding: 16,
            }}
          >
            <View
              accessibilityViewIsModal
              className="w-full gap-3 rounded-card bg-white p-5"
              style={{ maxWidth: layout.contentMax }}
            >
              <Copy variant="heading">Edit profile</Copy>
              <View className="flex-row flex-wrap items-center gap-3">
                <View className="h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-mint">
                  {draft.avatar ? (
                    <Image
                      accessibilityLabel="Selected profile picture"
                      source={{ uri: 'data:image/jpeg;base64,' + draft.avatar }}
                      style={{ width: 64, height: 64 }}
                    />
                  ) : (
                    <UserRound size={28} color={colors.forest} />
                  )}
                </View>
                <View className="min-w-36 flex-1 gap-1.5">
                  <Button
                    secondary
                    label={draft.avatar ? 'Change photo' : 'Add photo'}
                    icon={ImagePlus}
                    disabled={busy || picker.busy}
                    onPress={() => void pickAvatar()}
                  />
                  {!!draft.avatar && (
                    <Button
                      secondary
                      label="Remove photo"
                      disabled={busy || picker.busy}
                      onPress={() => edit({ avatar: null })}
                    />
                  )}
                </View>
              </View>
              <View className="gap-1">
                <Copy variant="small" tone="muted">Full name</Copy>
                <TextInput
                  accessibilityLabel="Full name"
                  value={draft.fullName}
                  onChangeText={(fullName) => edit({ fullName })}
                  maxLength={80}
                  className="min-h-target rounded-control border border-line px-3.5 text-ink"
                  style={{ fontFamily: fonts.regular, fontSize: 15 }}
                />
              </View>
              <View className="gap-1">
                <Copy variant="small" tone="muted">Username</Copy>
                <TextInput
                  accessibilityLabel="Username"
                  value={draft.username}
                  onChangeText={(username) => edit({ username })}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={24}
                  className="min-h-target rounded-control border border-line px-3.5 text-ink"
                  style={{ fontFamily: fonts.regular, fontSize: 15 }}
                />
              </View>
              <View className="gap-1">
                <Copy variant="small" tone="muted">Bio (optional)</Copy>
                <TextInput
                  accessibilityLabel="Bio"
                  value={draft.bio}
                  onChangeText={(bio) => edit({ bio })}
                  multiline
                  maxLength={160}
                  className="min-h-20 rounded-control border border-line p-3 text-ink"
                  style={{ fontFamily: fonts.regular, fontSize: 15 }}
                />
              </View>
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
                Suggestions use OpenStreetMap area names only — no GPS or personal details are sent.
              </Copy>
              <Copy variant="label">Interests</Copy>
              <View className="flex-row flex-wrap gap-1.5">
                {interests.map((choice) => (
                  <Chip
                    key={choice}
                    label={choice}
                    selected={draft.interests.includes(choice)}
                    onPress={() => edit({ interests: toggleInterest(draft.interests, choice) })}
                  />
                ))}
              </View>
              {!!(error || picker.error) && (
                <Copy accessibilityRole="alert" tone="danger">
                  {error || picker.error}
                </Copy>
              )}
              <Button label="Save profile" busy={busy} onPress={() => void save()} />
              <Button secondary label="Cancel" disabled={busy} onPress={requestClose} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
        {confirmDiscard && (
          <View
            className="absolute inset-0 items-center justify-center px-5"
            style={{ backgroundColor: 'rgba(23,35,28,0.55)' }}
          >
            <View
              accessibilityViewIsModal
              className="w-full gap-3 rounded-card bg-white p-5"
              style={{ maxWidth: layout.contentMax }}
            >
              <Copy variant="heading">Discard changes?</Copy>
              <Copy tone="muted">Your unsaved profile edits will be lost.</Copy>
              <View className="flex-row gap-2 pt-1">
                <View className="flex-1">
                  <Button
                    secondary
                    label="Keep editing"
                    onPress={() => setConfirmDiscard(false)}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    destructive
                    label="Discard"
                    onPress={() => {
                      setConfirmDiscard(false);
                      onClose();
                    }}
                  />
                </View>
              </View>
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}
