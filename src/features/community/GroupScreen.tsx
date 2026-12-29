import { useLocalSearchParams } from 'expo-router';
import { Check, Plus } from 'lucide-react-native';
import { Image, TextInput, View } from 'react-native';
import { Missing, Notice, Page } from '@/components/layout';
import { Avatar, Button, Copy } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors, fonts } from '@/theme/tokens.json';

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, session, dispatch } = useSession();
  const group = data.groups.find((item) => item.id === id);
  if (!group) return <Missing title="Group" />;
  const following = session.following.includes(id);
  return (
    <Page title="Group chat" detail>
      <View className="gap-3 rounded-card bg-white p-4">
        <View className="flex-row items-center gap-3">
          <Image
            source={group.photo}
            className="rounded-full"
            style={{ width: 56, height: 56 }}
            accessible={false}
          />
          <View className="flex-1">
            <Copy variant="label">{group.name}</Copy>
            <Copy variant="small" tone="muted">
              {group.members} members
            </Copy>
          </View>
        </View>
        <Copy>{group.description}</Copy>
        <Button
          secondary={following}
          selected={following}
          icon={following ? Check : Plus}
          label={following ? 'Following this session' : 'Follow for this session'}
          onPress={() => dispatch({ type: 'toggle', list: 'following', id })}
        />
      </View>
      <Copy variant="label">Sample conversation</Copy>
      {group.messages.map((message) => {
        const mine = message.author.id === data.profile.id;
        return (
          <View
            key={message.id}
            className="flex-row items-end gap-2"
            style={{ justifyContent: mine ? 'flex-end' : 'flex-start' }}
          >
            {!mine && <Avatar person={message.author} size={30} />}
            <View
              className="gap-1 rounded-card px-4 py-3"
              style={{
                maxWidth: '82%',
                backgroundColor: mine ? colors.forest : colors.white,
                borderBottomLeftRadius: mine ? 20 : 4,
                borderBottomRightRadius: mine ? 4 : 20,
              }}
            >
              <Copy tone={mine ? 'mint' : 'forest'} variant="caption">
                {mine ? 'You' : message.author.name} · {message.time}
              </Copy>
              <Copy tone={mine ? 'white' : 'ink'}>{message.body}</Copy>
            </View>
          </View>
        );
      })}
      {!group.messages.length && (
        <Notice title="No messages yet" message="This group has no sample messages." />
      )}
      <TextInput
        multiline
        accessibilityLabel="Private reply draft"
        placeholder="Draft a reply…"
        maxLength={800}
        value={session.replies[id] ?? ''}
        onChangeText={(text) => dispatch({ type: 'reply', text, id })}
        placeholderTextColor={colors.muted}
        textAlignVertical="top"
        className="min-h-20 rounded-control border border-line bg-white p-3.5 text-ink"
        style={{ fontFamily: fonts.regular, fontSize: 16 }}
      />
      <Copy variant="small" tone="muted">
        Private draft for this session. Sending is unavailable in the demo.
      </Copy>
    </Page>
  );
}
