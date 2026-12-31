import { MapPin } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, TextInput, View } from 'react-native';
import { Copy } from '@/components/ui';
import { searchPlaces, type PlaceKind, type PlaceSuggestion } from '@/services/places';
import { colors, fonts } from '@/theme/tokens.json';

export function LocationAutocompleteField({
  kind,
  label,
  value,
  placeholder,
  cityContext,
  stateContext,
  onChangeText,
  onSelect,
}: {
  kind: PlaceKind;
  label: string;
  value: string;
  placeholder?: string;
  cityContext?: string;
  stateContext?: string;
  onChangeText: (text: string) => void;
  onSelect: (suggestion: PlaceSuggestion) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const skipNextQuery = useRef<string | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!focused) return;
    const trimmed = value.trim();
    if (trimmed.length < 2 || skipNextQuery.current === trimmed) return;
    skipNextQuery.current = null;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setFailed(false);
      void searchPlaces({
        kind,
        query: trimmed,
        cityContext,
        stateContext,
        signal: controller.signal,
      }).then(
        (items) => {
          if (!controller.signal.aborted) {
            setSuggestions(items);
            setLoading(false);
          }
        },
        () => {
          if (!controller.signal.aborted) {
            setSuggestions([]);
            setFailed(true);
            setLoading(false);
          }
        },
      );
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cityContext, focused, kind, stateContext, value]);

  useEffect(() => {
    return () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    };
  }, []);

  function pick(item: PlaceSuggestion) {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    skipNextQuery.current = item.label.trim();
    setSuggestions([]);
    setFailed(false);
    setFocused(false);
    onSelect(item);
  }

  const showDropdown = focused && (loading || failed || suggestions.length > 0);

  return (
    <View className="gap-1">
      <Copy variant="small" tone="muted">
        {label}
      </Copy>
      <View
        className="flex-row items-center rounded-control border bg-white"
        style={{
          borderColor: focused ? colors.forest : colors.line,
          borderWidth: focused ? 1.5 : 1,
          paddingRight: loading ? 12 : 0,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={(text) => {
            skipNextQuery.current = null;
            if (text.trim().length < 2) {
              setSuggestions([]);
              setFailed(false);
              setLoading(false);
            }
            onChangeText(text);
          }}
          onFocus={() => {
            if (blurTimer.current) clearTimeout(blurTimer.current);
            setFocused(true);
          }}
          onBlur={() => {
            blurTimer.current = setTimeout(() => setFocused(false), 180);
          }}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={64}
          className="min-h-target flex-1 px-3.5 text-ink"
          style={[
            { fontFamily: fonts.regular, fontSize: 15 },
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          ]}
        />
        {loading && <ActivityIndicator size="small" color={colors.forest} />}
      </View>
      {showDropdown && (
        <View
          accessibilityRole="list"
          className="overflow-hidden rounded-control border border-line bg-white"
        >
          {failed ? (
            <View className="px-3.5 py-2.5">
              <Copy variant="small" tone="muted">
                Live place suggestions are unavailable right now. You can still type your {kind} name.
              </Copy>
            </View>
          ) : loading && !suggestions.length ? (
            <View className="px-3.5 py-2.5">
              <Copy variant="small" tone="muted">
                Searching places…
              </Copy>
            </View>
          ) : (
            suggestions.map((item, index) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${item.label}, ${item.subtitle}`}
                onPress={() => pick(item)}
                className="min-h-target flex-row items-center gap-2.5 px-3.5 py-2.5 active:bg-mint"
                style={{ borderTopWidth: index ? 1 : 0, borderColor: colors.line }}
              >
                <MapPin size={16} color={colors.forest} />
                <View className="flex-1">
                  <Copy variant="small">{item.label}</Copy>
                  {!!item.subtitle && (
                    <Copy variant="caption" tone="muted" numberOfLines={1}>
                      {item.subtitle}
                    </Copy>
                  )}
                </View>
              </Pressable>
            ))
          )}
        </View>
      )}
    </View>
  );
}
