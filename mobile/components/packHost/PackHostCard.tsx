// mobile/components/packHost/PackHostCard.tsx
// The top of the Pack tab: the big "Host a Pack Day" card and the pinned row for
// your next hosted one. Mirrors web/components/packHost/PackHostCard.tsx.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Glyph } from '../pack/kit';
import { goingSummary } from '../../../shared/packDay';
import type { PackDay } from '../../../shared/packDay';
import { relativeWhenLabel } from '../../../shared/packDayPlans';

export function HostCard({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Host a Pack Day. Pick a plan, pick a spot. About 30 seconds." style={[styles.card, styles.host]}>
      <View style={styles.flex}>
        <Text style={styles.hostTitle}>Host a Pack Day</Text>
        <Text style={styles.hostSub}>Pick a plan, pick a spot. About 30 seconds.</Text>
      </View>
      <Glyph name="chevron-right" size={24} color={colors.cream} />
    </Pressable>
  );
}

export function PinnedRow({ event, now }: { event: PackDay; now: Date }) {
  const when = relativeWhenLabel(event.localDate, event.localTime, now);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/pack/[id]', params: { id: event.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Hosting: ${event.title}, ${when}, ${goingSummary(event)}`}
      style={[styles.card, styles.pinned]}
    >
      <View style={styles.badge}><Text style={styles.badgeText}>Hosting</Text></View>
      <View style={styles.flex}>
        <Text style={styles.pinTitle}>{event.title}</Text>
        <Text style={styles.pinSub}>{when} · {goingSummary(event)}</Text>
      </View>
      <Glyph name="chevron-right" size={18} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, marginBottom: 14 },
  flex: { flex: 1, minWidth: 0 },
  host: { minHeight: 88, paddingHorizontal: 20, paddingVertical: 16, backgroundColor: colors.ink },
  hostTitle: { fontFamily: fonts.display, fontSize: 28, lineHeight: 30, color: colors.cream },
  hostSub: { marginTop: 6, fontFamily: fonts.black, fontSize: 14, lineHeight: 19, color: colors.cream },
  pinned: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.cream },
  badge: { borderRadius: 999, backgroundColor: colors.ink, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontFamily: fonts.black, fontSize: 12, color: colors.cream },
  pinTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23, color: colors.ink },
  pinSub: { fontFamily: fonts.black, fontSize: 13, color: colors.brownMid },
});
