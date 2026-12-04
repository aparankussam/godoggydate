import { requireOptionalNativeModule } from 'expo';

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

type ApplePlaceSearch = {
  suggest(query: string, near: string): Promise<PlaceSuggestion[]>;
  resolve(token: string): Promise<ResolvedPlace>;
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
