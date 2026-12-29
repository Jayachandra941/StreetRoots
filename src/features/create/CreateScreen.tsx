import { Eye, ImagePlus, Pencil, X } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, TextInput, View } from 'react-native';
import { ActivityPhoto } from '@/components/ActivityPhoto';
import { CategoryBadge, CategoryOptions } from '@/components/Category';
import { Page } from '@/components/layout';
import { Button, Chip, Copy, IconButton } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors, fonts } from '@/theme/tokens.json';
import type { Draft } from '@/types/domain';
import { descriptionLimit, newDraft, validateDraft } from './draft';
import { releasePhoto, usePhotoPicker } from './usePhotoPicker';

export function CreateScreen() {
  const { session, data, area, dispatch } = useSession();
  const [preview, setPreview] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [validation, setValidation] = useState<string>();
  const { busy, error, pickPhoto, clearError } = usePhotoPicker();
  const draft = session.draft ?? newDraft(area.id);
  const selectedArea = data.areas.find((item) => item.id === draft.areaId);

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

  if (preview && draft.after) {
    return (
      <Page key="preview" title="Post preview">
        <View className="gap-3 rounded-card bg-white p-4">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Copy variant="label">{selectedArea?.name}</Copy>
            <CategoryBadge category={draft.category} />
          </View>
          <ActivityPhoto
            label="Draft"
            before={draft.before ? { uri: draft.before } : undefined}
            after={{ uri: draft.after }}
          />
          <Copy>{draft.description.trim()}</Copy>
        </View>
        <Copy tone="muted">
          This draft is visible only to you until the app closes. Publishing is unavailable in the demo.
        </Copy>
        <Button label="Edit draft" icon={Pencil} onPress={() => setPreview(false)} />
      </Page>
    );
  }

  return (
    <Page key="edit" title="Create a post">
      <Copy tone="muted">Your draft stays in this session. Nothing is uploaded.</Copy>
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
            const label = key === 'before' ? 'Before (optional)' : 'After';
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
                {uri && (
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
        {error && (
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
      {validation && (
        <Copy accessibilityRole="alert" tone="danger">
          {validation}
        </Copy>
      )}
      <Button label="Preview post" icon={Eye} onPress={showPreview} />
      {session.draft &&
        (!confirmClear ? (
          <Button secondary label="Clear draft" onPress={() => setConfirmClear(true)} />
        ) : (
          <View className="gap-3 rounded-card bg-white p-4">
            <Copy variant="label">Discard this draft?</Copy>
            <Button secondary label="Keep editing" onPress={() => setConfirmClear(false)} />
            <Button label="Discard draft" onPress={clearDraft} />
          </View>
        ))}
    </Page>
  );
}
