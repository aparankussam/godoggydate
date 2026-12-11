// mobile/components/packHost/MonthGrid.tsx
// "Other day": the next 30 days as weeks starting Sunday. Days outside the range are dimmed and disabled.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { monthGridDays, relativeWhenLabel } from '../../../shared/packDayPlans';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function MonthGrid({ now, value, onPick }: { now: Date; value: string | null; onPick: (localDate: string) => void }) {
  const days = monthGridDays(now);
  const weeks: typeof days[] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return (
    <View accessibilityLabel="Pick a day" style={styles.grid}>
      <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {WEEKDAYS.map((d) => <Text key={d} style={styles.head}>{d}</Text>)}
      </View>
      {weeks.map((week) => (
        <View key={week[0].localDate} style={styles.row}>
          {week.map((d) => {
            const on = value === d.localDate;
            return (
              <Pressable
                key={d.localDate}
                disabled={!d.inRange}
                onPress={() => onPick(d.localDate)}
                accessibilityRole="button"
                accessibilityLabel={relativeWhenLabel(d.localDate, '09:00', now).replace(/ · [^·]*$/, '')}
                accessibilityState={{ selected: on, disabled: !d.inRange }}
                style={[styles.cell, on ? styles.cellOn : d.inRange ? styles.cellIn : styles.cellOut]}
              >
                <Text style={[styles.day, on && { color: colors.cream }, !d.inRange && { opacity: 0.4 }]}>{d.day}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 4, marginTop: 12 },
  row: { flexDirection: 'row', gap: 4 },
  head: { flex: 1, textAlign: 'center', fontFamily: fonts.black, fontSize: 11, color: colors.brownMid },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 2 },
  cellIn: { borderColor: colors.ink, backgroundColor: colors.white },
  cellOn: { borderColor: colors.ink, backgroundColor: colors.ink },
  cellOut: { borderColor: 'transparent' },
  day: { fontFamily: fonts.black, fontSize: 15, color: colors.ink },
});
