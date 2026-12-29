import { useState } from 'react';
import { View } from 'react-native';
import { AreaPicker } from '@/components/Discovery';
import { Notice, Page } from '@/components/layout';
import { Chip, Copy, SearchField } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { localFirst, matches } from '@/utils/discovery';
import { GroupRow } from './GroupRow';

export function CommunityScreen() {
  const { data, session, area } = useSession();
  const [query, setQuery] = useState('');
  const [following, setFollowing] = useState(false);
  const groups = localFirst(data.groups, area.id).filter(
    (group) =>
      (!following || session.following.includes(group.id)) &&
      matches(query, group.name, group.description),
  );
  return (
    <Page title="Community">
      <View className="-mt-4">
        <AreaPicker />
      </View>
      <SearchField value={query} onChange={setQuery} placeholder="Search communities" />
      <View className="flex-row flex-wrap gap-2">
        <Chip label="All groups" selected={!following} onPress={() => setFollowing(false)} />
        <Chip label="Following" selected={following} onPress={() => setFollowing(true)} />
      </View>
      <Copy variant="heading">{following ? 'Following' : 'Local groups'}</Copy>
      {groups.map((group) => (
        <GroupRow key={group.id} group={group} />
      ))}
      {!groups.length && (
        <Notice
          title={query ? 'No groups found' : 'No followed groups'}
          message={query ? 'Try a shorter search.' : 'Open a group and tap Follow to add it here.'}
          action={{
            label: 'Show all groups',
            onPress: () => {
              setFollowing(false);
              setQuery('');
            },
          }}
        />
      )}
    </Page>
  );
}
