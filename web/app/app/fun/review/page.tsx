'use client';
// web/app/app/fun/review/page.tsx
// My Human Review — opened from the Playroom's Zoomies box. Mirrors
// mobile/app/fun/review.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import HumanReviewSection from '../../../../components/HumanReviewSection';

export default function ReviewPage() {
  return (
    <ToyScreen title="My Human Review">
      {(profile, uid) => <HumanReviewSection savedProfile={profile} userId={uid} />}
    </ToyScreen>
  );
}
