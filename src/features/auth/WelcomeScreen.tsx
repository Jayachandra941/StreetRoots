import { router } from 'expo-router';
import { ArrowRight, ChevronLeft } from 'lucide-react-native';
import { Image, ScrollView, View } from 'react-native';
import { Frame } from '@/components/layout';
import { Landscape } from '@/components/Landscape';
import { Button, Copy, DemoBadge } from '@/components/ui';
import { useAuth } from '@/state/AuthProvider';
import { spacing } from '@/theme/tokens.json';
import { TextLink } from './controls';

export function WelcomeScreen() {
  const { access } = useAuth();
  const demo = access.stage === 'demo';
  return (
    <Frame detail>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          padding: spacing.gutter,
          gap: spacing.section,
          justifyContent: 'center',
        }}
      >
        <View className="flex-row flex-wrap items-center gap-2">
          <Image
            accessible={false}
            source={require('../../../assets/brand/mark.png')}
            style={{ width: 38, height: 38 }}
          />
          <Copy variant="title" tone="forest">
            StreetRoots
          </Copy>
          {demo && <DemoBadge />}
        </View>
        <View className="overflow-hidden rounded-card bg-mint" style={{ aspectRatio: 2.35 }}>
          <Landscape />
        </View>
        <View className="gap-2">
          <Copy variant="title" accessibilityRole="header">
            Grow a greener neighbourhood.
          </Copy>
          <Copy tone="muted">
            Find local cleanups, plant trees and meet the people caring for your streets.
          </Copy>
        </View>
        <View className="gap-3">
          <Button label="Create an account" icon={ArrowRight} onPress={() => router.push('/register')} />
          <Button label="Log in" secondary onPress={() => router.push('/login')} />
        </View>
        {demo && (
          <View className="gap-2 rounded-card bg-white p-4">
            <Copy variant="label">Local demo</Copy>
            <Copy tone="muted">
              Supabase is not configured. Preview the forms with sample details. No account or profile
              will be saved.
            </Copy>
            <TextLink label="Preview onboarding" href="/onboarding" />
            <Button
              label="Return to demo"
              icon={ChevronLeft}
              secondary
              onPress={() => router.replace('/')}
            />
          </View>
        )}
      </ScrollView>
    </Frame>
  );
}
