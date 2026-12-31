import { ChevronsLeftRight, ImageOff } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { colors, spacing } from '@/theme/tokens.json';
import type { Photo } from '@/types/domain';
import { clampSplit, dragSplit } from '@/utils/compare';
import { Copy } from './ui';

interface Props {
  before?: Photo;
  after: Photo;
  label: string;
}

export function ActivityPhoto({ before, after, label }: Props) {
  const [width, setWidth] = useState(0);
  const [failedKey, setFailedKey] = useState<string>();
  const [split, setSplit] = useState(0.5);
  const pressPosition = useRef(0.5);
  const beforeKey = typeof before === 'object' && before && 'uri' in before ? before.uri : String(before ?? '');
  const afterKey = typeof after === 'object' && after && 'uri' in after ? after.uri : String(after ?? '');
  const sourceKey = `${beforeKey}|${afterKey}`;
  const failed = failedKey === sourceKey;
  const pan = usePanGesture({
    enabled: !!before && !failed,
    runOnJS: true,
    // Leave vertical swipes to the parent list.
    activeOffsetX: [-5, 5],
    failOffsetY: [-8, 8],
    onUpdate: ({ changeX }) => setSplit((value) => dragSplit(value, changeX, width)),
  });

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View
        className="w-full items-center justify-center overflow-hidden rounded-media bg-mint web:!touch-pan-y"
        style={{ aspectRatio: 1.48 }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {failed ? (
          <View className="items-center gap-2">
            <ImageOff size={24} color={colors.muted} />
            <Copy tone="muted">Photo unavailable</Copy>
          </View>
        ) : (
          <>
            <Image
              source={after}
              style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
              resizeMode="cover"
              onError={() => setFailedKey(sourceKey)}
              accessibilityLabel={before ? 'After · ' + label : label}
            />
            {before && width > 0 && (
              <>
                <View
                  className="absolute bottom-0 left-0 top-0 overflow-hidden"
                  style={{ width: width * split }}
                >
                  <Image
                    source={before}
                    style={{ width, height: '100%' }}
                    resizeMode="cover"
                    accessibilityLabel={'Before · ' + label}
                    onError={() => setFailedKey(sourceKey)}
                  />
                </View>
                <View
                  className="absolute bottom-0 top-0 w-0.5 bg-white"
                  style={{ left: width * split - 1 }}
                />
                <Pressable
                  accessibilityRole="adjustable"
                  accessibilityLabel="Compare before and after photos"
                  accessibilityHint="Swipe to adjust or tap to reset the comparison"
                  accessibilityValue={{ min: 0, max: 100, now: Math.round(split * 100) }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={({ nativeEvent }) =>
                    setSplit(clampSplit(split + (nativeEvent.actionName === 'increment' ? 0.1 : -0.1)))
                  }
                  onPressIn={() => {
                    pressPosition.current = split;
                  }}
                  onPress={() => {
                    // Browsers can dispatch a click at the end of a drag.
                    if (split === pressPosition.current) setSplit(split === 0.5 ? 0 : 0.5);
                  }}
                  className="absolute h-target w-target items-center justify-center"
                  style={{
                    left: Math.max(
                      0,
                      Math.min(width - spacing.target, width * split - spacing.target / 2),
                    ),
                  }}
                >
                  <View className="h-9 w-9 items-center justify-center rounded-full bg-white">
                    <ChevronsLeftRight size={23} color={colors.forest} />
                  </View>
                </Pressable>
                <View
                  className="absolute left-1 right-1 top-0 flex-row justify-between"
                  pointerEvents="box-none"
                >
                  {(['Before', 'After'] as const).map((text) => {
                    const endpoint = text === 'Before' ? 1 : 0;
                    return (
                      <Pressable
                        key={text}
                        accessibilityRole="button"
                        accessibilityLabel={
                          split === endpoint
                            ? 'Show comparison'
                            : 'Show ' + text.toLowerCase() + ' photo'
                        }
                        onPress={() => setSplit(split === endpoint ? 0.5 : endpoint)}
                        className="min-h-target justify-center px-2 active:opacity-70"
                      >
                        <View
                          className="rounded-full px-3 py-1"
                          style={{
                            backgroundColor: split === endpoint ? colors.forest : 'rgba(15,30,20,0.72)',
                          }}
                        >
                          <Copy variant="caption" tone="white">
                            {text}
                          </Copy>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </>
        )}
      </View>
    </GestureDetector>
  );
}
