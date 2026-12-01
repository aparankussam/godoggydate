// mobile/components/SniffAgainButton.tsx
// Under the radius on the empty Discover screen: forgets the skips in range so
// those dogs return. Likes, matches and blocks are untouched.

import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import { resetPasses } from '../lib/matching';
import { trackEvent } from '../lib/analytics';
import { NO_SKIPPED_DOGS, SNIFF_AGAIN_HELPER, skippedBackMessage, sniffAgainLabel } from '../../shared/skips';
import { PaperButton } from './pack/kit';

export default function SniffAgainButton({ uid, dogIds }: { uid: string; dogIds: string[] }) {
  const [busy, setBusy] = useState(false);

  async function handlePress() {
    setBusy(true);
    try {
      const count = await resetPasses(uid, dogIds);
      trackEvent('passed_dogs_reset', { count });
      Alert.alert(skippedBackMessage(count));
    } catch (error) {
      console.warn('Failed to bring back skipped dogs', error);
      Alert.alert('We couldn’t bring back your skipped dogs', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.block}>
      {dogIds.length > 0 ? (
        <>
          <PaperButton label={sniffAgainLabel(dogIds.length)} onPress={handlePress} busy={busy} />
          <Text style={styles.line}>{SNIFF_AGAIN_HELPER}</Text>
        </>
      ) : (
        <Text style={styles.line}>{NO_SKIPPED_DOGS}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  line: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.ink, textAlign: 'center' },
});
