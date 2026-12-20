// mobile/components/FoundingCard.tsx
// The welcome screen's free founding offer, after web's FoundingPackSection.
// Free stage only, with no price and no buy button: the iPhone app sells
// nothing. Hidden once the free spots are gone or if the counter can't be read.

import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, fonts } from '../constants/theme';
import { useFoundingState } from '../lib/founding';
import { PrimaryButton } from './sticker';
import { FOUNDING_FREE_SPOTS, foundingSpotsLeft } from '../../shared/founding';
import { pawTrail } from '../../shared/foundingTrail';

/** Web's DogTag drawn with Views: split ring, disc, stitched circle, hole. */
function DogTag({ number }: { number: number }) {
  return (
    <View style={styles.dogTag} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.ring} />
      <View style={styles.disc}>
        <View style={styles.stitch} />
        <View style={styles.hole} />
        <Text style={styles.dogTagNumber} allowFontScaling={false}>
          #{number}
        </Text>
      </View>
    </View>
  );
}

export default function FoundingCard({ onClaim }: { onClaim: () => void }) {
  const { count, phase } = useFoundingState();
  if (phase !== 'free' || count === null) return null;

  const number = count + 1;
  const left = foundingSpotsLeft(count);
  const { numbers, more } = pawTrail(number, FOUNDING_FREE_SPOTS);

  return (
    <View style={styles.wrap}>
      <View style={styles.tag}>
        <Text style={styles.tagText}>Founding Members</Text>
      </View>
      <View style={styles.card}>
        <DogTag number={number} />
        <Text style={styles.title} accessibilityRole="header">
          Your dog could be{'\n'}Founding Member #{number}
        </Text>
        <View style={styles.offerRow} accessible accessibilityLabel={`A numbered badge, free for the first ${FOUNDING_FREE_SPOTS}`}>
          <Text style={styles.offer}>A numbered badge,</Text>
          <View style={styles.free}>
            <Text style={styles.offer}>FREE</Text>
          </View>
          <Text style={styles.offer}>for the first {FOUNDING_FREE_SPOTS}</Text>
        </View>

        <View style={styles.trail} accessible accessibilityLabel={`Number ${number} is next. ${left} free spots left.`}>
          {numbers.map((n) => {
            const you = n === number;
            return (
              <View key={n} style={styles.spot}>
                <View style={styles.pawBox}>
                  <View style={[styles.paw, n < number && styles.pawTaken, you && styles.pawYou, n > number && styles.pawOpen]}>
                    <MaterialCommunityIcons name="paw" size={you ? 34 : 14} color={n <= number ? colors.paper : colors.ink} />
                  </View>
                </View>
                <Text style={you ? styles.next : styles.num}>{you ? 'You’re next?' : `#${n}`}</Text>
              </View>
            );
          })}
          {more > 0 && <Text style={[styles.num, styles.more]}>+{more}</Text>}
        </View>

        <Text style={styles.left}>
          Only {left} free {left === 1 ? 'spot' : 'spots'} left
        </Text>
        <PrimaryButton label="Claim my free spot" onPress={onClaim} style={styles.claim} />
        <Text style={styles.how}>No payment. Finish your dog’s Pupfile, with 3 photos and your city.</Text>

        {/* iOS can't dash a single border side: show only the top edge of a dashed box. */}
        <View style={styles.rule}>
          <View style={styles.ruleDash} />
        </View>
        <View style={styles.perks}>
          <Text style={styles.perk}>✓ Numbered badge</Text>
          <Text style={styles.perk}>✓ Yours for good</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 18, marginBottom: 14, alignItems: 'center' },
  tag: {
    zIndex: 1,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: -8,
    transform: [{ rotate: '-2deg' }],
  },
  tagText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
  card: {
    alignSelf: 'stretch',
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingTop: 18,
    paddingBottom: 14,
  },
  dogTag: { alignItems: 'center', marginBottom: 8, transform: [{ rotate: '-5deg' }] },
  ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: colors.ink, marginBottom: -7 },
  disc: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2.5,
    borderColor: colors.ink,
    backgroundColor: colors.pup,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stitch: { position: 'absolute', width: 59, height: 59, borderRadius: 29.5, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.ink },
  hole: { position: 'absolute', top: 3, width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.paper },
  dogTagNumber: { fontFamily: fonts.display, fontSize: 27, lineHeight: 32, color: colors.paper, marginTop: 6 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink, textAlign: 'center' },
  offerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 5, marginTop: 6 },
  offer: { fontFamily: fonts.black, fontSize: 14, lineHeight: 22, color: colors.ink },
  free: { backgroundColor: colors.primary, borderRadius: 7, paddingHorizontal: 7 },
  trail: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5, marginTop: 8 },
  spot: { alignItems: 'center', gap: 2 },
  pawBox: { height: 62, justifyContent: 'center' },
  paw: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  pawTaken: { backgroundColor: colors.ink },
  pawYou: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderBottomWidth: 5, borderColor: colors.ink, backgroundColor: colors.pup },
  pawOpen: { borderStyle: 'dashed', opacity: 0.45 },
  num: { fontFamily: fonts.bold, fontSize: 11, color: colors.brownMid },
  next: {
    fontFamily: fonts.black,
    fontSize: 11,
    color: colors.paper,
    backgroundColor: colors.ink,
    borderRadius: 8,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  more: { fontFamily: fonts.black, color: colors.ink, lineHeight: 62 },
  left: { fontFamily: fonts.display, fontSize: 22, color: colors.rose, marginTop: 6, textAlign: 'center' },
  claim: { alignSelf: 'stretch', marginTop: 10, marginHorizontal: 14 },
  how: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.brownMid, textAlign: 'center', marginTop: 10 },
  rule: { alignSelf: 'stretch', height: 2, overflow: 'hidden', marginTop: 12, marginHorizontal: 10 },
  ruleDash: { height: 6, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.border },
  perks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 20, marginTop: 10 },
  perk: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
});
