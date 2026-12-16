// mobile/components/discover/DropStack.tsx
// Today's drop: one card to act on, the next one peeking behind it, and skip /
// WOOF (or "I'm in") / details under it. Mirrors web/components/discover/DropStack.tsx.

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  ReduceMotion,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, fonts } from '../../constants/theme';
import { dropReason, dropSticker, packDayWhenWord } from '../../../shared/todaysDrop';
import { formatPackDayWhen, goingSummary, type PackDay } from '../../../shared/packDay';
import type { DiscoverDog } from '../../lib/discover';
import { focusForPhoto, resolveHeroIndex } from '../../lib/coverPhoto';
import { getRenderablePhotos } from '../../lib/photos';
import { CoverImage } from '../CoverPhotoEditor';
import { PawIcon, StickerDog } from '../sticker';
import { Glyph, PinkButton } from '../pack/kit';
import { notifyTourPress, setTourTopKind, useTourTarget } from '../../lib/tourTargets';

export type DropItem = { kind: 'dog'; dog: DiscoverDog; outside: string | null } | { kind: 'day'; event: PackDay };

interface Props {
  /** Still to act on; the first is on top, the second peeks. */
  items: DropItem[];
  /** How many cards the drop holds, for the bars. */
  total: number;
  km: boolean;
  onSwipe: (dog: DiscoverDog, action: 'like' | 'pass') => void;
  onJoin: (event: PackDay) => void;
  onHideDay: (event: PackDay) => void;
  onDetails: (item: DropItem) => void;
}

const keyOf = (item: DropItem) => (item.kind === 'dog' ? `dog:${item.dog.id}` : `day:${item.event.id}`);

/** The card's height: greeting, card and buttons fit a 402x874 screen without scrolling. */
export function useDropCardHeight(): number {
  const { height } = useWindowDimensions();
  return Math.max(280, Math.min(440, height - 500));
}

export default function DropStack({ items, total, km, onSwipe, onJoin, onHideDay, onDetails }: Props) {
  const height = useDropCardHeight();
  const reduce = useReducedMotion();
  const card = useRef<TopCardRef>(null);
  const top = items[0];
  // The tour spotlights the card, then WOOF (only ever on a dog, never an RSVP).
  const cardSpot = useTourTarget('drop-card');
  const woofSpot = useTourTarget(top?.kind === 'dog' ? 'drop-woof' : undefined);
  useEffect(() => {
    setTourTopKind(top?.kind ?? null);
    return () => setTourTopKind(null);
  }, [top?.kind]);
  if (!top) return null;
  const next = items[1];
  const name = top.kind === 'dog' ? top.dog.name : top.event.title;
  const position = Math.max(1, Math.min(total, total - items.length + 1));

  return (
    <View>
      <View ref={cardSpot.ref} onLayout={cardSpot.onLayout} collapsable={false} style={{ height }}>
        {next && (
          <View
            key={keyOf(next)}
            style={[StyleSheet.absoluteFill, reduce ? styles.peekStill : styles.peek]}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Face item={next} km={km} />
          </View>
        )}
        <TopCard
          ref={card}
          key={keyOf(top)}
          item={top}
          km={km}
          total={total}
          position={position}
          onSwipe={onSwipe}
          onJoin={onJoin}
          onHideDay={onHideDay}
        />
      </View>
      <View style={styles.buttons}>
        <Round icon="close" label={top.kind === 'dog' ? `Skip ${name}` : `Hide ${name} for today`} onPress={() => card.current?.act('pass')} />
        <View ref={woofSpot.ref} onLayout={woofSpot.onLayout} collapsable={false} style={styles.main}>
          <PinkButton
            label={top.kind === 'dog' ? 'WOOF' : 'I’m in'}
            icon={top.kind === 'dog' ? 'paw' : undefined}
            accessibilityLabel={top.kind === 'dog' ? `WOOF at ${name}` : `I’m in for ${name}`}
            onPress={() => {
              card.current?.act('like');
              if (top.kind === 'dog') notifyTourPress('drop-woof');
            }}
          />
        </View>
        <Round icon="card-account-details" label={`Details for ${name}`} onPress={() => { if (!card.current?.busy()) onDetails(top); }} />
      </View>
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: 'close' | 'card-account-details'; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
      <MaterialCommunityIcons name={icon} size={26} color={colors.ink} />
    </Pressable>
  );
}

interface TopCardRef { act: (action: 'like' | 'pass') => void; busy: () => boolean }

interface TopCardProps extends Pick<Props, 'km' | 'total' | 'onSwipe' | 'onJoin' | 'onHideDay'> {
  item: DropItem;
  position: number;
}

const TopCard = forwardRef<TopCardRef, TopCardProps>(function TopCard({ item, km, total, position, onSwipe, onJoin, onHideDay }, ref) {
  const { width } = useWindowDimensions();
  const reduce = useReducedMotion();
  const tx = useSharedValue(0);
  const rise = useSharedValue(reduce ? 0 : 1);
  const fade = useSharedValue(reduce ? 0 : 1);
  const stamp = useSharedValue(0);
  const done = useRef(false);

  // The next card slides up into place; with Reduce Motion it cross-fades.
  useEffect(() => {
    if (reduce) fade.value = withTiming(1, { duration: 200, reduceMotion: ReduceMotion.Never });
    else rise.value = withSpring(0, { damping: 16, stiffness: 180 });
  }, [reduce, fade, rise]);

  const settle = () => { tx.value = reduce ? withTiming(0) : withSpring(0, { damping: 18, stiffness: 180 }); };

  function act(action: 'like' | 'pass') {
    if (done.current) return;
    void Haptics.impactAsync(action === 'like' && item.kind === 'dog' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
    // Joining needs the rules agreement first, so the card stays where it is.
    if (item.kind === 'day' && action === 'like') {
      settle();
      onJoin(item.event);
      return;
    }
    done.current = true;
    const finish = () => (item.kind === 'dog' ? onSwipe(item.dog, action) : onHideDay(item.event));
    if (reduce) {
      fade.value = withTiming(0, { duration: 160, reduceMotion: ReduceMotion.Never }, () => runOnJS(finish)());
      return;
    }
    const fly = withTiming((action === 'like' ? 1.6 : -1.6) * width, { duration: 260 }, () => runOnJS(finish)());
    if (action === 'like') {
      stamp.value = withSpring(1, { damping: 11, stiffness: 220 });
      tx.value = withDelay(280, fly);
    } else tx.value = fly;
  }

  useImperativeHandle(ref, () => ({ act, busy: () => done.current }));

  const pan = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12]) // an up or down drag scrolls the screen
    .onUpdate((e) => { tx.value = e.translationX; })
    .onEnd((e) => {
      if (Math.abs(e.translationX) > width / 3) runOnJS(act)(e.translationX > 0 ? 'like' : 'pass');
      else runOnJS(settle)();
    });

  const cardStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [
      { translateX: tx.value },
      { translateY: rise.value * 10 },
      { rotate: reduce ? '0deg' : `${-1.5 + interpolate(tx.value, [-width / 2, 0, width / 2], [-8, 0, 8], Extrapolation.CLAMP)}deg` },
      { scale: 1 - rise.value * 0.04 },
    ],
  }));
  const stampStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, stamp.value),
    transform: [{ rotate: '-12deg' }, { scale: 1.8 - 0.8 * stamp.value }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[StyleSheet.absoluteFill, cardStyle]}>
        <Face item={item} km={km} bars={{ total, position }} />
        {item.kind === 'dog' && !reduce && (
          <Animated.View style={[styles.stampWrap, stampStyle]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.stamp}>WOOF!</Text>
          </Animated.View>
        )}
      </Animated.View>
    </GestureDetector>
  );
});

function Face({ item, km, bars }: { item: DropItem; km: boolean; bars?: { total: number; position: number } }) {
  const barRow = bars ? (
    <View style={styles.bars}>
      {Array.from({ length: bars.total }, (_, i) => <View key={i} style={[styles.bar, i < bars.position && styles.barOn]} />)}
    </View>
  ) : null;
  const count = bars ? `Card ${bars.position} of ${bars.total}. ` : '';

  if (item.kind === 'day') {
    const { event } = item;
    const sticker = `Pack Day · ${packDayWhenWord(event.localDate, new Date())}`;
    const when = formatPackDayWhen(event);
    const going = goingSummary(event);
    return (
      <View style={[styles.card, styles.day]} accessible accessibilityLabel={`${count}${sticker}. ${event.title}. ${event.placeName}. ${when}. ${going}.`}>
        {barRow}
        <View style={styles.dayBody}>
          <Text style={styles.daySticker}>{sticker}</Text>
          <Text style={styles.dayTitle} numberOfLines={3}>{event.title}</Text>
          <View style={styles.dayRow}><Glyph name="map-marker" size={18} /><Text style={styles.dayText} numberOfLines={2}>{event.placeName}</Text></View>
          <View style={styles.dayRow}><Glyph name="calendar-month" size={18} /><Text style={styles.dayText}>{when}</Text></View>
          <View style={styles.dayRow}><Glyph name="paw" size={18} /><Text style={styles.dayText}>{going}</Text></View>
        </View>
      </View>
    );
  }

  const { dog, outside } = item;
  const photos = getRenderablePhotos(dog.photos);
  const hero = resolveHeroIndex(dog);
  const index = typeof hero === 'number' && hero < photos.length ? hero : 0;
  const sticker = outside ?? dropSticker(dog.age, dog.distanceMiles, km);
  const reason = dropReason(dog.compat.reasons, dog.breed);
  return (
    <View style={styles.card} accessible accessibilityLabel={`${count}${dog.name}. ${sticker ? `${sticker}. ` : ''}${reason}`}>
      <View style={styles.photo}>
        {photos[index] ? (
          // The same default crop as the deck's card: a little above centre.
          <CoverImage uri={photos[index]} focus={focusForPhoto(dog, index, index) ?? { x: 50, y: 24 }} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={styles.noPhoto}><StickerDog size={110} label={`${dog.name}, drawn`} /></View>
        )}
        {barRow}
        {sticker ? <Text style={styles.sticker}>{sticker}</Text> : null}
      </View>
      <View style={styles.foot}>
        <View style={styles.nameRow}>
          <PawIcon size={18} />
          {/* Capped: the card has a fixed height, and at the largest text sizes an
              uncapped name pushed itself under the tab bar. */}
          <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.4}>{dog.name}</Text>
        </View>
        <Text style={styles.reason} numberOfLines={1} maxFontSizeMultiplier={1.6}>{reason}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  peek: { transform: [{ translateY: 10 }, { rotate: '2.5deg' }, { scale: 0.96 }] },
  peekStill: { transform: [{ translateY: 10 }, { scale: 0.96 }] },
  card: { flex: 1, backgroundColor: colors.paper, borderRadius: 22, borderWidth: 2.5, borderColor: colors.ink, overflow: 'hidden' },
  photo: { flex: 1, backgroundColor: colors.note, overflow: 'hidden' },
  noPhoto: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bars: { position: 'absolute', top: 8, left: 12, right: 12, flexDirection: 'row', gap: 4, zIndex: 1 },
  bar: { flex: 1, height: 7, borderRadius: 4, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.paper },
  barOn: { backgroundColor: colors.primary },
  sticker: {
    position: 'absolute', top: 24, right: 12, maxWidth: '85%', fontFamily: fonts.black, fontSize: 13, color: colors.ink, backgroundColor: colors.paper,
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden',
  },
  foot: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10, borderTopWidth: 2, borderColor: colors.ink },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink },
  reason: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.brownMid },
  day: { backgroundColor: '#CBE5AE' },
  dayBody: { flex: 1, justifyContent: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 24 },
  daySticker: {
    alignSelf: 'flex-start', fontFamily: fonts.black, fontSize: 13, color: colors.ink, backgroundColor: colors.paper,
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden',
  },
  dayTitle: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36, color: colors.ink },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dayText: { flexShrink: 1, fontFamily: fonts.black, fontSize: 15, lineHeight: 20, color: colors.ink },
  stampWrap: { position: 'absolute', top: '30%', alignSelf: 'center' },
  stamp: {
    fontFamily: fonts.display, fontSize: 52, lineHeight: 62, color: colors.ink, backgroundColor: colors.primary,
    borderWidth: 3, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 18, overflow: 'hidden',
  },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  main: { flex: 1 },
  round: { width: 56, height: 56, borderRadius: 28, borderWidth: 2.5, borderBottomWidth: 5, borderColor: colors.ink, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ translateY: 1 }], opacity: 0.94 },
});
