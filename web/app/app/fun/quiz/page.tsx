'use client';
// web/app/app/fun/quiz/page.tsx
// Dog quiz — opened from the Playroom's Zoomies box. Mirrors
// mobile/app/fun/quiz.tsx.

import ToyScreen from '../../../../components/playroom/ToyScreen';
import DogQuizSection from '../../../../components/DogQuizSection';

export default function QuizPage() {
  return (
    <ToyScreen title="Dog quiz">
      {(profile) => <DogQuizSection savedProfile={profile} />}
    </ToyScreen>
  );
}
