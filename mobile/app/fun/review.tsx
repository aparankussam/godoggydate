// mobile/app/fun/review.tsx
// My Human Review — opened from the Playroom's Zoomies box. Mirrors
// web/app/app/fun/review/page.tsx.

import ToyScreen from '../../components/playroom/ToyScreen';
import HumanReviewSection from '../../components/HumanReviewSection';

export default function ReviewScreen() {
  return (
    <ToyScreen title="My Human Review" current="review">
      {(profile, uid) => <HumanReviewSection savedProfile={profile} userId={uid} />}
    </ToyScreen>
  );
}
