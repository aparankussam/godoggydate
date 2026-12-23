// mobile/app/fun/letter.tsx
// A letter from your dog — opened from the Playroom's Treat Lab box. Only
// writable once a real occasion (Gotcha Day or birthday) is active or coming
// up; otherwise explains what unlocks it. Mirrors web/app/app/fun/letter/page.tsx.

import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { card } from '../../components/pack/kit';
import ToyScreen from '../../components/playroom/ToyScreen';
import LetterSection from '../../components/LetterSection';
import { pickLetterMilestone } from '../../lib/letter';

export default function LetterScreen() {
  return (
    <ToyScreen title="A letter from your dog" current="letter">
      {(profile, uid) => {
        const name = profile.name?.trim() || 'Your dog';
        return pickLetterMilestone(profile) ? (
          <LetterSection savedProfile={profile} userId={uid} />
        ) : (
          <View style={[card.paper, styles.note]}>
            <Text style={styles.noteText}>
              {profile.birthMonth || profile.adoptionDate
                ? `Your dates are saved. A letter from ${name} will be ready the week their birthday or Gotcha Day comes around.`
                : `A letter from ${name} arrives on their Gotcha Day or birthday. Add those dates in Pupfile, under About, and it will be ready the week they come around.`}
            </Text>
          </View>
        );
      }}
    </ToyScreen>
  );
}

const styles = StyleSheet.create({
  note: { borderRadius: 18, padding: 14 },
  noteText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.ink },
});
