'use client';
// web/app/app/fun/roast/page.tsx
// Roast your dog — opened from the Playroom's Zoomies box. Mirrors
// mobile/app/fun/roast.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import RoastSection from '../../../../components/RoastSection';

export default function RoastPage() {
  return (
    <ToyScreen title="Roast your dog">
      {(profile) => <RoastSection savedProfile={profile} />}
    </ToyScreen>
  );
}
