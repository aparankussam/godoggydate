// The tabs over a filtered feed: Walkies, Sitter Swap and My Barks.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';

interface Props {
  tabs: { id: string; label: string; count?: number }[];
  selected: string;
  onSelect: (id: string) => void;
}

export default function FeedTabs({ tabs, selected, onSelect }: Props) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = t.id === selected;
        return (
          <Pressable
            key={t.id} onPress={() => onSelect(t.id)}
            accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={t.count === undefined ? t.label : `${t.label}, ${t.count}`}
            style={[styles.tab, on && styles.on]}
          >
            <Text style={[styles.text, on && styles.textOn]} maxFontSizeMultiplier={1.4}>
              {t.count === undefined ? t.label : `${t.label} · ${t.count}`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Wraps on a narrow phone rather than shrinking the words.
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  tab: {
    flexGrow: 1, minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: colors.ink, borderRadius: 999, backgroundColor: colors.cream,
  },
  on: { backgroundColor: colors.ink },
  text: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  textOn: { color: colors.cream },
});
