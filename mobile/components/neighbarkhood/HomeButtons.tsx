// "Mine" and the updates bell, in the Neighbarkhood header and its collapsed bar.

import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '../../constants/theme';
import { Glyph, PaperButton } from '../pack/kit';

export default function HomeButtons({ unread }: { unread: boolean }) {
  return (
    <View style={styles.row}>
      <PaperButton small label="Mine" onPress={() => router.push('/pack/mine')} />
      <Pressable
        onPress={() => router.push('/pack/updates')}
        accessibilityRole="button"
        accessibilityLabel={unread ? 'Updates, unread' : 'Updates'}
        style={({ pressed }) => [styles.bell, pressed && styles.pressed]}
      >
        <Glyph name="bell" size={22} />
        {unread && <View style={styles.dot} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bell: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 8, right: 9, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.cream, backgroundColor: colors.rose },
  pressed: { opacity: 0.85 },
});
