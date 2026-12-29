import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Compass, House, Plus, UserRound, UsersRound } from 'lucide-react-native';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Copy } from '@/components/ui';
import { colors, layout } from '@/theme/tokens.json';

const tabs = [
  { name: 'index', label: 'Home', icon: House },
  { name: 'explore', label: 'Explore', icon: Compass },
  { name: 'create', label: 'Create', icon: Plus },
  { name: 'community', label: 'Community', icon: UsersRound },
  { name: 'profile', label: 'Profile', icon: UserRound },
] as const;

function TabBar({ state, insets, emitter, navigateToTab }: BottomTabBarProps) {
  const { width, fontScale } = useWindowDimensions();
  const compact = (width - insets.left - insets.right) / fontScale < 370;
  return (
    <View
      className="border-t border-line bg-white"
      style={{
        paddingBottom: Math.max(6, insets.bottom),
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View
        accessibilityRole="tablist"
        className="w-full flex-row items-center self-center"
        style={{ maxWidth: layout.contentMax }}
      >
        {state.routes.map((route, index) => {
          const tab = tabs.find((item) => item.name === route.name);
          if (!tab) return null;
          const Icon = tab.icon;
          const focused = state.index === index;
          const create = tab.name === 'create';
          const tone = focused ? 'forest' : 'muted';
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              className="min-h-16 items-center justify-center gap-1 py-1 active:opacity-60"
              style={{ flex: compact && tab.name === 'community' ? 1.25 : 1 }}
            >
              {create ? (
                <View className="-mt-3 h-12 w-12 items-center justify-center rounded-full border-4 border-white bg-forest">
                  <Plus size={25} strokeWidth={2.3} color={colors.white} />
                </View>
              ) : (
                <Icon
                  size={24}
                  color={colors[tone]}
                  strokeWidth={focused ? 2.5 : 1.9}
                  fill={focused && tab.name === 'index' ? colors.sage : 'none'}
                />
              )}
              <Copy
                variant="caption"
                tone={tone}
                maxFontSizeMultiplier={1.1}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ fontSize: compact ? 10 : 11, letterSpacing: -0.2 }}
              >
                {tab.label}
              </Copy>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.canvas } }}
    >
      {tabs.map(({ name, label }) => (
        <Tabs.Screen key={name} name={name} options={{ title: label }} />
      ))}
    </Tabs>
  );
}
