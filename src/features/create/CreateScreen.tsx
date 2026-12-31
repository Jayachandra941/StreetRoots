import { router } from 'expo-router';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { Eye, ImagePlus, Pencil, X } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Image, Pressable, TextInput, View } from 'react-native';
import { ActivityPhoto } from '@/components/ActivityPhoto';
import { CategoryBadge, CategoryOptions } from '@/components/Category';
import { Page } from '@/components/layout';
import { Button, Chip, ConfirmDialog, Copy, IconButton } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors, fonts } from '@/theme/tokens.json';
import type { Draft } from '@/types/domain';
import { descriptionLimit, newDraft, validateDraft } from './draft';
import { releasePhoto, usePhotoPicker } from './usePhotoPicker';
import { useAuth } from '@/state/AuthProvider';
import { listCommunities, type CommunityRow } from '@/services/supabase/communities';
import { createSocialPost } from '@/services/supabase/social';

export function CreateScreen() {
  const { session, data, area, dispatch } = useSession();
  const { access } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const [preview, setPreview] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [validation, setValidation] = useState<string>();
  const [publishing, setPublishing] = useState(false);
  const [communities, setCommunities] = useState<CommunityRow[]>([]);
  const [publishError, setPublishError] = useState('');
  const { busy, error, pickPhoto, clearError } = usePhotoPicker();
  const draft = session.draft ?? newDraft(area.id);
  const selectedArea = data.areas.find((item) => item.id === draft.areaId);

  useScreenFocus(
    useCallback(() => {
      if (!account) return;
      let active = true;
      void listCommunities(account.city).then(
        (items) => {
          if (active) setCommunities(items);
        },
        () => {
          if (active) setCommunities([]);
        },
      );
      return () => {
        active = false;
      };
    }, [account]),
  );

  function update(change: Partial<Draft>) {
    setValidation(undefined);
    clearError();
    setConfirmClear(false);
    dispatch({ type: 'draft', value: { ...draft, ...change } });
  }

  function changePhoto(key: 'before' | 'after', uri?: string) {
    if (draft[key] !== uri) releasePhoto(draft[key]);
    update({ [key]: uri });
  }

  function clearDraft() {
    releasePhoto(draft.before);
    releasePhoto(draft.after);
    dispatch({ type: 'draft' });
    setValidation(undefined);
    clearError();
    setConfirmClear(false);
  }

  function showPreview() {
    const problem = validateDraft(draft);
    setValidation(problem);
    if (!problem) setPreview(true);
  }

  async function publish() {
    if (!account) return;
    setPublishing(true);
    setPublishError('');
    try {
      await createSocialPost({
        category: draft.category,
        text: draft.description,
        communityId: draft.communityId,
        beforeImageUri: draft.before,
        afterImageUri: draft.after,
      });
      clearDraft();
      setPreview(false);
      router.replace('/');
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      const message =
        error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
          ? error.message
          : '';
      setPublishError(
        code === '42501' && message.toLowerCase().includes('row-level security')
          ? 'Your account session changed before the post was saved. Refresh and try again.'
          : code === '42501'
            ? 'The feed database denied this request. Try again, and contact support if it continues.'
          : 'Publishing failed. Check your connection and try again.',
      );
    } finally {
      setPublishing(false);
    }
  }

  if (preview) {
    return (
      <Page key="preview" title="Post preview">
        <View className="gap-3 rounded-card bg-white p-4">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Copy variant="label">{account?.neighbourhood ?? selectedArea?.name}</Copy>
            <CategoryBadge category={draft.category} />
          </View>
          {!!draft.after && (
            <ActivityPhoto
              label="Draft"
              before={draft.before ? { uri: draft.before } : undefined}
              after={{ uri: draft.after }}
            />
          )}
          <Copy>{draft.description.trim()}</Copy>
        </View>
        <Copy tone="muted">
          {draft.communityId
            ? 'This post will be shared only with members who can access the selected community.'
            : 'This post will be shared in your city feed.'}
        </Copy>
        {!!publishError && <Copy accessibilityRole="alert" tone="danger">{publishError}</Copy>}
        {account ? (
          <Button label="Publish post" busy={publishing} onPress={() => void publish()} />
        ) : (
          <Copy tone="muted">Publishing is unavailable in Demo mode.</Copy>
        )}
        <Button
          label="Edit draft"
          icon={Pencil}
          disabled={publishing}
          onPress={() => setPreview(false)}
        />
      </Page>
    );
  }

  return (
    <Page key="edit" title="Create a post">
      <Copy tone="muted">
        {account
          ? 'Your draft stays private on this device until you publish it.'
          : 'Your draft stays in this session. Nothing is uploaded.'}
      </Copy>
      <View className="gap-2">
        <Copy variant="label">Activity</Copy>
        <View className="flex-row flex-wrap gap-x-2">
          <CategoryOptions value={draft.category} onChange={(category) => update({ category })} />
        </View>
      </View>
      <View className="gap-2">
        <Copy variant="label">Photos</Copy>
        <View className="flex-row flex-wrap gap-3">
          {(['before', 'after'] as const).map((key) => {
            const uri = draft[key];
            const label = key === 'before' ? 'Before (optional)' : 'After (optional)';
            return (
              <View key={key} style={{ flexGrow: 1, flexBasis: '44%', minWidth: 116 }}>
                <Pressable
                  className="min-h-32 items-center justify-center gap-2 overflow-hidden rounded-media border border-dashed border-sage bg-white p-3 active:opacity-70"
                  accessibilityRole="button"
                  accessibilityLabel={(uri ? 'Replace ' : 'Choose ') + key + ' photo'}
                  disabled={busy}
                  onPress={async () => {
                    const photo = await pickPhoto();
                    if (photo) changePhoto(key, photo);
                  }}
                >
                  {uri ? (
                    <Image
                      source={{ uri }}
                      className="rounded-control"
                      style={{ width: '100%', height: 96 }}
                    />
                  ) : (
                    <ImagePlus size={26} color={colors.forest} />
                  )}
                  <Copy variant="small" tone="forest" style={{ textAlign: 'center' }}>
                    {label}
                  </Copy>
                </Pressable>
                {!!uri && (
                  <View className="absolute right-1 top-1 rounded-full bg-white">
                    <IconButton
                      label={'Remove ' + key + ' photo'}
                      icon={X}
                      onPress={() => changePhoto(key)}
                    />
                  </View>
                )}
              </View>
            );
          })}
        </View>
        {!!error && (
          <Copy accessibilityRole="alert" tone="danger">
            {error}
          </Copy>
        )}
      </View>
      <View className="gap-2">
        <Copy variant="label">Description</Copy>
        <TextInput
          accessibilityLabel="Activity description"
          multiline
          maxLength={descriptionLimit}
          textAlignVertical="top"
          value={draft.description}
          placeholder="What changed on your street?"
          placeholderTextColor={colors.muted}
          onChangeText={(description) => update({ description })}
          className="min-h-28 rounded-control border border-line bg-white p-3.5 text-ink"
          style={{ fontFamily: fonts.regular, fontSize: 16 }}
        />
        <Copy variant="small" tone="muted" style={{ textAlign: 'right' }}>
          {draft.description.length}/{descriptionLimit}
        </Copy>
      </View>
      {account ? (
        <View className="gap-2">
          <Copy variant="label">Neighborhood</Copy>
          <Copy variant="small" tone="muted">{account.neighbourhood}</Copy>
        </View>
      ) : (
        <View className="gap-2">
          <Copy variant="label">Neighborhood</Copy>
          <View className="flex-row flex-wrap gap-x-2">
            {data.areas.map((item) => (
              <Chip
                key={item.id}
                label={item.name}
                selected={item.id === draft.areaId}
                onPress={() => update({ areaId: item.id })}
              />
            ))}
          </View>
        </View>
      )}
      {account && (
        <View className="gap-2">
          <Copy variant="label">Community (optional)</Copy>
          <View className="flex-row flex-wrap gap-x-2">
            <Chip
              label="City feed"
              selected={!draft.communityId}
              onPress={() => update({ communityId: undefined })}
            />
            {communities.map((community) => (
              <Chip
                key={community.id}
                label={community.name}
                selected={draft.communityId === community.id}
                onPress={() => update({ communityId: community.id })}
              />
            ))}
          </View>
        </View>
      )}
      {!!validation && (
        <Copy accessibilityRole="alert" tone="danger">
          {validation}
        </Copy>
      )}
      <Button label="Preview post" icon={Eye} onPress={showPreview} />
      {session.draft && (
        <Button secondary label="Clear draft" onPress={() => setConfirmClear(true)} />
      )}
      <ConfirmDialog
        visible={confirmClear}
        title="Discard this draft?"
        message="Your draft text and attached photos will be removed from this device."
        confirmLabel="Discard draft"
        cancelLabel="Keep editing"
        onConfirm={clearDraft}
        onCancel={() => setConfirmClear(false)}
      />
    </Page>
  );
}
