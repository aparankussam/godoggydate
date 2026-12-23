// A dog's upcoming bookings with any business, above its reminders. Shows nothing
// when there are none; a confirmed one also appears in the reminders as usual.
// One the business turned down or called off says so here until its time passes.
// Mirrors web/components/DogBookings.tsx.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Slip, Tag } from './pack/kit';
import { colors, fonts, radius } from '../constants/theme';
import { otherZone, type DogBooking } from '../lib/business';
import { useDogBookings } from '../lib/useDogBookings';
import { formatBookingWhen } from '../../shared/business';

const STATUS: Record<DogBooking['status'], string> = {
  requested: 'Waiting', proposed: 'New time', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled', expired: 'No answer',
};

export default function DogBookings({ dogId }: { dogId: string }) {
  const { bookings, failed } = useDogBookings(dogId);
  // Declined, cancelled and unanswered ones stay until their time; the owner already knows about one they cancelled.
  const upcoming = (bookings ?? []).filter((b) => b.cancelledBy !== 'owner' && b.startsAtMs > Date.now());
  if (failed && !bookings) return <Slip tone="error" style={styles.failed}>Couldn’t load bookings. Check your connection and pull to refresh.</Slip>;
  if (upcoming.length === 0) return null;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Bookings</Text>
        {failed && <Text style={styles.small}>Couldn’t refresh. Pull down to try again.</Text>}
        {upcoming.some((b) => otherZone(b.timeZone)) && <Text style={styles.small}>Times are each business’s local time.</Text>}
      </View>
      {upcoming.map((b) => (
        <Pressable
          key={b.id} style={styles.row} accessibilityRole="link"
          // The dog goes too: someone helping with two dogs must land on this one's bookings.
          onPress={() => router.push({ pathname: '/business/[id]', params: { id: b.businessId, dog: dogId } })}
        >
          <View style={styles.text}>
            <Text style={styles.name}>{b.serviceName} · {b.businessName}</Text>
            <Text style={styles.small}>{formatBookingWhen(b)}</Text>
          </View>
          <Tag kraft label={STATUS[b.status]} />
        </Pressable>
      ))}
    </View>
  );
}

// The same card as RemindersSection, which it sits above.
const styles = StyleSheet.create({
  card: { backgroundColor: colors.cream, borderRadius: radius.xl, overflow: 'hidden', marginBottom: 16, borderWidth: 2, borderColor: colors.ink },
  header: { padding: 16, borderBottomWidth: 1, borderBottomColor: colors.creamDark, gap: 2 },
  title: { fontFamily: fonts.black, fontSize: 14, color: colors.brown },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.creamDark },
  text: { flex: 1 },
  name: { fontFamily: fonts.bold, fontSize: 13, color: colors.brown },
  small: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
  failed: { marginBottom: 16 },
});
