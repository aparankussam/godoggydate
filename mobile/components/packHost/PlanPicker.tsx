// mobile/components/packHost/PlanPicker.tsx
// Step 1: ready-made plans. Tapping one opens it in place to choose where to meet.

import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Heading } from '../pack/kit';
import { PACK_DAY_FORMATS, PACK_DAY_LIMITS } from '../../../shared/packDay';
import type { PackDayFormat } from '../../../shared/packDay';
import { relativeWhenLabel } from '../../../shared/packDayPlans';
import type { PackDayPlan } from '../../../shared/packDayPlans';
import PackDayScene from './PackDayScene';
import SpotField from './SpotField';

interface Props {
  dogName: string;
  dogPhoto: string | null;
  plans: PackDayPlan[];
  selectedId: string | null;
  placeName: string;
  suggestions: string[];
  now: Date;
  onSelect: (plan: PackDayPlan) => void;
  onPlace: (placeName: string) => void;
  onChange: () => void;
  onMakeOwn: () => void;
}

/** The host's photo for walks and small-dog socials; a drawn evening scene for the slow walk. */
export function PackDayPicture({ format, photo, style }: { format: PackDayFormat; photo: string | null; style?: StyleProp<ViewStyle> }) {
  if (photo && format !== 'slow-walk') return <Image source={{ uri: photo }} style={style as object} accessibilityIgnoresInvertColors />;
  return <PackDayScene format={format} style={style} />;
}

export default function PlanPicker({ dogName, dogPhoto, plans, selectedId, placeName, suggestions, now, onSelect, onPlace, onChange, onMakeOwn }: Props) {
  return (
    <View style={styles.list}>
      <View style={{ gap: 6 }}>
        <Heading size={32}>What should {dogName} host?</Heading>
        <Text style={styles.sub}>Tap a plan. You can change any part of it.</Text>
      </View>

      {plans.map((plan) => {
        const open = plan.id === selectedId;
        const when = relativeWhenLabel(plan.localDate, plan.localTime, now);
        return (
          <View key={plan.id} style={[styles.card, open && styles.cardOpen]}>
            <Pressable
              onPress={() => onSelect(plan)}
              accessibilityRole="button"
              accessibilityLabel={`${plan.name}, ${when}, ${PACK_DAY_FORMATS[plan.format].label}`}
              accessibilityState={{ selected: open, expanded: open }}
              style={styles.head}
            >
              <PackDayPicture format={plan.format} photo={dogPhoto} style={styles.pic} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{plan.name}</Text>
                <Text style={styles.when}>{when}</Text>
                <Text style={styles.fmt}>{PACK_DAY_FORMATS[plan.format].label}</Text>
              </View>
              <View style={[styles.tick, open && { backgroundColor: colors.primary }]}>{open && <Text style={styles.tickText}>✓</Text>}</View>
            </Pressable>
            {open && (
              <View style={styles.more}>
                <View style={styles.pills}>
                  <Text style={styles.pill}>{when}</Text>
                  <Text style={styles.pill}>{PACK_DAY_LIMITS.defaultDurationMinutes} min · up to {PACK_DAY_LIMITS.defaultCapacity} dogs</Text>
                  <Pressable onPress={onChange} accessibilityRole="button" accessibilityLabel="Change plan details" style={styles.change}>
                    <Text style={styles.changeText}>Change</Text>
                  </Pressable>
                </View>
                <SpotField label="Where should everyone meet?" value={placeName} suggestions={suggestions} onChange={onPlace} />
              </View>
            )}
          </View>
        );
      })}

      <Pressable onPress={onMakeOwn} accessibilityRole="button" accessibilityLabel="Make my own" style={styles.own}>
        <View style={styles.plus}><Text style={styles.plusText}>+</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>Make my own</Text>
          <Text style={styles.sub}>Choose every detail yourself</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  sub: { fontFamily: fonts.bold, fontSize: 15, color: colors.brownMid },
  card: { overflow: 'hidden', borderRadius: 20, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream },
  cardOpen: { borderWidth: 3 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, minHeight: 44 },
  pic: { width: 76, height: 76, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden' },
  name: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  when: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, marginTop: 2 },
  fmt: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
  tick: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  tickText: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  more: { gap: 10, padding: 12, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pill: { overflow: 'hidden', borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.note, paddingHorizontal: 10, paddingVertical: 6, fontFamily: fonts.black, fontSize: 12, color: colors.ink },
  change: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  changeText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },
  own: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, padding: 12, borderRadius: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.ink },
  plus: { width: 52, height: 52, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  plusText: { fontFamily: fonts.black, fontSize: 26, color: colors.ink },
});
