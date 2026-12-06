// mobile/components/AppTour.tsx
// The first-run tour: a card above the tab bar that walks the five tabs,
// really switching to each one, then a short finishing card on Discover.
// Mirrors web/components/AppTour.tsx. Mounted by app/(tabs)/_layout.tsx, which
// also ends it when a tab is tapped and rings the tab being explained.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../lib/firebase';
import { markTourSeen, TOUR_STEPS, tourFinish, tourMove, tourWelcome, type PackView, type TourTab } from '../lib/tour';
import { PaperCard } from './sticker';
import { PaperButton, PinkButton } from './pack/kit';
import { colors, fonts } from '../constants/theme';

interface Props {
  uid: string;
  dogName: string | undefined;
  /** Distance from the screen's bottom edge: clear of the tab bar. */
  bottom: number;
  /** The tab being explained, or null on the welcome and finishing cards. */
  onStep: (tab: TourTab | null) => void;
  onDone: () => void;
}

// The card has to stay above the tab bar with its buttons on screen, so its
// text grows with Dynamic Type only this far (as other cards here do).
const TEXT_SCALE = 1.4;

// 0 = welcome, 1..5 = the tabs, 6 = the finishing card back on Discover.
const LAST_STEP = TOUR_STEPS.length;
const FINISH = LAST_STEP + 1;

// Pack reads ?view= once and clears it, so every visit names the view.
const goTo = (tab: TourTab, view: PackView = 'days') =>
  router.navigate((tab === 'pack' ? `/(tabs)/pack?view=${view}` : `/(tabs)/${tab}`) as Href);

const tick = () => { Haptics.selectionAsync().catch(() => { /* no haptics here */ }); };

export default function AppTour({ uid, dogName, bottom, onStep, onDone }: Props) {
  const [index, setIndex] = useState(0);
  const [chip, setChip] = useState<PackView>('days');
  const [foundingNumber, setFoundingNumber] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();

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

  const isWelcome = index === 0;
  const isFinish = index === FINISH;
  const step = isWelcome || isFinish ? null : TOUR_STEPS[index - 1];
  const welcome = tourWelcome(dogName, foundingNumber);
  const { title, body } = isWelcome ? welcome : isFinish ? tourFinish(dogName) : step!;
  const shownBody = step?.chips?.find((c) => c.view === chip)?.body ?? body;

  useEffect(() => {
    // Back into Pack lands on its last view, so name the view every time.
    goTo(step ? step.tab : 'discover', chip);
    onStep(step ? step.tab : null);
    const count = step ? `Step ${index} of ${LAST_STEP}. ` : '';
    AccessibilityInfo.announceForAccessibility(`${count}${title}. ${shownBody}`);
    // Once per step, not again when the founding number arrives.
  }, [index]);

  useEffect(() => () => onStep(null), []);

  // Next (1) or Back (-1); on Pack it walks the three views first.
  function move(dir: 1 | -1) {
    const next = tourMove({ index, chip }, dir);
    if (next.index === index) { pickChip(next.chip); return; }
    tick();
    setChip(next.chip);
    setIndex(next.index);
  }

  function pickChip(view: PackView) {
    tick();
    setChip(view);
    goTo('pack', view);
    const picked = step?.chips?.find((c) => c.view === view);
    if (picked) AccessibilityInfo.announceForAccessibility(picked.body);
  }

  function finish() {
    void markTourSeen(uid);
    goTo('discover');
    onDone();
  }

  const fade = reduceMotion ? undefined : FadeIn.duration(200);

  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <PaperCard style={styles.card}>
        <Animated.View key={index} entering={fade}>
          {isWelcome && welcome.tag && (
            <View style={styles.tag}>
              <MaterialCommunityIcons name="paw" size={13} color={colors.gold} />
              <Text style={styles.tagText} maxFontSizeMultiplier={TEXT_SCALE}>{welcome.tag}</Text>
            </View>
          )}
          {step && (
            <View style={styles.dots} accessible accessibilityLabel={`Step ${index} of ${LAST_STEP}`}>
              {TOUR_STEPS.map((s, i) => (
                <MaterialCommunityIcons
                  key={s.tab}
                  name="paw"
                  size={i === index - 1 ? 17 : 13}
                  color={colors.rose}
                  style={i < index ? undefined : styles.dotAhead}
                />
              ))}
            </View>
          )}
          <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={TEXT_SCALE}>{title}</Text>
          {step?.chips && (
            <View style={styles.chips}>
              {step.chips.map((c) => {
                const on = chip === c.view;
                return (
                  <Pressable
                    key={c.view}
                    onPress={() => pickChip(c.view)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    hitSlop={4}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]} maxFontSizeMultiplier={TEXT_SCALE}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Animated.View key={chip} entering={step?.chips ? fade : undefined}>
            <Text style={styles.body} maxFontSizeMultiplier={TEXT_SCALE}>{shownBody}</Text>
          </Animated.View>
        </Animated.View>
        <View style={styles.row}>
          {!isFinish && (
            <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="Skip the tour" style={styles.skip} hitSlop={8}>
              <Text style={styles.skipText} maxFontSizeMultiplier={TEXT_SCALE}>Skip</Text>
            </Pressable>
          )}
          <View style={styles.spacer} />
          {step && (
            <PaperButton small label="Back" onPress={() => move(-1)} maxTextScale={TEXT_SCALE} lines={1} />
          )}
          <PinkButton
            small
            label={isWelcome ? 'Show me' : isFinish ? 'Let’s go' : 'Next'}
            onPress={() => (isFinish ? finish() : move(1))}
            maxTextScale={TEXT_SCALE}
            lines={1}
          />
        </View>
      </PaperCard>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12 },
  card: { padding: 16 },
  tag: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    backgroundColor: colors.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 8,
  },
  tagText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: colors.gold },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  dotAhead: { opacity: 0.25 },
  title: { fontFamily: fonts.display, fontSize: 24, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: {
    minHeight: 36, justifyContent: 'center', paddingHorizontal: 12,
    borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper,
  },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  chipTextOn: { color: colors.paper },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink, marginTop: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 },
  skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  skipText: { fontFamily: fonts.bold, fontSize: 15, color: colors.brownMid, textDecorationLine: 'underline' },
  spacer: { flex: 1 },
});
