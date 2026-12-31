import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Check, MapPin, Pencil, Star, Trash2, Users } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { CategoryBadge } from '@/components/Category';
import { eventStatusLabel, formatEventWindow } from '@/components/EventCard';
import { goBack, Missing, Notice, Page } from '@/components/layout';
import { CommunityDetailSkeleton } from '@/components/Skeleton';
import { Button, ConfirmDialog, Copy } from '@/components/ui';
import { backend } from '@/config/env';
import { GroupRow } from '@/features/community/GroupRow';
import { EventFormDialog, type EventFormValues } from '@/features/explore/EventFormDialog';
import {
  deleteEvent,
  getEventById,
  joinEvent,
  leaveEvent,
  subscribeToEvent,
  updateEvent,
  type LiveEvent,
} from '@/services/supabase/events';
import { useAuth } from '@/state/AuthProvider';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';

function LiveEventDetail({ eventId }: { eventId: string }) {
  const { access } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const [event, setEvent] = useState<LiveEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const next = await getEventById(eventId);
      setEvent(next);
      if (!next) setError('This event is unavailable or you no longer have access to it.');
    } catch {
      setError('Could not load this event. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    const unsub = subscribeToEvent(eventId, () => void load());
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, [eventId, load]);

  if (loading) {
    return (
      <Page title="Event details" detail>
        <CommunityDetailSkeleton />
      </Page>
    );
  }

  if (!event) {
    return (
      <Page title="Event details" detail>
        <Notice
          title="Event unavailable"
          message={error || 'This event could not be found.'}
          action={{ label: 'Try again', onPress: () => void load() }}
        />
      </Page>
    );
  }

  const currentEvent = event;
  const isOrganizer = account?.id === currentEvent.organizer_id;
  const status = eventStatusLabel(currentEvent);
  const isFull =
    currentEvent.capacity !== null &&
    currentEvent.participant_count >= currentEvent.capacity &&
    !currentEvent.joined_by_me;
  const canJoin = status === 'Upcoming' && (!isFull || currentEvent.joined_by_me);

  async function toggleParticipation(joining: boolean) {
    setBusy(true);
    setActionError('');
    try {
      const count = joining
        ? await joinEvent(currentEvent.id)
        : await leaveEvent(currentEvent.id);
      setEvent({
        ...currentEvent,
        joined_by_me: joining,
        participant_count: count,
      });
      if (!joining) setLeaveOpen(false);
    } catch (reason) {
      const msg = reason && typeof reason === 'object' && 'message' in reason ? String(reason.message) : '';
      setActionError(
        msg.toLowerCase().includes('full')
          ? 'This event has reached its participant limit.'
          : msg.toLowerCase().includes('ended')
            ? 'This event has already ended.'
            : 'Could not update your participation. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(values: EventFormValues) {
    await updateEvent(currentEvent.id, values);
    setEditOpen(false);
    await load();
  }

  async function confirmCancel() {
    setBusy(true);
    setActionError('');
    try {
      await updateEvent(currentEvent.id, { status: 'cancelled' });
      setCancelOpen(false);
      await load();
    } catch {
      setActionError('Could not cancel this event. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    setBusy(true);
    setActionError('');
    try {
      await deleteEvent(currentEvent.id);
      setDeleteOpen(false);
      goBack();
    } catch {
      setActionError('Could not delete this event. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="Event details" detail refreshing={loading} onRefresh={() => void load()}>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <CategoryBadge category={currentEvent.category} />
        <View
          className="rounded-full px-3 py-1"
          style={{
            backgroundColor:
              status === 'Cancelled' ? '#FDECEC' : status === 'Past' ? colors.canvas : colors.mint,
          }}
        >
          <Copy
            variant="caption"
            tone={status === 'Cancelled' ? 'danger' : status === 'Past' ? 'muted' : 'forest'}
          >
            {status}
          </Copy>
        </View>
      </View>
      <Copy variant="title">{currentEvent.title}</Copy>
      <View className="gap-3 rounded-card bg-white p-4">
        <View className="flex-row items-center gap-3">
          <CalendarDays color={colors.forest} size={21} />
          <Copy style={{ flex: 1 }}>
            {formatEventWindow(currentEvent.starts_at, currentEvent.ends_at)}
          </Copy>
        </View>
        <View className="flex-row items-center gap-3">
          <MapPin color={colors.forest} size={21} />
          <Copy style={{ flex: 1 }}>
            {currentEvent.location_label} · {currentEvent.neighbourhood}, {currentEvent.city}
          </Copy>
        </View>
        <View className="flex-row items-center gap-3">
          <Users color={colors.forest} size={21} />
          <Copy style={{ flex: 1 }}>
            {currentEvent.participant_count}
            {currentEvent.capacity ? ` / ${currentEvent.capacity}` : ''} participants
          </Copy>
        </View>
        <Copy variant="small" tone="muted">
          Organized by {currentEvent.organizer_name}
          {currentEvent.organizer_username ? ` (@${currentEvent.organizer_username})` : ''}
        </Copy>
      </View>
      <Copy>{currentEvent.description}</Copy>
      {!!currentEvent.community_id && !!currentEvent.community_name && (
        <Pressable
          accessibilityRole="button"
          className="rounded-card border border-line bg-white p-4 active:opacity-70"
          onPress={() =>
            router.push({ pathname: '/groups/[id]', params: { id: currentEvent.community_id! } })
          }
        >
          <Copy variant="small" tone="muted">Community event</Copy>
          <Copy variant="label" tone="forest">{currentEvent.community_name}</Copy>
        </Pressable>
      )}
      {!!actionError && !leaveOpen && !cancelOpen && !deleteOpen && (
        <Copy accessibilityRole="alert" tone="danger">
          {actionError}
        </Copy>
      )}
      {status === 'Upcoming' && (
        <Button
          label={
            currentEvent.joined_by_me
              ? 'Leave event'
              : isFull
                ? 'Event is full'
                : 'Join event'
          }
          selected={currentEvent.joined_by_me}
          secondary={currentEvent.joined_by_me}
          icon={currentEvent.joined_by_me ? Check : Star}
          busy={busy}
          disabled={!canJoin}
          onPress={() => {
            setActionError('');
            if (currentEvent.joined_by_me) setLeaveOpen(true);
            else void toggleParticipation(true);
          }}
        />
      )}
      {isOrganizer && (
        <View className="gap-2 rounded-card bg-white p-4">
          <Copy variant="label">Organizer controls</Copy>
          <Button
            secondary
            label="Edit event"
            icon={Pencil}
            onPress={() => setEditOpen(true)}
          />
          {currentEvent.status === 'scheduled' && (
            <Button
              secondary
              label="Cancel event"
              onPress={() => {
                setActionError('');
                setCancelOpen(true);
              }}
            />
          )}
          <Button
            destructive
            label="Delete event"
            icon={Trash2}
            onPress={() => {
              setActionError('');
              setDeleteOpen(true);
            }}
          />
        </View>
      )}
      {editOpen && (
        <EventFormDialog
          visible
          heading="Edit event"
          submitLabel="Save changes"
          defaultNeighbourhood={currentEvent.neighbourhood}
          initial={currentEvent}
          onClose={() => setEditOpen(false)}
          onSubmit={saveEdit}
        />
      )}
      <ConfirmDialog
        visible={leaveOpen}
        title="Leave event?"
        message="Your spot will be freed up for others. You can rejoin later if space is still available."
        confirmLabel="Leave event"
        busy={busy}
        error={actionError}
        onConfirm={() => void toggleParticipation(false)}
        onCancel={() => {
          setActionError('');
          setLeaveOpen(false);
        }}
      />
      <ConfirmDialog
        visible={cancelOpen}
        title="Cancel this event?"
        message="Participants will be notified and no one else will be able to join."
        confirmLabel="Cancel event"
        busy={busy}
        error={actionError}
        onConfirm={() => void confirmCancel()}
        onCancel={() => {
          setActionError('');
          setCancelOpen(false);
        }}
      />
      <ConfirmDialog
        visible={deleteOpen}
        title="Delete event?"
        message="This permanently removes the event and its participation list."
        confirmLabel="Delete event"
        busy={busy}
        error={actionError}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          setActionError('');
          setDeleteOpen(false);
        }}
      />
    </Page>
  );
}

export function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, session, dispatch } = useSession();
  if (backend.mode === 'live') {
    return <LiveEventDetail eventId={typeof id === 'string' ? id : ''} />;
  }
  const event = data.events.find((item) => item.id === id);
  if (!event) return <Missing title="Event" />;
  const group = data.groups.find((item) => item.id === event.groupId);
  const interested = session.interested.includes(id);
  return (
    <Page title="Event details" detail>
      <Image
        className="rounded-card"
        style={{ width: '100%', height: 'auto', aspectRatio: 1.85 }}
        source={event.photo}
        accessible={false}
      />
      <View className="flex-row">
        <CategoryBadge category={event.category} />
      </View>
      <Copy variant="title">{event.title}</Copy>
      <View className="gap-3 rounded-card bg-white p-4">
        <View className="flex-row items-center gap-3">
          <CalendarDays color={colors.forest} size={21} />
          <Copy style={{ flex: 1 }}>{event.when}</Copy>
        </View>
        <View className="flex-row items-center gap-3">
          <MapPin color={colors.forest} size={21} />
          <Copy style={{ flex: 1 }}>{event.place}</Copy>
        </View>
      </View>
      <Copy>{event.description}</Copy>
      {group && (
        <>
          <Copy variant="label">Hosted by</Copy>
          <GroupRow group={group} />
        </>
      )}
      <Button
        label={interested ? 'Interested this session' : 'Mark as interested'}
        selected={interested}
        icon={interested ? Check : Star}
        secondary={interested}
        onPress={() => dispatch({ type: 'toggle', list: 'interested', id })}
      />
      <Copy tone="muted" variant="small">
        This only saves your interest until the app closes. Event registration is unavailable in the
        demo.
      </Copy>
    </Page>
  );
}
