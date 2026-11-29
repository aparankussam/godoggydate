'use client';
// web/app/app/fun/apology/page.tsx
// Notes-App Apology — opened from the Playroom's Zoomies box. Mirrors
// mobile/app/fun/apology.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import ApologySection from '../../../../components/ApologySection';

export default function ApologyPage() {
  return (
    <ToyScreen title="Notes-App Apology">
      {(profile) => <ApologySection savedProfile={profile} />}
    </ToyScreen>
  );
}
