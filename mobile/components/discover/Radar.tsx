// mobile/components/discover/Radar.tsx
// "Who's nearby": a blue half circle with three dashed rings, a pink inner zone
// and a pulse. Dogs sit at their real distance and a random bearing, so it never
// hints where anyone lives. Mirrors web/components/discover/Radar.tsx.

import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { colors, fonts } from '../../constants/theme';
import { countLabel, inUnit, radarAngles, radarDogs, radarPoint, radarRings, RING_AT } from '../../../shared/discoverLanding';
import type { DiscoverDog } from '../../lib/discover';
import { getHeroPhoto } from '../../lib/photos';
import { resolveHeroIndex } from '../../lib/coverPhoto';
import { PawIcon } from '../sticker';

// Bearings last for the visit: a dog doesn't jump about between renders.
let bearings: Record<string, number> = {};
const TOKEN = 44;
const FOOT = 24; // room under the base for low tokens and the ring labels

export default function Radar({ dogs, km, moving, onDog, onMore }: {
  dogs: DiscoverDog[];
  km: boolean;
  /** False while the radar is off screen: nothing animates. */
  moving: boolean;
  onDog: (dog: DiscoverDog) => void;
  onMore: () => void;
}) {
  const [width, setWidth] = useState(0);
  const radius = width / 2;
  const { shown, extra } = radarDogs(dogs.map((dog) => ({ id: dog.id, distanceMiles: dog.distanceMiles, createdAt: dog.createdAt, dog })));
  const rings = radarRings(shown.length ? inUnit(shown[shown.length - 1].distanceMiles!, km) : null);
  bearings = radarAngles(shown.map((d) => d.id), bearings);
  const unit = km ? 'km' : 'mi';

  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <View style={{ height: radius + FOOT }}>
          {/* Whole circles centred on the base, cut to their top half. */}
          <View style={[styles.half, { height: radius, borderTopLeftRadius: radius, borderTopRightRadius: radius }]}>
            <Circle r={radius * 0.3} width={width} style={styles.zone} />
            {RING_AT.map((at) => <Circle key={at} r={radius * at} width={width} style={styles.ring} />)}
            <Pulse radius={radius} moving={moving} />
          </View>
          <View style={[styles.me, { left: radius - 7, top: radius - 7 }]} />
          {rings.map((ring, i) => (
            <Text key={ring} style={[styles.ringLabel, { top: radius + 5, left: radius + radius * RING_AT[i] - 22 }]} accessibilityElementsHidden importantForAccessibility="no">
              {ring}{i === 2 ? ` ${unit}` : ''}
            </Text>
          ))}
          {shown.map(({ id, dog, distanceMiles }) => {
            const at = radarPoint(inUnit(distanceMiles!, km), rings, bearings[id]);
            const away = Math.round(inUnit(distanceMiles!, km));
            return (
              <Pressable
                key={id}
                onPress={() => onDog(dog)}
                accessibilityRole="button"
                accessibilityLabel={`${dog.name}, ${away < 1 ? `under 1 ${unit}` : `${away} ${unit}`} away. Open their card`}
                style={[styles.token, { left: radius + at.x * radius - TOKEN / 2, top: radius - at.y * radius - TOKEN / 2 }]}
              >
                <TokenFace dog={dog} />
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

function TokenFace({ dog }: { dog: DiscoverDog }) {
  const [broken, setBroken] = useState(false);
  const photo = getHeroPhoto(dog.photos, resolveHeroIndex(dog));
  return (
    <View style={styles.face}>
      {photo && !broken ? <Image source={{ uri: photo }} style={styles.photo} onError={() => setBroken(true)} /> : <PawIcon size={20} />}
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
  token: { position: 'absolute', width: TOKEN, height: TOKEN, alignItems: 'center', justifyContent: 'center' },
  face: { width: 40, height: 40, borderRadius: 20, borderWidth: 3, borderColor: '#fff', backgroundColor: colors.cream, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  more: { position: 'absolute', right: 0, top: 0, minWidth: 44, height: 44, paddingHorizontal: 8, borderRadius: 22, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
});
