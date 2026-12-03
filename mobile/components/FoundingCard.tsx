// mobile/components/FoundingCard.tsx
// The welcome screen's free founding offer, after web's FoundingPackSection.
// Free stage only, with no price and no buy button: the iPhone app sells
// nothing. Hidden once the free spots are gone or if the counter can't be read.

import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, fonts } from '../constants/theme';
import { useFoundingState } from '../lib/founding';
import { FOUNDING_FREE_SPOTS, foundingSpotsLeft } from '../../shared/founding';
import { pawTrail } from '../../shared/foundingTrail';

export default function FoundingCard() {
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
        <Text style={styles.title} accessibilityRole="header">
          Your dog could be Founding{'\n'}Member #{number}
        </Text>
        <Text style={styles.offer}>
          Pro for life, <Text style={styles.free}> FREE </Text> for the first {FOUNDING_FREE_SPOTS}
        </Text>

        <View style={styles.trail} accessible accessibilityLabel={`Number ${number} is next. ${left} free spots left.`}>
          {numbers.map((n) => {
            const you = n === number;
            return (
              <View key={n} style={styles.spot}>
                <View style={styles.pawBox}>
                  <View style={[styles.paw, n < number && styles.pawTaken, you && styles.pawYou, n > number && styles.pawOpen]}>
                    <MaterialCommunityIcons name="paw" size={you ? 34 : 14} color={n < number ? colors.paper : colors.ink} />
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
        <Text style={styles.how}>No payment. Finish your dog’s Pupfile, with 3 photos and your city.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 18, marginBottom: 22, alignItems: 'center' },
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
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: colors.ink, textAlign: 'center' },
  offer: { fontFamily: fonts.black, fontSize: 14, lineHeight: 22, color: colors.ink, textAlign: 'center', marginTop: 4 },
  free: { backgroundColor: colors.primary },
  trail: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5, marginTop: 8 },
  spot: { alignItems: 'center', gap: 2 },
  pawBox: { height: 62, justifyContent: 'center' },
  paw: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  pawTaken: { backgroundColor: colors.ink },
  pawYou: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderBottomWidth: 5, borderColor: colors.ink, backgroundColor: colors.primary },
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
  left: { fontFamily: fonts.display, fontSize: 20, color: colors.rose, marginTop: 6, textAlign: 'center' },
  how: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.brownMid, textAlign: 'center', marginTop: 2 },
});
