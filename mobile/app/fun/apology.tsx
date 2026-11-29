// mobile/app/fun/apology.tsx
// Notes-App Apology — opened from the Playroom's Zoomies box. Mirrors
// web/app/app/fun/apology/page.tsx.

import ToyScreen from '../../components/playroom/ToyScreen';
import ApologySection from '../../components/ApologySection';

export default function ApologyScreen() {
  return (
    <ToyScreen title="Notes-App Apology" current="apology">
      {(profile) => <ApologySection savedProfile={profile} />}
    </ToyScreen>
  );
}
