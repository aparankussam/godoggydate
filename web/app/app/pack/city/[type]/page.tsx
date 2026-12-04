// web/app/app/pack/city/[type]/page.tsx
// Categories became filters of the Neighbarkhood feed, and Sniff Spots a view of
// the Pack tab; old links land there. Mirrors mobile/app/pack/city/[type].tsx.

import { redirect } from 'next/navigation';
import { GRID_ORDER } from '../../../../../../shared/cityFeed';

export default function CityCategoryPage({ params }: { params: { type: string } }) {
  if (params.type === 'recommend') redirect('/app/pack?view=spots');
  // The type arrives from links, so anything unknown shows All.
  const filter = GRID_ORDER.find((f) => f === params.type) ?? 'all';
  redirect(`/app/pack?view=feed&filter=${filter}`);
}
