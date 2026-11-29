// mobile/app/fun/lifestage.tsx
// Life stage — opened from the Playroom's Treat Lab box. Mirrors
// web/app/app/fun/lifestage/page.tsx.

import { router } from 'expo-router';
import ToyScreen from '../../components/playroom/ToyScreen';
import LifeStageCard from '../../components/LifeStageCard';

export default function LifeStageScreen() {
  return (
    <ToyScreen title="Life stage" current="lifestage">
      {(profile) => (
        <LifeStageCard savedProfile={profile} onEditProfile={() => router.push('/(tabs)/profile')} />
      )}
    </ToyScreen>
  );
}
