'use client';
// web/app/app/fun/lifestage/page.tsx
// Life stage — opened from the Playroom's Treat Lab box. Mirrors
// mobile/app/fun/lifestage.tsx.

import { useRouter } from 'next/navigation';
import ToyScreen from '../../../../components/playroom/ToyScreen';
import LifeStageCard from '../../../../components/LifeStageCard';

export default function LifeStagePage() {
  const router = useRouter();
  return (
    <ToyScreen title="Life stage">
      {(profile) => (
        <LifeStageCard savedProfile={profile} onEditProfile={() => router.push('/app/profile')} />
      )}
    </ToyScreen>
  );
}
