// shared/placeIcons.ts
// One icon per Sniff Spots category, by MaterialCommunityIcons name.

import type { PlaceCategory } from './places';

export const PLACE_ICONS = {
  vet: 'medical-bag',
  groomer: 'content-cut',
  daycare: 'bed',
  trainer: 'whistle',
  park: 'tree',
  petstore: 'store',
  sitter: 'account-heart',
  other: 'map-marker',
} as const satisfies Record<PlaceCategory, string>;
