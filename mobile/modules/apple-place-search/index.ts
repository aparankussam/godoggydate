import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export type PlaceSuggestion = { title: string; subtitle: string; token: string };

export type ResolvedPlace = {
  /** iOS 18 and later only. */
  placeId?: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  isBusiness: boolean;
};

export type PlaceDetails = { name: string; address: string; lat: number; lng: number };

type ApplePlaceSearch = {
  suggest(query: string, near: string): Promise<PlaceSuggestion[]>;
  resolve(token: string): Promise<ResolvedPlace>;
  lookup?(placeId: string): Promise<PlaceDetails | null>;
};

// Null on Android and in builds made before this module was added.
const native = requireOptionalNativeModule<ApplePlaceSearch>('ApplePlaceSearch');

function load(): ApplePlaceSearch {
  if (!native) throw new Error('Place search needs the latest iPhone app.');
  return native;
}

/** Business listings matching `query`, favoring the area named by `near` ("Austin, TX"). A newer call empties an older one still waiting. */
export async function suggest(query: string, near: string): Promise<PlaceSuggestion[]> {
  return load().suggest(query, near);
}

export async function resolve(token: string): Promise<ResolvedPlace> {
  return load().resolve(token);
}

/** Whether this device can look a Place ID up itself (iOS 18 and later). */
export const canLookUp = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 18 && !!native?.lookup;

/** The listing behind a Place ID, or null when Apple has none. Only where canLookUp. Never store the answer. */
export async function lookup(placeId: string): Promise<PlaceDetails | null> {
  const found = await load().lookup!(placeId);
  return found ?? null;
}
