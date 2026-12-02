// The "⋯" menu: what a card keeps out of sight, as a bottom sheet.

import { Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/theme';
import { Glyph, type GlyphName, Heading, PaperButton, type } from '../pack/kit';

export interface ActionItem { key: string; label: string; icon: GlyphName; danger?: boolean; onPress: () => void }

export default function ActionSheet({ visible, title, items, onClose }: {
  visible: boolean; title: string; items: ActionItem[]; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen} accessibilityViewIsModal>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close options" />
        <SafeAreaView style={styles.sheet}>
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <Heading size={22}>{title}</Heading>
            {items.map((item) => (
              <Pressable
                key={item.key} accessibilityRole="button"
                onPress={() => { onClose(); item.onPress(); }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <Glyph name={item.icon} size={22} color={item.danger ? colors.rose : colors.ink} />
                <Text style={[type.strong, styles.label, item.danger && styles.danger]}>{item.label}</Text>
              </Pressable>
            ))}
            <PaperButton label="Cancel" onPress={onClose} />
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  backdrop: { flex: 1 },
  sheet: { maxHeight: '85%', backgroundColor: colors.sky, borderTopWidth: 2, borderColor: colors.ink, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  content: { padding: 16, gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, backgroundColor: colors.cream,
  },
  label: { flex: 1 },
  danger: { color: colors.rose },
  pressed: { opacity: 0.85 },
});
