// mobile/components/discover/RadiusChips.tsx
// How far Discover looks: 10 / 25 / 50 / 100 mi (shown in km outside the US), the
// same choices as the website's Discover.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { radiusText } from '../../../shared/discoverLanding';
import { DISCOVER_RADIUS_OPTIONS } from '../../lib/discover';

export default function RadiusChips({ value, onChange, km = false }: { value: number; onChange: (miles: number) => void; km?: boolean }) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Search radius">
      {DISCOVER_RADIUS_OPTIONS.map((miles) => {
        const on = miles === value;
        return (
          <Pressable
            key={miles}
            onPress={() => onChange(miles)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[styles.chip, on && styles.chipOn]}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{radiusText(miles, km)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
  chipTextOn: { color: colors.paper },
});
