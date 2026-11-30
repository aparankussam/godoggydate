// web/app/app/places/page.tsx
// The old "Where we go" list now lives in the Neighbarkhood's Sniff Spots category.
// Mirrors mobile/app/places/index.tsx.

import { redirect } from 'next/navigation';

export default function PlacesPage() {
  redirect('/app/pack/city/recommend');
}
