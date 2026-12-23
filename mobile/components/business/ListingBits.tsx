// A business's phone number and opening hours, for the booking screen and its
// cards. Mirrors web/components/business/ListingBits.tsx.

import { Alert, Linking, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { type } from '../pack/kit';
import { formatClock, type WeekHours } from '../../../shared/business';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Rings the business; where nothing can dial, shows the number instead. */
export function callNumber(phone: string) {
  Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => Alert.alert('Couldn’t start a call', phone));
}

/** A sentence with the number in it. The whole line rings it: a number alone is too small to tap. */
export function CallLine({ before, phone, after, style }: { before: string; phone: string; after: string; style: StyleProp<TextStyle> }) {
  return (
    <Pressable onPress={() => callNumber(phone)} accessibilityRole="link" style={styles.call}>
      <Text style={style}>{before}<Text style={styles.link}>{phone}</Text>{after}</Text>
    </Pressable>
  );
}

/** Days with no times set read "Closed"; a week with none at all says the hours aren't listed. */
export function HoursList({ hours }: { hours: WeekHours }) {
  if (!hours.some(Boolean)) return <Text style={type.soft}>Hours aren’t listed yet.</Text>;
  return (
    <View style={styles.week}>
      {DAYS.map((day, i) => {
        const d = hours[i];
        return (
          <View key={day} style={styles.day} accessible>
            <Text style={type.small}>{day}</Text>
            <Text style={[type.small, styles.times]}>{d ? `${formatClock(d.open)} – ${formatClock(d.close)}` : 'Closed'}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  call: { minHeight: 44, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
  week: { gap: 2 },
  day: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  times: { flexShrink: 1, textAlign: 'right' },
});
