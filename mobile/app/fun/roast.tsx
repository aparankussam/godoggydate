// mobile/app/fun/roast.tsx
// Roast your dog — opened from the Playroom's Zoomies box. Mirrors
// web/app/app/fun/roast/page.tsx.

import ToyScreen from '../../components/playroom/ToyScreen';
import RoastSection from '../../components/RoastSection';

export default function RoastScreen() {
  return (
    <ToyScreen title="Roast your dog" current="roast">
      {(profile) => <RoastSection savedProfile={profile} />}
    </ToyScreen>
  );
}
