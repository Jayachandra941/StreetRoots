import { Check, MapPin } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { goBack, Page } from '@/components/layout';
import { Copy } from '@/components/ui';
import { useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens.json';

export default function AreaScreen() {
  const { area, data, dispatch } = useSession();
  return (
    <Page title="Neighborhood" detail>
      <Copy tone="muted">
        Choose a demo area for local impact, nearby posts and discovery. Your device location stays
        private.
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
