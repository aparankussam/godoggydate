'use client';
// web/app/app/fun/adventures/page.tsx
// Adventure Passport — opened from the Playroom's Adventures box. Mirrors
// mobile/app/fun/adventures.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import AdventurePassportWeb from '../../../../components/AdventurePassportWeb';

export default function AdventuresPage() {
  return (
    <ToyScreen title="Adventure Passport">
      {(profile, uid) => <AdventurePassportWeb savedProfile={profile} dogId={uid} />}
    </ToyScreen>
  );
}
