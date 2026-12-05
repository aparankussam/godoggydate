// The lost-dog siren in its circle. `live` (a fresh alert) swaps its red and
// white; the words beside it never move. Mirrors web/components/SirenBadge.tsx.

import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import SirenIcon from './SirenIcon';
import { colors } from '../constants/theme';

const SWAP = { duration: 180, easing: Easing.inOut(Easing.ease) };

export default function SirenBadge({ live }: { live: boolean }) {
  const still = useReducedMotion();
  const white = useSharedValue(0);
  useEffect(() => {
    if (!live || still) return undefined;
    // 420ms held on each color and 180ms between: one cycle every 1.2s.
    white.value = withRepeat(withSequence(withDelay(420, withTiming(1, SWAP)), withDelay(420, withTiming(0, SWAP))), -1);
    return () => { cancelAnimation(white); white.value = 0; };
  }, [live, still, white]);
  const swapped = useAnimatedStyle(() => ({ opacity: white.value }));
  return (
    <View style={styles.circle}>
      <SirenIcon size={22} />
      <Animated.View style={[styles.swap, swapped]}>
        <SirenIcon size={22} color={colors.danger} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: '#fff', backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  swap: { ...StyleSheet.absoluteFillObject, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});
