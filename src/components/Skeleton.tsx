import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors } from '@/theme/tokens.json';

export function SkeletonBlock({
  style,
  radius = 8,
}: {
  style: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const [width, setWidth] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1250,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [progress]);

  function onLayout(event: LayoutChangeEvent) {
    const nextWidth = event.nativeEvent.layout.width;
    setWidth((current) => (current === nextWidth ? current : nextWidth));
  }

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-width, width],
  });

  return (
    <View
      accessible={false}
      onLayout={onLayout}
      style={[{ overflow: 'hidden', borderRadius: radius, backgroundColor: colors.line }, style]}
    >
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          width: Math.max(32, width * 0.4),
          opacity: 0.72,
          backgroundColor: colors.white,
          transform: [{ translateX }],
        }}
      />
    </View>
  );
}

function PostSkeleton() {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading post"
      className="gap-3 rounded-card border border-line bg-white px-3 pb-3 pt-3.5"
    >
      <View className="flex-row items-center gap-2.5 px-1">
        <SkeletonBlock style={{ width: 42, height: 42 }} radius={21} />
        <View className="flex-1 gap-2">
          <SkeletonBlock style={{ width: '48%', height: 13 }} />
          <SkeletonBlock style={{ width: '70%', height: 11 }} />
        </View>
      </View>
      <SkeletonBlock style={{ width: '100%', aspectRatio: 1.48 }} radius={15} />
      <View className="gap-2 px-1">
        <SkeletonBlock style={{ width: '96%', height: 13 }} />
        <SkeletonBlock style={{ width: '62%', height: 13 }} />
      </View>
      <View className="flex-row items-center justify-between px-1 pt-1">
        <SkeletonBlock style={{ width: 64, height: 18 }} />
        <SkeletonBlock style={{ width: 64, height: 18 }} />
        <SkeletonBlock style={{ width: 38, height: 18 }} />
      </View>
    </View>
  );
}

export function FeedSkeleton({ count = 2 }: { count?: number }) {
  return (
    <View className="gap-4">
      {Array.from({ length: count }, (_, index) => <PostSkeleton key={index} />)}
    </View>
  );
}

export function CommunityListSkeleton() {
  return (
    <View className="gap-3" accessibilityRole="progressbar" accessibilityLabel="Loading communities">
      {Array.from({ length: 3 }, (_, index) => (
        <View key={index} className="gap-2 rounded-card border border-line bg-white p-4">
          <SkeletonBlock style={{ width: '55%', height: 17 }} />
          <SkeletonBlock style={{ width: '38%', height: 12 }} />
        </View>
      ))}
    </View>
  );
}

export function CommunityDetailSkeleton() {
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel="Loading community">
      <View className="gap-3 rounded-card border border-line bg-white p-4">
        <SkeletonBlock style={{ width: '62%', height: 23 }} />
        <SkeletonBlock style={{ width: '42%', height: 12 }} />
        <SkeletonBlock style={{ width: '100%', height: 14 }} />
        <SkeletonBlock style={{ width: '78%', height: 14 }} />
        <SkeletonBlock style={{ width: '100%', height: 48 }} radius={14} />
      </View>
      <FeedSkeleton count={1} />
    </View>
  );
}

export function PostDetailSkeleton() {
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel="Loading activity">
      <FeedSkeleton count={1} />
      <SkeletonBlock style={{ width: '46%', height: 22 }} />
      <View className="gap-3 rounded-card bg-white p-4">
        <View className="flex-row gap-3">
          <SkeletonBlock style={{ width: 36, height: 36 }} radius={18} />
          <View className="flex-1 gap-2">
            <SkeletonBlock style={{ width: '44%', height: 13 }} />
            <SkeletonBlock style={{ width: '88%', height: 13 }} />
          </View>
        </View>
        <SkeletonBlock style={{ width: '100%', height: 72 }} radius={14} />
      </View>
    </View>
  );
}

export function MessageListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel="Loading messages">
      {Array.from({ length: count }, (_, index) => (
        <View key={index} className="flex-row items-center gap-3 rounded-card bg-white p-3">
          <SkeletonBlock style={{ width: 44, height: 44 }} radius={22} />
          <View className="flex-1 gap-2">
            <SkeletonBlock style={{ width: index % 2 ? '52%' : '70%', height: 14 }} />
            <SkeletonBlock style={{ width: index % 2 ? '76%' : '58%', height: 12 }} />
          </View>
          <SkeletonBlock style={{ width: 34, height: 10 }} />
        </View>
      ))}
    </View>
  );
}
