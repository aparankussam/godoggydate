// mobile/app/fun/plaque.tsx
// Employee of the Month — opened from the Playroom's Treat Lab box. Mirrors
// web/app/app/fun/plaque/page.tsx.

import ToyScreen from '../../components/playroom/ToyScreen';
import PlaqueCard from '../../components/PlaqueCard';

export default function PlaqueScreen() {
  return (
    <ToyScreen title="Employee of the Month" current="plaque">
      {(profile) => <PlaqueCard savedProfile={profile} />}
    </ToyScreen>
  );
}
