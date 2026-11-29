'use client';
// web/app/app/fun/wanted/page.tsx
// Wanted Poster — opened from the Playroom's Treat Lab box. Mirrors
// mobile/app/fun/wanted.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import WantedPosterWeb from '../../../../components/WantedPosterWeb';

export default function WantedPage() {
  return (
    <ToyScreen title="Wanted Poster">
      {(profile, uid) => <WantedPosterWeb savedProfile={profile} dogId={uid} />}
    </ToyScreen>
  );
}
