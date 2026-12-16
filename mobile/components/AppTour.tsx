// mobile/components/AppTour.tsx
// The first-run tour as a moving spotlight: the screen dims, a hole opens round
// the real thing being explained (the drop card, a Pack view tab, Zoomies, the
// siren...), and a navy bubble points at it. Between stops the hole glides and
// the screen scrolls to the next one, with paw prints along the way. A story
// bar shows the five pages, each filling in parts. A first run ends on the WOOF
// button: tapping it likes the dog and closes the tour. Screens mark their
// targets with lib/tourTargets. Mirrors web/components/AppTour.tsx. Mounted by
// app/(tabs)/_layout.tsx.

import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
  Easing, FadeIn, FadeInDown, FadeOut, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../lib/firebase';
import {
  finale, markTourSeen, stepPast, storyFill, TOUR_PAGES, TOUR_STOPS, tourFinish, tourWelcome, WOOF_STOP,
  type TourStop, type TourTab,
} from '../lib/tour';
import { getTourTopKind, measureTourTarget, onTourPress, scrollTourTargetIntoView, useTourLayoutTick, type TourSpot } from '../lib/tourTargets';
import { PinkButton } from './pack/kit';
import { colors, fonts } from '../constants/theme';

interface Props {
  uid: string;
  dogName: string | undefined;
  /** Asked for again from Pupfile settings: end on the card, never WOOF. */
  replay: boolean;
  onDone: () => void;
}

type Stop = TourStop & { tab: TourTab; page: number; part: number };

// The bubble has to keep its buttons on screen, so its text grows with
// Dynamic Type only this far (as other cards here do).
const TEXT_SCALE = 1.4;

// 0 = welcome, 1..N = the stops, N+1 = the finale (WOOF or the closing card).
const FINISH = TOUR_STOPS.length + 1;
const WOOF: Stop = { ...WOOF_STOP, tab: 'discover', page: TOUR_PAGES.length - 1, part: 0 };

const PAD = 6; // breathing room round the spotlit element
const GAP = 14; // bubble to spotlight, arrow included
const EDGE = 12;
const WIDTH = { small: 280, large: 340 } as const; // 280: Skip, Back and Next fit on one row at default text size
const MISSING_AFTER = 1500; // ms on the screen before an absent target counts as missing
const GLIDE = { duration: 350, easing: Easing.out(Easing.cubic) };
const SCRIM = 'rgba(20, 14, 40, 0.7)';
const CREAM_SOFT = 'rgba(255, 249, 236, 0.9)';
const CREAM_FAINT = 'rgba(255, 249, 236, 0.3)';

const stopAt = (index: number): Stop | null => TOUR_STOPS[index - 1] ?? null;

// Screens read their param (Pack's ?view=, Pupfile's ?tab=) and clear it, so every visit names it.
const goTo = (s: Stop | null) =>
  router.navigate((s ? `/(tabs)/${s.tab}${s.query ? `?${s.query}` : ''}` : '/(tabs)/discover') as Href);

const tick = () => { Haptics.selectionAsync().catch(() => { /* no haptics here */ }); };

export default function AppTour({ uid, dogName, replay, onDone }: Props) {
  const [index, setIndex] = useState(0);
  // Only at the finale: WOOF on a first run with a dog on top, otherwise the card.
  const [ending, setEnding] = useState<'woof' | 'card' | null>(null);
  const [foundingNumber, setFoundingNumber] = useState<number | null>(null);
  const [spot, setSpot] = useState<TourSpot | null>(null);
  const [tipH, setTipH] = useState(180);
  const [paws, setPaws] = useState<{ key: number; from: { x: number; y: number }; to: { x: number; y: number } } | null>(null);
  // The overlay's own place in the window, so measured targets line up with it.
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const rootRef = useRef<View>(null);
  const missing = useRef(new Set<number>());
  const lastDir = useRef<1 | -1>(1);
  const lastSpot = useRef<{ index: number; centre: { x: number; y: number } } | null>(null);
  const { width: vw, height: vh } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const layoutTick = useTourLayoutTick();

  // The number is given by a Cloud Function a moment after the first save.
  useEffect(() => {
    const { db } = getFirebase();
    return onSnapshot(
      doc(db, 'dogs', uid),
      (snap) => {
        const n = snap.data()?.foundingPackNumber;
        setFoundingNumber(typeof n === 'number' ? n : null);
      },
      () => { /* offline: the welcome just skips the number */ },
    );
  }, [uid]);

  const step = index === FINISH ? (ending === 'woof' ? WOOF : null) : stopAt(index);
  const isWelcome = index === 0;
  // The first stop has nothing to go back to but the welcome, so it shows no Back.
  const previous = stepPast(index, -1, (i) => missing.current.has(i));
  const canGoBack = previous !== index && previous !== 0;
  const isCard = index === FINISH && ending === 'card';
  const isWoof = step?.target === 'drop-woof';
  const pending = index === FINISH && !ending; // waiting to see what's on top of the drop
  const welcome = tourWelcome(dogName, foundingNumber);
  const { title, body } = isWelcome ? welcome : isCard ? tourFinish(dogName) : step ?? { title: '', body: '' };

  // Each stop really goes to its screen, and says where it is.
  useEffect(() => {
    if (index !== FINISH) goTo(stopAt(index));
    else if (!ending) goTo(null);
    if (pending) return;
    const page = step && !isWoof ? TOUR_PAGES[step.page] : null;
    const where = page && step ? `Page ${step.page + 1} of ${TOUR_PAGES.length}, stop ${step.part + 1} of ${page.stops.length}. ` : '';
    const how = isWoof ? ' Tap WOOF, or press Done.' : '';
    AccessibilityInfo.announceForAccessibility(`${where}${title}. ${body}${how}`);
    // Once per stop, not again when the founding number arrives.
  }, [index, ending]);

  // At the finale, look at what's on top of today's drop.
  useEffect(() => {
    if (!pending) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const kind = getTourTopKind();
      if (kind || Date.now() - startedAt > MISSING_AFTER) setEnding(finale(replay, kind));
    }, 100);
    return () => clearInterval(timer);
  }, [pending, replay]);

  // Find the target, scroll it to the middle once, then follow it; give up on it
  // after MISSING_AFTER and move on.
  const scrolledFor = useRef(-1);
  const shownAt = useRef(0);
  useEffect(() => { shownAt.current = Date.now(); }, [index, ending]);
  useEffect(() => {
    // The old hole stays put until the new target is measured, so it glides there.
    if (!step) { setSpot(null); return undefined; }
    let cancelled = false;
    const look = async () => {
      if (scrolledFor.current !== index) {
        const first = await measureTourTarget(step.target);
        if (cancelled) return;
        if (first) {
          scrolledFor.current = index;
          await scrollTourTargetIntoView(step.tab, step.target, vh, !reduceMotion);
        }
      }
      const s = await measureTourTarget(step.target);
      if (cancelled) return;
      // The drop can change under the finale; never leave a hole over a Pack Day's "I'm in".
      if (step === WOOF && finale(replay, getTourTopKind(), !!s) === 'card') {
        setEnding('card');
        return;
      }
      if (s) {
        setSpot((prev) => (prev && prev.x === s.x && prev.y === s.y && prev.width === s.width && prev.height === s.height ? prev : s));
      } else if (index !== FINISH && Date.now() - shownAt.current > MISSING_AFTER) {
        missing.current.add(index);
        move(lastDir.current);
      }
    };
    void look();
    const timer = setInterval(() => { void look(); }, 250);
    return () => { cancelled = true; clearInterval(timer); };
    // Once per stop (and when a target lays out); move() reads this render's index.
  }, [index, ending, layoutTick, vh, reduceMotion]);

  // The finale's WOOF: DropStack says when it was pressed.
  useEffect(() => {
    if (!isWoof) return undefined;
    return onTourPress((id) => { if (id === 'drop-woof') finish(false); });
  }, [isWoof]);

  // Next (1) or Back (-1), past any stop whose target never showed.
  function move(dir: 1 | -1) {
    if (index === FINISH && dir === 1) { finish(true); return; }
    const next = stepPast(index, dir, (i) => missing.current.has(i));
    if (next === index) return;
    tick();
    lastDir.current = dir;
    setEnding(null);
    setIndex(next);
  }

  function finish(goHome: boolean) {
    void markTourSeen(uid);
    if (goHome) goTo(null);
    onDone();
  }

  const hole = step && spot
    ? { x: spot.x - origin.x - PAD, y: spot.y - origin.y - PAD, w: spot.width + PAD * 2, h: spot.height + PAD * 2 }
    : null;

  // The hole glides from stop to stop.
  const hx = useSharedValue(0);
  const hy = useSharedValue(0);
  const hw = useSharedValue(0);
  const hh = useSharedValue(0);
  useEffect(() => {
    if (!hole) return;
    const set = (v: { value: number }, to: number) => { v.value = reduceMotion ? to : withTiming(to, GLIDE); };
    set(hx, hole.x); set(hy, hole.y); set(hw, hole.w); set(hh, hole.h);
  }, [hole?.x, hole?.y, hole?.w, hole?.h, reduceMotion]);
  const topPane = useAnimatedStyle(() => ({ top: 0, left: 0, right: 0, height: Math.max(hy.value, 0) }));
  const bottomPane = useAnimatedStyle(() => ({ top: hy.value + hh.value, left: 0, right: 0, bottom: 0 }));
  const leftPane = useAnimatedStyle(() => ({ top: hy.value, height: hh.value, left: 0, width: Math.max(hx.value, 0) }));
  const rightPane = useAnimatedStyle(() => ({ top: hy.value, height: hh.value, left: hx.value + hw.value, right: 0 }));
  const ringStyle = useAnimatedStyle(() => ({ top: hy.value, left: hx.value, width: hw.value, height: hh.value }));

  // Paw prints along the way whenever the hole hops to a new stop.
  useEffect(() => {
    if (!hole) return;
    const centre = { x: hole.x + hole.w / 2, y: hole.y + hole.h / 2 };
    const from = lastSpot.current;
    lastSpot.current = { index, centre };
    if (from && from.index !== index && !reduceMotion) setPaws({ key: index, from: from.centre, to: centre });
  }, [hole?.x, hole?.y, index]);
  useEffect(() => {
    if (!paws) return undefined;
    const t = setTimeout(() => setPaws(null), 700);
    return () => clearTimeout(t);
  }, [paws]);

  // Where the bubble goes: above the target low on screen, below it high up, or
  // over a tall card's bottom edge when neither fits.
  const tipWidth = Math.min(WIDTH[step?.size ?? 'large'], vw - EDGE * 2);
  let tipStyle: ViewStyle = { width: tipWidth, alignSelf: 'center' };
  let arrowStyle: ViewStyle | null = null;
  if (hole) {
    const cx = hole.x + hole.w / 2;
    const left = Math.min(Math.max(cx - tipWidth / 2, EDGE), vw - tipWidth - EDGE);
    const arrowLeft = Math.min(Math.max(cx - left - 7, 18), tipWidth - 32);
    const fitsAbove = hole.y - GAP - tipH >= insets.top + EDGE;
    const fitsBelow = hole.y + hole.h + GAP + tipH <= vh - insets.bottom - EDGE;
    const preferAbove = hole.y + hole.h / 2 > vh / 2;
    let side: 'above' | 'below' | 'over' = preferAbove ? 'above' : 'below';
    if (preferAbove && !fitsAbove && fitsBelow) side = 'below';
    else if (!preferAbove && !fitsBelow && fitsAbove) side = 'above';
    else if (!fitsAbove && !fitsBelow && step?.target === 'drop-card') side = 'over';
    if (side === 'over') {
      tipStyle = { position: 'absolute', width: tipWidth, left, bottom: vh - (hole.y + hole.h) + 12 };
    } else if (side === 'above') {
      tipStyle = { position: 'absolute', width: tipWidth, left, bottom: vh - hole.y + GAP };
      arrowStyle = { left: arrowLeft, bottom: -8, borderBottomWidth: 2, borderRightWidth: 2 };
    } else {
      tipStyle = { position: 'absolute', width: tipWidth, left, top: hole.y + hole.h + GAP };
      arrowStyle = { left: arrowLeft, top: -8, borderTopWidth: 2, borderLeftWidth: 2 };
    }
  }

  const fade = reduceMotion ? undefined : FadeIn.duration(200);
  const glide = reduceMotion ? undefined : LinearTransition.duration(350).easing(Easing.out(Easing.cubic));
  const fill = storyFill(index);

  return (
    <View
      ref={rootRef}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      accessibilityViewIsModal
      onLayout={() => rootRef.current?.measureInWindow((x, y) => setOrigin((o) => (o.x === x && o.y === y ? o : { x, y })))}
    >
      {/* Catches taps on the dimmed screen, so the screen beneath stays put. At
          WOOF the four panes catch them instead, leaving the hole open. */}
      {!isWoof && (
        <Pressable
          style={StyleSheet.absoluteFill}
          accessible={false}
          onPress={(e) => { if (step) move(e.nativeEvent.locationX < vw / 3 ? -1 : 1); }}
        />
      )}

      {/* The scrim: four panes round the hole, or one over everything. */}
      {hole ? (
        <>
          {[topPane, bottomPane, leftPane, rightPane].map((pane, i) => (
            <Animated.View
              key={i}
              pointerEvents={isWoof ? 'auto' : 'none'}
              onStartShouldSetResponder={() => isWoof}
              style={[styles.scrim, pane]}
            />
          ))}
          {/* The hole is square and the ring is round: dim the corners between them. */}
          <Animated.View pointerEvents="none" style={[styles.corners, ringStyle]}>
            <View style={styles.cornerFill} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
        </>
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SCRIM }]} />
      )}

      {paws && [0.25, 0.5, 0.75].map((t, i) => (
        <Animated.View
          key={`${paws.key}-${i}`}
          pointerEvents="none"
          entering={FadeIn.duration(160).delay(i * 90)}
          exiting={FadeOut.duration(200)}
          style={[styles.paw, {
            left: paws.from.x + (paws.to.x - paws.from.x) * t - 9,
            top: paws.from.y + (paws.to.y - paws.from.y) * t - 9,
            transform: [{ rotate: i % 2 ? '18deg' : '-18deg' }],
          }]}
        >
          <MaterialCommunityIcons name="paw" size={18} color={colors.paper} />
        </Animated.View>
      ))}

      {isWoof && hole && !reduceMotion && Array.from({ length: 8 }, (_, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          entering={FadeInDown.duration(400).delay(i * 40)}
          style={[styles.paw, { left: hole.x + ((i * 37) % Math.max(hole.w, 1)), top: Math.max(hole.y - 24 - (i % 3) * 14, insets.top) }]}
        >
          <MaterialCommunityIcons name="bone" size={20} color={colors.gold} />
        </Animated.View>
      ))}

      {/* The story bar: one segment per page, filling in parts. */}
      {index > 0 && (
        <View style={[styles.bar, { top: insets.top + 8 }]} pointerEvents="none">
          <View style={styles.segments} accessible={false} importantForAccessibility="no-hide-descendants">
            {TOUR_PAGES.map((p, i) => (
              <View key={p.tab} style={styles.segment}>
                <View style={[styles.segmentFill, { width: `${fill[i] * 100}%` }]} />
              </View>
            ))}
          </View>
        </View>
      )}

      {!pending && (
        <View style={hole ? StyleSheet.absoluteFill : styles.centre} pointerEvents="box-none">
          <Animated.View
            layout={glide}
            style={[styles.tip, tipStyle]}
            onLayout={(e) => { const h = e.nativeEvent.layout.height; if (Math.abs(h - tipH) > 1) setTipH(h); }}
          >
            {arrowStyle && <View style={[styles.arrow, arrowStyle]} />}
            <Animated.View key={`${index}-${ending ?? ''}`} entering={fade}>
              {isWelcome && welcome.tag && (
                <View style={styles.tag}>
                  <MaterialCommunityIcons name="paw" size={13} color={colors.ink} />
                  <Text style={styles.tagText} maxFontSizeMultiplier={TEXT_SCALE}>{welcome.tag}</Text>
                </View>
              )}
              <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={TEXT_SCALE}>{title}</Text>
              <Text style={styles.body} maxFontSizeMultiplier={TEXT_SCALE}>{body}</Text>
            </Animated.View>
            <View style={styles.row}>
              {/* Skip lives here, not up top, where it would cover the screen's own buttons. */}
              {!isCard && (
                <Pressable onPress={() => finish(true)} accessibilityRole="button" accessibilityLabel={isWelcome ? 'Not now, skip the tour' : isWoof ? 'Done, close the tour' : 'Skip the tour'} style={styles.skip} hitSlop={8}>
                  <Text style={styles.notNow} maxFontSizeMultiplier={TEXT_SCALE}>{isWelcome ? 'Not now' : isWoof ? 'Done' : 'Skip'}</Text>
                </Pressable>
              )}
              <View style={styles.spacer} />
              {step && canGoBack && (
                <Pressable onPress={() => move(-1)} accessibilityRole="button" style={({ pressed }) => [styles.back, pressed && styles.backPressed]} hitSlop={4}>
                  <Text style={styles.backText} maxFontSizeMultiplier={TEXT_SCALE} numberOfLines={1}>Back</Text>
                </Pressable>
              )}
              {!isWoof && (
                <PinkButton
                  small
                  label={isWelcome ? 'Show me' : isCard ? 'Let’s go' : 'Next'}
                  onPress={() => (isCard ? finish(true) : move(1))}
                  maxTextScale={TEXT_SCALE}
                  lines={1}
                />
              )}
            </View>
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', backgroundColor: SCRIM },
  ring: { position: 'absolute', borderRadius: 18, borderWidth: 3, borderColor: colors.primary },
  corners: { position: 'absolute', overflow: 'hidden' },
  // A thick border whose inner edge is the ring's curve (inner radius = 42 - 24 = 18).
  cornerFill: { position: 'absolute', top: -24, left: -24, right: -24, bottom: -24, borderWidth: 24, borderRadius: 42, borderColor: SCRIM },
  paw: { position: 'absolute' },
  centre: { ...StyleSheet.absoluteFillObject, justifyContent: 'center' },
  bar: { position: 'absolute', left: 12, right: 12 },
  segments: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: CREAM_FAINT, overflow: 'hidden' },
  segmentFill: { height: 4, borderRadius: 2, backgroundColor: colors.paper },
  skip: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  tip: {
    backgroundColor: colors.ink, borderRadius: 24, padding: 18, borderWidth: 2, borderColor: colors.paper,
    shadowColor: '#140E28', shadowOpacity: 0.45, shadowRadius: 20, shadowOffset: { width: 0, height: 12 },
  },
  arrow: { position: 'absolute', width: 14, height: 14, backgroundColor: colors.ink, borderColor: colors.paper, transform: [{ rotate: '45deg' }] },
  tag: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    backgroundColor: colors.gold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 8,
  },
  tagText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 24, color: colors.paper },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: CREAM_SOFT, marginTop: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 },
  notNow: { fontFamily: fonts.bold, fontSize: 15, color: CREAM_SOFT, textDecorationLine: 'underline' },
  spacer: { flex: 1 },
  back: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: 16,
    borderRadius: 999, borderWidth: 2, borderColor: CREAM_FAINT,
  },
  backPressed: { borderColor: colors.paper },
  backText: { fontFamily: fonts.bold, fontSize: 15, color: colors.paper },
});
