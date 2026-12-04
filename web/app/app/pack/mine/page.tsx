// web/app/app/pack/mine/page.tsx
// My Barks became a filter of the Neighbarkhood feed; old links land there.
// Mirrors mobile/app/pack/mine.tsx.

import { redirect } from 'next/navigation';

export default function MinePage() {
  redirect('/app/pack?view=feed&filter=mine');
}
