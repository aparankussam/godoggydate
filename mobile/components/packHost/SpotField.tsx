// mobile/components/packHost/SpotField.tsx
// "Where should everyone meet?": the host's past spots as buttons, plus a field for a new one.

import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Chip } from '../sticker';
import { PACK_DAY_LIMITS } from '../../../shared/packDay';

interface Props {
  label: string;
  value: string;
  suggestions: string[];
  onChange: (placeName: string) => void;
}

export default function SpotField({ label, value, suggestions, onChange }: Props) {
  return (
    <View style={styles.box}>
      <Text style={styles.label} accessibilityRole="header">{label}</Text>
      {suggestions.length > 0 && (
        <View style={styles.chips}>
          {suggestions.map((s) => (
            <Chip key={s} label={s} selected={value === s} onPress={() => onChange(s)} style={styles.chip} />
          ))}
        </View>
      )}
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        maxLength={PACK_DAY_LIMITS.maxPlaceLength}
        placeholder="Type a park or trail name"
        placeholderTextColor={colors.brownLight}
        returnKeyType="done"
        accessibilityLabel={label}
      />
      <Text style={styles.help}>Public spots only. Never your home.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  label: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.brownMid },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44 },
  input: { minHeight: 46, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white, borderRadius: 16, paddingHorizontal: 12, fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  help: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
});
