import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CategoryOptions } from '@/components/Category';
import { Button, Chip, Copy } from '@/components/ui';
import type { CommunityRow } from '@/services/supabase/communities';
import type { LiveEvent } from '@/services/supabase/events';
import { colors, fonts, layout } from '@/theme/tokens.json';
import type { Category } from '@/types/domain';

export type EventFormValues = {
  title: string;
  description: string;
  category: Category;
  neighbourhood: string;
  locationLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number | null;
  communityId?: string;
};

function defaultDate() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toDateInput(iso?: string) {
  if (!iso) return defaultDate();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return defaultDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toTimeInput(iso: string | undefined, fallback: string) {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function EventFormDialog({
  visible,
  heading,
  submitLabel,
  defaultNeighbourhood,
  defaultCommunityId,
  initial,
  communities = [],
  onClose,
  onSubmit,
}: {
  visible: boolean;
  heading: string;
  submitLabel: string;
  defaultNeighbourhood: string;
  defaultCommunityId?: string;
  initial?: LiveEvent;
  communities?: CommunityRow[];
  onClose: () => void;
  onSubmit: (values: EventFormValues) => Promise<void>;
}) {
  const [baseline] = useState(() => ({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    category: (initial?.category ?? 'Cleanup') as Category,
    neighbourhood: initial?.neighbourhood ?? defaultNeighbourhood,
    locationLabel: initial?.location_label ?? '',
    dateText: toDateInput(initial?.starts_at),
    startTime: toTimeInput(initial?.starts_at, '08:00'),
    endTime: toTimeInput(initial?.ends_at, '10:00'),
    capacityText: initial?.capacity ? String(initial.capacity) : '',
    communityId: initial?.community_id ?? defaultCommunityId,
  }));
  const [title, setTitle] = useState(baseline.title);
  const [description, setDescription] = useState(baseline.description);
  const [category, setCategory] = useState<Category>(baseline.category);
  const [neighbourhood, setNeighbourhood] = useState(baseline.neighbourhood);
  const [locationLabel, setLocationLabel] = useState(baseline.locationLabel);
  const [dateText, setDateText] = useState(baseline.dateText);
  const [startTime, setStartTime] = useState(baseline.startTime);
  const [endTime, setEndTime] = useState(baseline.endTime);
  const [capacityText, setCapacityText] = useState(baseline.capacityText);
  const [communityId, setCommunityId] = useState<string | undefined>(baseline.communityId);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isDirty =
    title !== baseline.title ||
    description !== baseline.description ||
    category !== baseline.category ||
    neighbourhood !== baseline.neighbourhood ||
    locationLabel !== baseline.locationLabel ||
    dateText !== baseline.dateText ||
    startTime !== baseline.startTime ||
    endTime !== baseline.endTime ||
    capacityText !== baseline.capacityText ||
    communityId !== baseline.communityId;

  function requestClose() {
    if (busy) return;
    if (isDirty) setConfirmDiscard(true);
    else onClose();
  }

  async function submit() {
    if (busy) return;
    setError('');
    if (title.trim().length < 3) {
      setError('Enter an event title (at least 3 characters).');
      return;
    }
    if (description.trim().length < 10) {
      setError('Add a clear description (at least 10 characters).');
      return;
    }
    if (neighbourhood.trim().length < 2) {
      setError('Enter a neighborhood name.');
      return;
    }
    if (locationLabel.trim().length < 3) {
      setError('Enter a meeting point or landmark.');
      return;
    }
    const startDate = new Date(`${dateText.trim()}T${startTime.trim()}:00`);
    const endDate = new Date(`${dateText.trim()}T${endTime.trim()}:00`);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setError('Use YYYY-MM-DD for date and HH:MM (24-hour) for times.');
      return;
    }
    if (endDate <= startDate) {
      setError('End time must be after start time.');
      return;
    }
    let capacity: number | null = null;
    if (capacityText.trim()) {
      const parsed = Number(capacityText.trim());
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5000) {
        setError('Participant limit must be a whole number between 1 and 5000.');
        return;
      }
      capacity = parsed;
    }
    setBusy(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        category,
        neighbourhood: neighbourhood.trim(),
        locationLabel: locationLabel.trim(),
        startsAt: startDate.toISOString(),
        endsAt: endDate.toISOString(),
        capacity,
        communityId,
      });
    } catch {
      setError('Could not save this event. Check the details and try again.');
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
              <Copy variant="heading">{heading}</Copy>
              <TextInput
                accessibilityLabel="Event title"
                placeholder="Event title (e.g. Sunday park sweep)"
                placeholderTextColor={colors.muted}
                value={title}
                onChangeText={setTitle}
                maxLength={100}
                className="min-h-target rounded-control border border-line px-3.5 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 15 }}
              />
              <TextInput
                accessibilityLabel="Event description"
                placeholder="What should participants expect or bring?"
                placeholderTextColor={colors.muted}
                value={description}
                onChangeText={setDescription}
                maxLength={1000}
                multiline
                className="min-h-24 rounded-control border border-line p-3 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 15 }}
              />
              <Copy variant="label">Category</Copy>
              <View className="flex-row flex-wrap gap-x-1.5">
                <CategoryOptions value={category} onChange={setCategory} />
              </View>
              <TextInput
                accessibilityLabel="Event neighborhood"
                placeholder="Neighborhood"
                placeholderTextColor={colors.muted}
                value={neighbourhood}
                onChangeText={setNeighbourhood}
                maxLength={64}
                className="min-h-target rounded-control border border-line px-3.5 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 15 }}
              />
              <TextInput
                accessibilityLabel="Meeting point"
                placeholder="Meeting point or landmark"
                placeholderTextColor={colors.muted}
                value={locationLabel}
                onChangeText={setLocationLabel}
                maxLength={120}
                className="min-h-target rounded-control border border-line px-3.5 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 15 }}
              />
              <View className="gap-2">
                <View>
                  <Copy variant="small" tone="muted">Date (YYYY-MM-DD)</Copy>
                  <TextInput
                    accessibilityLabel="Event date"
                    value={dateText}
                    onChangeText={setDateText}
                    placeholder="2026-12-31"
                    placeholderTextColor={colors.muted}
                    className="min-h-target rounded-control border border-line px-3 text-ink"
                    style={{ fontFamily: fonts.regular, fontSize: 15 }}
                  />
                </View>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Copy variant="small" tone="muted">Start (HH:MM)</Copy>
                    <TextInput
                      accessibilityLabel="Start time"
                      value={startTime}
                      onChangeText={setStartTime}
                      placeholder="08:00"
                      placeholderTextColor={colors.muted}
                      className="min-h-target rounded-control border border-line px-3 text-ink"
                      style={{ fontFamily: fonts.regular, fontSize: 15 }}
                    />
                  </View>
                  <View className="flex-1">
                    <Copy variant="small" tone="muted">End (HH:MM)</Copy>
                    <TextInput
                      accessibilityLabel="End time"
                      value={endTime}
                      onChangeText={setEndTime}
                      placeholder="10:00"
                      placeholderTextColor={colors.muted}
                      className="min-h-target rounded-control border border-line px-3 text-ink"
                      style={{ fontFamily: fonts.regular, fontSize: 15 }}
                    />
                  </View>
                </View>
              </View>
              <TextInput
                accessibilityLabel="Participant limit"
                placeholder="Participant limit (optional)"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                value={capacityText}
                onChangeText={setCapacityText}
                maxLength={4}
                className="min-h-target rounded-control border border-line px-3.5 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 15 }}
              />
              {!initial && !defaultCommunityId && communities.length > 0 && (
                <View className="gap-1.5">
                  <Copy variant="label">Community (optional)</Copy>
                  <View className="flex-row flex-wrap gap-x-1.5">
                    <Chip
                      label="City event"
                      selected={!communityId}
                      onPress={() => setCommunityId(undefined)}
                    />
                    {communities.map((comm) => (
                      <Chip
                        key={comm.id}
                        label={comm.name}
                        selected={communityId === comm.id}
                        onPress={() => setCommunityId(comm.id)}
                      />
                    ))}
                  </View>
                </View>
              )}
              {!!error && (
                <Copy accessibilityRole="alert" tone="danger">
                  {error}
                </Copy>
              )}
              <Button label={submitLabel} busy={busy} onPress={() => void submit()} />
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
              <Copy tone="muted">Your unsaved event details will be lost.</Copy>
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
