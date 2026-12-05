// mobile/components/discover/CartoonDog.tsx
// A radar dog drawn from shared/cartoonDog.ts: Views for the parts, Reanimated
// for the swings. Still off screen and with Reduce Motion. Mirrors
// web/components/discover/CartoonDog.tsx.

import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import {
  coatFor, DOG_BOX, DOG_COLORS, DOG_MOVES, DOG_PARTS, dogScale, meaningfulMove, nextIdle,
  type DogMove, type Swing,
} from '../../../shared/cartoonDog';

export default function CartoonDog({ id, size, matched, walking, sparkling, moving }: {
  id: string;
  size?: string;
  matched?: boolean;
  walking?: boolean;
  sparkling?: boolean;
  /** False while the radar is off screen. */
  moving: boolean;
}) {
  const reduce = useReducedMotion();
  const run = moving && !reduce;
  const [idle, setIdle] = useState<DogMove>('rest');
  const meaning = meaningfulMove({ matched, walking });
  useEffect(() => {
    if (meaning || !run) return;
    let move: DogMove = 'rest';
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const next = nextIdle(move);
      move = next.move;
      setIdle(move);
      timer = setTimeout(step, next.ms);
    };
    // Start at different moments, so the dogs don't move in step.
    timer = setTimeout(step, Math.random() * 2000);
    return () => clearTimeout(timer);
  }, [meaning, run]);

  const move = meaning ?? (run ? idle : 'rest');
  const swings = DOG_MOVES[move];
  const colors = { ...coatFor(id), ...DOG_COLORS };
  const scale = dogScale(size);

  return (
    <View
      pointerEvents="none"
      style={{ width: DOG_BOX.w * scale, height: DOG_BOX.h * scale }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.box, { transform: [{ scale }] }]}>
        {walking && !matched && (
          <>
            <View style={styles.leash} />
            <View style={styles.loop} />
          </>
        )}
        <Group key={`all-${move}`} swing={swings.all} pivot={[24, 34]} run={run}>
          {DOG_PARTS.map(({ part, pivot, shapes }) => (
            <Group key={part} swing={swings[part]} pivot={pivot} run={run}>
              {shapes.map((s, i) => (
                <View
                  key={i}
                  style={[
                    { position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, borderRadius: s.r, backgroundColor: colors[s.color] },
                    s.outline && styles.outline,
                    s.tilt ? { transformOrigin: 'bottom', transform: [{ rotate: `${s.tilt}deg` }] } : null,
                  ]}
                />
              ))}
            </Group>
          ))}
        </Group>
        {move === 'sniff' && run && [0, 1, 2].map((i) => (
          <Fade key={i} delay={i * 180} run={run} style={{ position: 'absolute', left: 48 + i * 3, top: 28 - i * 3, width: 4 + i, height: 4 + i, borderRadius: 4, backgroundColor: '#FFF9EC' }} />
        ))}
        {matched && (
          <Fade run={run} style={{ position: 'absolute', left: 15, top: -14 }}>
            <MaterialCommunityIcons name="heart" size={16} color={DOG_COLORS.collar} />
          </Fade>
        )}
        {sparkling && [[-1, 0], [41, -7]].map(([left, top], i) => (
          <Fade key={i} delay={i * 500} run={run} style={{ position: 'absolute', left, top }}>
            <MaterialCommunityIcons name="star-four-points" size={11} color="#FFC56B" />
          </Fade>
        ))}
      </View>
    </View>
  );
}

/** A part, or the whole dog, swinging about its pivot. */
function Group({ swing, pivot, run, children }: { swing?: Swing; pivot: readonly [number, number]; run: boolean; children: ReactNode }) {
  const t = useSharedValue(0);
  const on = run && !!swing;
  useEffect(() => {
    if (!on) return;
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: swing!.ms, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [on, swing, t]);
  const style = useAnimatedStyle(() => {
    const at = (pair?: readonly [number, number]) => (on && pair ? pair[0] + (pair[1] - pair[0]) * t.value : 0);
    return { transform: [{ translateX: at(swing?.x) }, { translateY: at(swing?.y) }, { rotate: `${at(swing?.r)}deg` }] };
  }, [on, swing]);
  return <Animated.View style={[styles.layer, { transformOrigin: `${pivot[0]}px ${pivot[1]}px` }, style]}>{children}</Animated.View>;
}

/** Puffs, hearts and sparkles: a slow fade in and out; shown steady when still. */
function Fade({ run, delay = 0, style, children }: { run: boolean; delay?: number; style: object; children?: ReactNode }) {
  const o = useSharedValue(1);
  useEffect(() => {
    if (!run) { o.value = 1; return; }
    o.value = 0.2;
    o.value = withDelay(delay, withRepeat(withTiming(1, { duration: 700 }), -1, true));
    return () => cancelAnimation(o);
  }, [run, delay, o]);
  const fade = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[style, fade]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  box: { width: DOG_BOX.w, height: DOG_BOX.h, transformOrigin: 'top left' },
  layer: { position: 'absolute', left: 0, top: 0, width: DOG_BOX.w, height: DOG_BOX.h },
  outline: { borderWidth: 1, borderColor: DOG_COLORS.ink },
  leash: { position: 'absolute', left: 33, top: 10, width: 24, height: 1.2, backgroundColor: DOG_COLORS.ink, transform: [{ rotate: '-52deg' }] },
  loop: { position: 'absolute', left: 48, top: -3, width: 6, height: 6, borderRadius: 3, borderWidth: 1.2, borderColor: DOG_COLORS.ink },
});
