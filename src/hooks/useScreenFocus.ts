import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';

// Runs `effect` on initial mount (even during a Stack.Protected redirect where
// expo-router's useFocusEffect can observe isFocused() === false and skip loading)
// and re-runs it whenever the screen regains focus after being blurred.
export function useScreenFocus(effect: () => void | (() => void)) {
  const navigation = useNavigation();
  const effectRef = useRef(effect);

  useEffect(() => {
    effectRef.current = effect;
  });

  useEffect(() => {
    let active = true;
    let cleanup: void | (() => void) = effect();

    const onFocus = () => {
      if (active) return;
      active = true;
      cleanup = effectRef.current();
    };
    const onBlur = () => {
      if (!active) return;
      active = false;
      cleanup?.();
      cleanup = undefined;
    };

    const unsubFocus = navigation?.addListener?.('focus', onFocus);
    const unsubBlur = navigation?.addListener?.('blur', onBlur);
    return () => {
      unsubFocus?.();
      unsubBlur?.();
      if (active) cleanup?.();
      active = false;
    };
  }, [effect, navigation]);
}
