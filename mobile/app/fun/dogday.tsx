// mobile/app/fun/dogday.tsx
// National Dog Day — then-and-now photos, opened from the Playroom's Treat Lab
// box. Only offered once there are enough photos; not part of the Collar of
// Charms. Mirrors web/app/app/fun/dogday/page.tsx.

import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { card } from '../../components/pack/kit';
import ToyScreen from '../../components/playroom/ToyScreen';
import DiptychSection, { shouldShowDiptych } from '../../components/DiptychSection';

export default function DogDayScreen() {
  return (
    <ToyScreen title="National Dog Day" current="dogday">
      {(profile) =>
        shouldShowDiptych(profile) ? (
          <DiptychSection savedProfile={profile} />
        ) : (
          <View style={[card.paper, styles.note]}>
            <Text style={styles.noteText}>Add a couple more photos to unlock a then-and-now side by side.</Text>
          </View>
        )
      }
    </ToyScreen>
  );
}

const styles = StyleSheet.create({
  note: { borderRadius: 18, padding: 14 },
  noteText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.ink },
});
