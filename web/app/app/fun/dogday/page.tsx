'use client';
// web/app/app/fun/dogday/page.tsx
// National Dog Day — then-and-now photos, opened from the Playroom's Treat Lab
// box. Only offered once there are enough photos; not part of the Collar of
// Charms. Mirrors mobile/app/fun/dogday.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import DiptychSection, { DIPTYCH_MIN_PHOTOS } from '../../../../components/DiptychSection';
import { getRenderablePhotos } from '../../../../lib/photos';

export default function DogDayPage() {
  return (
    <ToyScreen title="National Dog Day">
      {(profile) =>
        getRenderablePhotos(profile.photos).length >= DIPTYCH_MIN_PHOTOS ? (
          <DiptychSection savedProfile={profile} />
        ) : (
          <p className="card rounded-2xl p-4 text-sm font-bold text-brown">
            Add a couple more photos to unlock a then-and-now side by side.
          </p>
        )
      }
    </ToyScreen>
  );
}
