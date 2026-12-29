import { useLocalSearchParams } from 'expo-router';
import { CalendarDays, Check, MapPin, Star } from 'lucide-react-native';
import { Image, View } from 'react-native';
import { CategoryBadge } from '@/components/Category';
import { Missing, Page } from '@/components/layout';
import { Button, Copy } from '@/components/ui';
import { GroupRow } from '@/features/community/GroupRow';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';

export function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, session, dispatch } = useSession();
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
