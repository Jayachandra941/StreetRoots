import { Check, MapPin } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { LocationAutocompleteField } from '@/components/LocationAutocompleteField';
import { goBack, Page } from '@/components/layout';
import { Button, Copy } from '@/components/ui';
import { backend } from '@/config/env';
import { useAuth } from '@/state/AuthProvider';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';

function normalise(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export default function AreaScreen() {
  const { area, data, dispatch } = useSession();
  const { access } = useAuth();
  const account = access.stage === 'ready' ? access.profile : null;
  const isLive = backend.mode === 'live' && !!account;
  const [search, setSearch] = useState('');

  if (isLive && account) {
    const homeArea = {
      id: data.areas[0].id,
      name: account.neighbourhood,
      city: account.city,
      trees: 0,
      wasteKg: 0,
    };
    const sameAsHome = normalise(area.name) === normalise(homeArea.name);
    const liveOptions = sameAsHome
      ? [{ ...homeArea, subtitle: `${homeArea.city} · Your home neighborhood`, selected: true }]
      : [
          {
            id: area.id,
            name: area.name,
            city: area.city,
            subtitle: `${area.city} · Active for this session`,
            selected: true,
          },
          { ...homeArea, subtitle: `${homeArea.city} · Your home neighborhood`, selected: false },
        ];

    return (
      <Page title="Neighborhood" detail>
        <Copy tone="muted">
          Search any real neighborhood in {account.city} to prioritize nearby posts and events. Your feed stays scoped to your account’s city and your GPS stays private.
        </Copy>
        <LocationAutocompleteField
          kind="neighbourhood"
          label={`Search a neighborhood in ${account.city}`}
          value={search}
          placeholder="e.g. Indiranagar, KR Puram, Jayanagar"
          cityContext={account.city}
          stateContext={account.state}
          onChangeText={setSearch}
          onSelect={(item) => {
            const name = (item.neighbourhood ?? item.label).trim();
            if (!name) return;
            const matchesHome = normalise(name) === normalise(account.neighbourhood);
            dispatch(
              matchesHome
                ? { type: 'area', id: homeArea.id }
                : {
                    type: 'area',
                    id: `custom:${normalise(name)}`,
                    customArea: {
                      id: `custom:${normalise(name)}`,
                      name,
                      city: account.city,
                      trees: 0,
                      wasteKg: 0,
                    },
                  },
            );
            goBack();
          }}
        />
        {search.trim().length >= 2 && (
          <Button
            secondary
            label={`Use "${search.trim()}"`}
            onPress={() => {
              const name = search.trim().replace(/\s+/g, ' ');
              const matchesHome = normalise(name) === normalise(account.neighbourhood);
              dispatch(
                matchesHome
                  ? { type: 'area', id: homeArea.id }
                  : {
                      type: 'area',
                      id: `custom:${normalise(name)}`,
                      customArea: {
                        id: `custom:${normalise(name)}`,
                        name,
                        city: account.city,
                        trees: 0,
                        wasteKg: 0,
                      },
                    },
              );
              goBack();
            }}
          />
        )}
        <View className="rounded-card bg-white px-4">
          {liveOptions.map((item, index) => (
            <Pressable
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: item.selected }}
              style={{ borderTopWidth: index ? 1 : 0, borderColor: colors.line }}
              className="flex-row items-center gap-3 py-4 active:opacity-60"
              onPress={() => {
                dispatch({ type: 'area', id: item.id, customArea: item.id.startsWith('custom:') ? area : undefined });
                goBack();
              }}
            >
              <MapPin size={22} color={colors.forest} />
              <View className="flex-1">
                <Copy variant="label">{item.name}</Copy>
                <Copy variant="small" tone="muted">
                  {item.subtitle}
                </Copy>
              </View>
              {item.selected && <Check color={colors.forest} size={22} />}
            </Pressable>
          ))}
        </View>
        <Copy variant="small" tone="muted">
          To permanently change your saved home city or neighborhood, update it in Profile → Edit profile.
        </Copy>
      </Page>
    );
  }

  return (
    <Page title="Neighborhood" detail>
      <Copy tone="muted">
        Choose a demo area for local impact, nearby posts and discovery. Your device location stays private.
      </Copy>
      <View className="rounded-card bg-white px-4">
        {data.areas.map((item, index) => (
          <Pressable
            key={item.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: area.id === item.id }}
            style={{ borderTopWidth: index ? 1 : 0, borderColor: colors.line }}
            className="flex-row items-center gap-3 py-4 active:opacity-60"
            onPress={() => {
              dispatch({ type: 'area', id: item.id });
              goBack();
            }}
          >
            <MapPin size={22} color={colors.forest} />
            <View className="flex-1">
              <Copy variant="label">{item.name}</Copy>
              <Copy variant="small" tone="muted">
                {item.city}
              </Copy>
            </View>
            {item.id === area.id && <Check color={colors.forest} size={22} />}
          </Pressable>
        ))}
      </View>
    </Page>
  );
}
