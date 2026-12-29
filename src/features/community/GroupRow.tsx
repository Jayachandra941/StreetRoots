import { router } from 'expo-router';
import { DiscoveryRow } from '@/components/Discovery';
import { useSession } from '@/state/SessionProvider';
import type { Community } from '@/types/domain';

export function GroupRow({ group }: { group: Community }) {
  const { data, session } = useSession();
  const area = data.areas.find((item) => item.id === group.areaId);
  const following = session.following.includes(group.id);
  return (
    <DiscoveryRow
      title={group.name}
      photo={group.photo}
      subtitle={[area?.name, group.members + ' members', following && 'Following']
        .filter(Boolean)
        .join(' · ')}
      onPress={() => router.push({ pathname: '/groups/[id]', params: { id: group.id } })}
    />
  );
}
