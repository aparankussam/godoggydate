// mobile/app/places/index.tsx
// The old "Where we go" list now lives in the Neighbarkhood's Sniff Spots category.

import { Redirect } from 'expo-router';

export default function PlacesRedirect() {
  return <Redirect href="/(tabs)/pack?view=spots" />;
}
