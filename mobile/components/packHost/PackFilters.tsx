// mobile/components/packHost/PackFilters.tsx
// Filter chips for the Pack Day list. The matching rule lives in shared/packHostView.ts.

import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Chip } from '../sticker';
import type { PackFilter } from '../../../shared/packHostView';

const CHIPS: { id: PackFilter; label: string }[] = [
  { id: 'weekend', label: 'This weekend' },
  { id: 'next-week', label: 'Next week' },
  { id: 'shy', label: 'Shy-dog friendly' },
];

export function FilterChips({ active, onPick }: { active: PackFilter | null; onPick: (f: PackFilter | null) => void }) {
  return (
    <View accessibilityLabel="Filter Pack Days" style={styles.row}>
      {CHIPS.map((c) => (
        <Chip key={c.id} label={c.label} selected={active === c.id} onPress={() => onPick(active === c.id ? null : c.id)} style={{ minHeight: 44 }} />
      ))}
    </View>
  );
}

export function NoMatches({ canHost, onHost }: { canHost: boolean; onHost: () => void }) {
  return (
    <Text style={styles.none}>
      Nothing matches that yet.{' '}
      {canHost && (
        <Text onPress={onHost} accessibilityRole="link" style={styles.link}>Host one</Text>
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  none: { fontFamily: fonts.black, fontSize: 15, color: colors.brownMid, marginBottom: 12 },
  link: { fontFamily: fonts.black, color: colors.primary, textDecorationLine: 'underline' },
});
