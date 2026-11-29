'use client';
// web/app/app/fun/texts/page.tsx
// Texts from your dog — opened from the Playroom's Zoomies box. Mirrors
// mobile/app/fun/texts.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import TextsSection from '../../../../components/TextsSection';

export default function TextsPage() {
  return (
    <ToyScreen title="Texts from your dog">
      {(profile) => <TextsSection savedProfile={profile} />}
    </ToyScreen>
  );
}
