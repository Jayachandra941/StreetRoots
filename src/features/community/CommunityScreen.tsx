import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useScreenFocus } from '@/hooks/useScreenFocus';
import { useCallback, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AreaPicker } from '@/components/Discovery';
import { Notice, Page } from '@/components/layout';
import { CommunityListSkeleton } from '@/components/Skeleton';
import { Button, Chip, Copy, SearchField } from '@/components/ui';
import {
  createCommunity,
  listCommunities,
  listMyMemberships,
  type CommunityRow,
} from '@/services/supabase/communities';
import { useAuth } from '@/state/AuthProvider';
import { useSession } from '@/state/SessionProvider';
import { localFirst, matches } from '@/utils/discovery';
import { colors, fonts } from '@/theme/tokens.json';
import { backend } from '@/config/env';
import { GroupRow } from './GroupRow';

export function CommunityScreen() {
  const { data, session, area } = useSession();
  const { access } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const isLive = backend.mode === 'live';
  const [query, setQuery] = useState('');
  const [following, setFollowing] = useState(false);
  const [communities, setCommunities] = useState<CommunityRow[]>([]);
  const [memberships, setMemberships] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isOpen, setIsOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  const loadGeneration = useRef(0);

  const load = useCallback(async () => {
    if (!account) return;
    const generation = ++loadGeneration.current;
    setLoading(true);
    setError('');
    try {
      const [groups, memberships] = await Promise.all([
        listCommunities(account.city),
        listMyMemberships(account.id),
      ]);
      if (loadGeneration.current === generation) {
        setCommunities(groups);
        setMemberships(memberships);
      }
    } catch {
      if (loadGeneration.current === generation) {
        setError('We couldn’t load real communities. Try again.');
      }
    } finally {
      if (loadGeneration.current === generation) setLoading(false);
    }
  }, [account]);

  useScreenFocus(
    useCallback(() => {
      if (!account) return;
      void load();
      return () => {
        loadGeneration.current++;
      };
    }, [account, load]),
  );

  const groups = (isLive ? [] : localFirst(data.groups, area.id)).filter(
    (group) =>
      (!following || session.following.includes(group.id)) &&
      matches(query, group.name, group.description),
  );
  const visibleCommunities = communities.filter(
    (group) =>
      (!following || memberships.includes(group.id) || group.owner_id === account?.id) &&
      matches(query, group.name, group.description),
  );

  async function saveCommunity() {
    if (!account || name.trim().length < 2) return;
    setSaving(true);
    setCreateError('');
    try {
      await createCommunity({
        ownerId: account.id,
        name,
        description,
        city: account.city,
        isOpen,
      });
      setName('');
      setDescription('');
      setCreateOpen(false);
      await load();
    } catch {
      setCreateError('The community couldn’t be created. Check its details and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page title="Community">
      <View className="-mt-4">
        <AreaPicker />
      </View>
      <SearchField value={query} onChange={setQuery} placeholder="Search communities" />
      <View className="flex-row flex-wrap gap-2">
        <Chip label="All groups" selected={!following} onPress={() => setFollowing(false)} />
        <Chip
          label={isLive ? 'Joined' : 'Following'}
          selected={following}
          onPress={() => setFollowing(true)}
        />
      </View>
      {account && (
        <>
          <View className="flex-row items-center justify-between">
            <Copy variant="heading">Communities</Copy>
            <Button
              label={createOpen ? 'Cancel' : 'Create'}
              secondary
              onPress={() => {
                setCreateError('');
                setCreateOpen((value) => !value);
              }}
            />
          </View>
          {createOpen && (
            <View className="gap-3 rounded-card bg-white p-4">
              <TextInput
                accessibilityLabel="Community name"
                placeholder="Community name"
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setCreateError('');
                }}
                maxLength={100}
                placeholderTextColor={colors.muted}
                className="min-h-target rounded-control border border-line px-3.5 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 16 }}
              />
              <TextInput
                accessibilityLabel="Community description"
                placeholder="What is it for?"
                value={description}
                onChangeText={(value) => {
                  setDescription(value);
                  setCreateError('');
                }}
                maxLength={600}
                multiline
                placeholderTextColor={colors.muted}
                className="min-h-20 rounded-control border border-line p-3.5 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 16 }}
              />
              <Chip
                label={isOpen ? 'Open membership' : 'Private membership'}
                selected={isOpen}
                onPress={() => setIsOpen((value) => !value)}
              />
              {!!createError && (
                <Copy accessibilityRole="alert" tone="danger" variant="small">
                  {createError}
                </Copy>
              )}
              <Button
                label="Create community"
                busy={saving}
                disabled={name.trim().length < 2}
                onPress={() => void saveCommunity()}
              />
            </View>
          )}
          {loading ? (
            <CommunityListSkeleton />
          ) : error ? (
            <Notice title="Communities unavailable" message={error} action={{ label: 'Try again', onPress: () => void load() }} />
          ) : (
            visibleCommunities.map((group) => (
              <Pressable
                key={group.id}
                accessibilityRole="button"
                onPress={() =>
                  router.push({ pathname: '/groups/[id]', params: { id: group.id } })
                }
                className="flex-row items-center gap-3 rounded-card border border-line bg-white p-4 active:opacity-70"
              >
                <View className="flex-1 gap-0.5">
                  <Copy variant="label">{group.name}</Copy>
                  <Copy variant="small" tone="muted">
                    {group.city} · {group.is_open ? 'Open' : 'Invite-only'}
                  </Copy>
                </View>
                <ChevronRight size={19} color={colors.muted} />
              </Pressable>
            ))
          )}
          {!loading && !error && !visibleCommunities.length && (
            <Notice
              title={query ? 'No communities found' : 'No communities yet'}
              message="Create a community or check for one in your city."
            />
          )}
        </>
      )}
      {!isLive && (
        <>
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
        </>
      )}
    </Page>
  );
}
