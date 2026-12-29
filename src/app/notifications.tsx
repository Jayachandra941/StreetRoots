import { router } from 'expo-router';
import { CalendarDays, ChevronRight } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Page } from '@/components/layout';
import { Button, Copy } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';

export default function Notifications() {
  const { data, session, dispatch } = useSession();
  return (
    <Page title="Notifications" detail>
      <Copy tone="muted">Sample event reminders for Bengaluru.</Copy>
      {data.events.map((event) => (
        <Pressable
          key={event.id}
          accessibilityRole="button"
          className="flex-row items-center gap-3 rounded-card bg-white p-4 active:opacity-70"
          onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
        >
          <CalendarDays size={22} color={colors.forest} />
          <View className="flex-1 gap-1">
            <Copy variant="label">{event.title}</Copy>
            <Copy variant="small" tone="muted">
              {event.when}
            </Copy>
          </View>
          <ChevronRight size={19} color={colors.muted} />
        </Pressable>
      ))}
      {session.read ? (
        <Copy variant="small" tone="muted">
          All caught up
        </Copy>
      ) : (
        <Button secondary label="Mark all as read" onPress={() => dispatch({ type: 'read' })} />
      )}
    </Page>
  );
}
