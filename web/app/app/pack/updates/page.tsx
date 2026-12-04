// web/app/app/pack/updates/page.tsx
// Updates became My Barks; old links land there.

import { redirect } from 'next/navigation';

export default function UpdatesPage() {
  redirect('/app/pack?view=feed&filter=mine');
}
