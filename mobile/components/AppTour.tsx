// mobile/components/AppTour.tsx
// The first-run tour: a card above the tab bar that walks the five tabs,
// really switching to each one. Mirrors web/components/AppTour.tsx. Mounted by
// app/(tabs)/_layout.tsx, which also ends it when a tab is tapped.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../lib/firebase';
import { markTourSeen, TOUR_STEPS, tourWelcome, type TourTab } from '../lib/tour';
import { PaperCard } from './sticker';
import { PaperButton, PinkButton } from './pack/kit';
import { colors, fonts } from '../constants/theme';

interface Props {
  uid: string;
  dogName: string | undefined;
  /** Distance from the screen's bottom edge: clear of the tab bar. */
  bottom: number;
  onDone: () => void;
}

// The card has to stay above the tab bar with its buttons on screen, so its
// text grows with Dynamic Type only this far (as other cards here do).
const TEXT_SCALE = 1.4;

const goTo = (tab: TourTab) => router.navigate(`/(tabs)/${tab}` as Href);

export default function AppTour({ uid, dogName, bottom, onDone }: Props) {
  const [index, setIndex] = useState(0);
  const [foundingNumber, setFoundingNumber] = useState<number | null>(null);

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
  const isLast = index === TOUR_STEPS.length;
  const { title, body } = isWelcome ? tourWelcome(dogName, foundingNumber) : TOUR_STEPS[index - 1];

  useEffect(() => {
    goTo(isWelcome ? 'discover' : TOUR_STEPS[index - 1].tab);
    const step = isWelcome ? '' : `${index} of ${TOUR_STEPS.length}. `;
    AccessibilityInfo.announceForAccessibility(`${step}${title}. ${body}`);
    // Once per step, not again when the founding number arrives.
  }, [index]);

  function finish() {
    void markTourSeen(uid);
    goTo('discover');
    onDone();
  }

  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <PaperCard style={styles.card}>
        {!isWelcome && (
          <Text style={styles.count} maxFontSizeMultiplier={TEXT_SCALE}>{index} of {TOUR_STEPS.length}</Text>
        )}
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={TEXT_SCALE}>{title}</Text>
        <Text style={styles.body} maxFontSizeMultiplier={TEXT_SCALE}>{body}</Text>
        <View style={styles.row}>
          {!isLast && (
            <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="Skip the tour" style={styles.skip} hitSlop={8}>
              <Text style={styles.skipText} maxFontSizeMultiplier={TEXT_SCALE}>Skip</Text>
            </Pressable>
          )}
          <View style={styles.spacer} />
          {!isWelcome && (
            <PaperButton small label="Back" onPress={() => setIndex(index - 1)} maxTextScale={TEXT_SCALE} lines={1} />
          )}
          <PinkButton
            small
            label={isWelcome ? 'Show me' : isLast ? 'Done' : 'Next'}
            onPress={() => (isLast ? finish() : setIndex(index + 1))}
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
  count: { fontFamily: fonts.bold, fontSize: 13, color: colors.brownMid },
  title: { fontFamily: fonts.display, fontSize: 24, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink, marginTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 },
  skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  skipText: { fontFamily: fonts.bold, fontSize: 15, color: colors.brownMid, textDecorationLine: 'underline' },
  spacer: { flex: 1 },
});
