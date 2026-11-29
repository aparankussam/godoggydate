// mobile/app/fun/quiz.tsx
// Dog quiz — opened from the Playroom's Zoomies box. Mirrors
// web/app/app/fun/quiz/page.tsx.

import ToyScreen from '../../components/playroom/ToyScreen';
import DogQuizSection from '../../components/DogQuizSection';

export default function QuizScreen() {
  return (
    <ToyScreen title="Dog quiz" current="quiz">
      {(profile) => <DogQuizSection savedProfile={profile} />}
    </ToyScreen>
  );
}
