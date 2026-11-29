'use client';
// web/app/app/fun/plaque/page.tsx
// Employee of the Month — opened from the Playroom's Treat Lab box. Mirrors
// mobile/app/fun/plaque.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import PlaqueCard from '../../../../components/PlaqueCard';

export default function PlaquePage() {
  return (
    <ToyScreen title="Employee of the Month">
      {(profile) => <PlaqueCard savedProfile={profile} />}
    </ToyScreen>
  );
}
