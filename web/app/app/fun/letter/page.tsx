'use client';
// web/app/app/fun/letter/page.tsx
// A letter from your dog — opened from the Playroom's Treat Lab box. Only
// writable once a real occasion (Gotcha Day or birthday) is active or coming
// up; otherwise explains what unlocks it. Mirrors mobile/app/fun/letter.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import LetterSection from '../../../../components/LetterSection';
import { pickLetterMilestone } from '../../../../lib/letter';

export default function LetterPage() {
  return (
    <ToyScreen title="A letter from your dog">
      {(profile, uid) => {
        const name = profile.name?.trim() || 'Your dog';
        return pickLetterMilestone(profile) ? (
          <LetterSection savedProfile={profile} userId={uid} />
        ) : (
          <p className="card rounded-2xl p-4 text-sm font-bold text-brown">
            {profile.birthMonth || profile.adoptionDate
              ? `Your dates are saved. A letter from ${name} will be ready the week their birthday or Gotcha Day comes around.`
              : `A letter from ${name} arrives on their Gotcha Day or birthday. Add those dates in Pupfile, under About, and it will be ready the week they come around.`}
          </p>
        );
      }}
    </ToyScreen>
  );
}
