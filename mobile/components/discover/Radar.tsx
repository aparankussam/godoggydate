// mobile/components/discover/Radar.tsx
// "Who's nearby": a blue half circle with three dashed rings, a pink inner zone
// and a pulse. Cartoon dogs with a photo-and-name badge sit at their real
// distance and a random bearing, so it never hints where anyone lives. Mirrors
// web/components/discover/Radar.tsx.

import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { colors, fonts } from '../../constants/theme';
import { countLabel, inUnit, radarAngles, radarDogs, radarPoint, radarRings, RING_AT } from '../../../shared/discoverLanding';
import { isNewDog } from '../../../shared/cartoonDog';
import { PawIcon } from '../sticker';
import CartoonDog from './CartoonDog';

export interface RadarDog {
  id: string;
  name: string;
  size?: string;
  /** -1 when it can't be measured: never placed, counted in "+N". */
  distanceMiles: number;
  joinedAt?: number;
  photo: string | null;
  /** Already matched: not one of the dogs to meet. */
  matched?: boolean;
  /** Has a live Walkies bark. */
  walking?: boolean;
}

// Bearings last for the visit: a dog doesn't jump about between renders.
let bearings: Record<string, number> = {};
const TOKEN_W = 68;
const TOKEN_H = 52;
const HEAD = 22; // room above the arc and under the base, so tokens stay whole
const FOOT = 34;

export default function Radar({ dogs, km, moving, onDog, onMore }: {
  /** The dogs to meet, and any matched dogs in range. */
  dogs: RadarDog[];
  km: boolean;
  /** False while the radar is off screen: nothing animates. */
  moving: boolean;
  onDog: (dog: RadarDog) => void;
  onMore: () => void;
}) {
  const [width, setWidth] = useState(0);
  const radius = width / 2;
  const closest = radarDogs(dogs).shown;
  const rings = radarRings(closest.length ? inUnit(closest[closest.length - 1].distanceMiles, km) : null);
  const now = Date.now();
  bearings = radarAngles(closest.map((d) => ({ id: d.id, distance: inUnit(d.distanceMiles, km) })), rings, bearings);
  const shown = closest.filter((d) => d.id in bearings);
  const extra = dogs.filter((d) => !d.matched).length - shown.filter((d) => !d.matched).length;
  const unit = km ? 'km' : 'mi';

  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <View style={{ height: radius + FOOT, marginTop: HEAD }}>
          {/* Whole circles centred on the base, cut to their top half. */}
          <View style={[styles.half, { height: radius, borderTopLeftRadius: radius, borderTopRightRadius: radius }]}>
            <Circle r={radius * 0.3} width={width} style={styles.zone} />
            {RING_AT.map((at) => <Circle key={at} r={radius * at} width={width} style={styles.ring} />)}
            <Pulse radius={radius} moving={moving} />
          </View>
          <View style={[styles.me, { left: radius - 7, top: radius - 7 }]} />
          {rings.map((ring, i) => (
            <Text key={ring} style={[styles.ringLabel, { top: radius + 18, left: radius + radius * RING_AT[i] - 22 }]} accessibilityElementsHidden importantForAccessibility="no">
              {ring}{i === 2 ? ` ${unit}` : ''}
            </Text>
          ))}
          {shown.map((dog) => {
            const at = radarPoint(inUnit(dog.distanceMiles, km), rings, bearings[dog.id]);
            const away = Math.round(inUnit(dog.distanceMiles, km));
            const sparkling = isNewDog(dog.joinedAt, now);
            const notes = [dog.matched ? 'matched' : '', dog.walking ? 'out for walkies' : '', sparkling ? 'new here' : ''].filter(Boolean);
            return (
              <Pressable
                key={dog.id}
                onPress={() => onDog(dog)}
                accessibilityRole="button"
                accessibilityLabel={`${[dog.name, ...notes].join(', ')}, ${away < 1 ? `under 1 ${unit}` : `${away} ${unit}`} away. Open their ${dog.matched ? 'page' : 'card'}`}
                // Closer to the base draws on top.
                style={[styles.token, { left: radius + at.x * radius - TOKEN_W / 2, top: radius - at.y * radius - TOKEN_H / 2, zIndex: Math.round((1 - at.y) * 100) }]}
              >
                {/* Dogs face the middle. */}
                <View style={[styles.dog, at.x > 0 && styles.facingLeft]}>
                  <CartoonDog id={dog.id} size={dog.size} matched={dog.matched} walking={dog.walking} sparkling={sparkling} moving={moving} />
                </View>
                <Badge dog={dog} />
              </Pressable>
            );
          })}
        </View>
      )}
      {extra > 0 && (
        <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel={`${countLabel(extra)} more ${extra === 1 ? 'dog' : 'dogs'}. Open the cards`} style={styles.more}>
          <Text style={styles.moreText}>+{countLabel(extra)}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Circle({ r, width, style }: { r: number; width: number; style: object }) {
  return <View style={[style, { position: 'absolute', width: r * 2, height: r * 2, borderRadius: r, left: width / 2 - r - 2, bottom: -r }]} />;
}

function Pulse({ radius, moving }: { radius: number; moving: boolean }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  const run = moving && !reduce;
  useEffect(() => {
    if (!run) return;
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: 3000, easing: Easing.out(Easing.quad) }), -1);
    return () => cancelAnimation(t);
  }, [run, t]);
  const style = useAnimatedStyle(() => ({ opacity: 0.9 * (1 - t.value), transform: [{ scale: 0.1 + 0.9 * t.value }] }));
  if (!run) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.pulse, { width: radius * 2, height: radius * 2, borderRadius: radius, left: -2, bottom: -radius }, style]}
    />
  );
}

function Badge({ dog }: { dog: RadarDog }) {
  const [broken, setBroken] = useState(false);
  return (
    <View style={styles.badge}>
      <View style={styles.face}>
        {dog.photo && !broken ? <Image source={{ uri: dog.photo }} style={styles.photo} onError={() => setBroken(true)} /> : <PawIcon size={11} />}
      </View>
      <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.2}>{dog.name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 384, alignSelf: 'center' },
  half: { width: '100%', overflow: 'hidden', backgroundColor: colors.sky, borderWidth: 2, borderBottomWidth: 0, borderColor: colors.ink },
  zone: { backgroundColor: 'rgba(255,143,176,0.65)' },
  ring: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(42,31,74,0.45)' },
  pulse: { position: 'absolute', borderWidth: 3, borderColor: colors.cream },
  me: { position: 'absolute', width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.primary },
  ringLabel: { position: 'absolute', width: 44, textAlign: 'center', fontFamily: fonts.black, fontSize: 10, color: colors.brownMid },
  token: { position: 'absolute', width: TOKEN_W, height: TOKEN_H, alignItems: 'center', justifyContent: 'flex-end' },
  dog: { height: 34, justifyContent: 'flex-end' },
  facingLeft: { transform: [{ scaleX: -1 }] },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: TOKEN_W, marginTop: -2, paddingLeft: 1, paddingRight: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.cream },
  name: { flexShrink: 1, fontFamily: fonts.black, fontSize: 10, color: colors.ink },
  face: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.note, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  more: { position: 'absolute', right: 0, top: 0, minWidth: 44, height: 44, paddingHorizontal: 8, borderRadius: 22, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
});
