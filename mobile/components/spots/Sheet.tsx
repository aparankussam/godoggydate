// The pop-up the Sniff Spots forms open in.

import type { ReactNode } from 'react';
import { Modal, SafeAreaView, ScrollView, StyleSheet } from 'react-native';
import { colors } from '../../constants/theme';

export default function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {children}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky },
  content: { padding: 16, gap: 10 },
});
