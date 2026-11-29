// mobile/app/fun/texts.tsx
// Texts from your dog — opened from the Playroom's Zoomies box. Mirrors
// web/app/app/fun/texts/page.tsx.

import ToyScreen from '../../components/playroom/ToyScreen';
import TextsSection from '../../components/TextsSection';

export default function TextsScreen() {
  return (
    <ToyScreen title="Texts from your dog" current="texts">
      {(profile) => <TextsSection savedProfile={profile} />}
    </ToyScreen>
  );
}
