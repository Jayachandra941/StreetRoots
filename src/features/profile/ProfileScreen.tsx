import { router } from 'expo-router';
import { Clock3, MapPin, Pencil, Sprout, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';
import { DiscoveryRow } from '@/components/Discovery';
import { Notice, Page } from '@/components/layout';
import { Avatar, Button, Copy } from '@/components/ui';
import { Landscape } from '@/components/Landscape';
import { PostCard } from '@/components/PostCard';
import { SignOut } from '@/features/auth/controls';
import { useAuth } from '@/state/AuthProvider';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';

export function ProfileScreen() {
  const { access } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const { data, session } = useSession();
  const { profile } = data;
  const contributions = data.activities.filter((post) => post.author.id === profile.id);
  const interested = data.events.filter((event) => session.interested.includes(event.id));
  const metrics = [
    { icon: Sprout, value: profile.trees, label: 'Trees planted' },
    { icon: Trash2, value: profile.wasteKg + ' kg', label: 'Waste cleared' },
    { icon: Clock3, value: profile.hours, label: 'Hours given' },
  ];
  return (
    <Page
      title="Profile"
      right={
        account ? (
          <Copy variant="small" tone="forest">
            My account
          </Copy>
        ) : undefined
      }
    >
      <View className="overflow-hidden rounded-card bg-white">
        <View className="w-full bg-mint" style={{ aspectRatio: 3.1 }}>
          <Landscape />
        </View>
        <View className="-mt-12 gap-2 px-5 pb-5">
          <View className="self-start rounded-full border-4 border-white">
            <Avatar person={profile} size={88} />
          </View>
          <Copy variant="title">{profile.name}</Copy>
          {account && <Copy tone="forest">@{account.username}</Copy>}
          <View className="flex-row items-center gap-1">
            <MapPin size={16} color={colors.forest} />
            <Copy variant="small" tone="forest" style={{ flexShrink: 1 }}>
              {profile.home}
            </Copy>
          </View>
          {!!profile.bio && <Copy>{profile.bio}</Copy>}
          {account && (
            <Copy variant="small" tone="forest">
              {account.user_interests.map((item) => item.interest).join(' · ')}
            </Copy>
          )}
        </View>
      </View>
      {account && (
        <>
          <SignOut />
          <Copy variant="small" tone="muted">
            Your profile is private. Feed posts, groups and events are demo data.
          </Copy>
        </>
      )}
      <Copy variant="heading">My impact</Copy>
      <View className="flex-row flex-wrap gap-y-4 rounded-card bg-white px-2 py-5">
        {metrics.map(({ icon: Icon, value, label }) => (
          <View key={label} className="min-w-20 flex-1 items-center gap-1">
            <Icon size={22} color={colors.forest} />
            <Copy variant="heading" tone="forest">
              {value}
            </Copy>
            <Copy variant="small" tone="muted" style={{ textAlign: 'center' }}>
              {label}
            </Copy>
          </View>
        ))}
      </View>
      {session.draft && (
        <Button
          label="Open private draft"
          icon={Pencil}
          secondary
          onPress={() => router.navigate('/create')}
        />
      )}
      {interested.length > 0 && <Copy variant="heading">Interested this session</Copy>}
      {interested.map((event) => (
        <DiscoveryRow
          key={event.id}
          title={event.title}
          photo={event.photo}
          subtitle={event.when}
          onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
        />
      ))}
      <Copy variant="heading">My contributions</Copy>
      {contributions.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
      {!contributions.length && (
        <Notice title="No contributions yet" message="Your activities will appear here." />
      )}
      {!account && <Button secondary label="Account setup" onPress={() => router.push('/welcome')} />}
    </Page>
  );
}
