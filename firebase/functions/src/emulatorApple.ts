// A stand-in for Apple Maps so Sniff Spots can be tried on the local emulators
// without an Apple key. Every business here is made up and says so. It answers
// only inside the Functions emulator AND when no Apple credential is set at all;
// anywhere else the real Apple Maps client answers.

import type { AppleCredentials, AppleMaps, VerifiedPlace } from './appleMaps';
import type { PlaceCategory } from './placeKeys';

const fake = (id: string, name: string, n: number): VerifiedPlace => ({
  ids: [id], name, address: `${n} Not A Real Street, Faketown (emulator test data)`, lat: 30.26 + n / 1000, lng: -97.74 - n / 1000,
});

export const FAKE_BUSINESSES: Array<VerifiedPlace & { category: PlaceCategory }> = ([
  ['vet', 'FAKE Test Vet One'], ['vet', 'FAKE Test Vet Two'], ['vet', 'FAKE Test Vet Three'], ['vet', 'FAKE Test Vet Four'],
  ['vet', 'FAKE Test Vet Five'], ['vet', 'FAKE Test Vet Six'], ['vet', 'FAKE Test Vet Unsuggested'],
  ['groomer', 'FAKE Test Groomer'], ['groomer', 'FAKE Test Groomer Unsuggested'], ['daycare', 'FAKE Test Daycare'],
  ['trainer', 'FAKE Test Trainer'], ['park', 'FAKE Test Park'], ['petstore', 'FAKE Test Pet Store'],
  ['sitter', 'FAKE Test Sitting Company'], ['other', 'FAKE Test Dog Cafe'],
] as Array<[PlaceCategory, string]>).map(([category, name], i) => ({ ...fake(name.toLowerCase().replace(/ /g, '-'), name, i + 1), category }));

/** A Place ID the list doesn't hold is a real one from a simulator's own MapKit: accept it, under a fake name. */
function byId(placeId: string): VerifiedPlace {
  return FAKE_BUSINESSES.find((b) => b.ids.includes(placeId)) ?? fake(placeId, `FAKE listing ${placeId.slice(-6)}`, 99);
}

const fakeApple: AppleMaps = {
  async lookupBusiness({ placeId, query }) {
    // A name that isn't on the list is refused, as a bare address would be.
    const found = placeId ? byId(placeId) : FAKE_BUSINESSES.find((b) => b.name.toLowerCase() === query?.name.trim().toLowerCase());
    return found ? { ids: found.ids, name: found.name, address: found.address, lat: found.lat, lng: found.lng } : null;
  },
  async placeDetails(placeId) {
    const { name, address, lat, lng } = byId(placeId);
    return { name, address, lat, lng };
  },
};

export function withEmulatorFake(
  real: AppleMaps, credentials: () => AppleCredentials, env: Record<string, string | undefined> = process.env,
): AppleMaps {
  // Checked per call: secret values can only be read inside a running function.
  const pick = () => (env.FUNCTIONS_EMULATOR === 'true' && !Object.values(credentials()).some(Boolean) ? fakeApple : real);
  return {
    lookupBusiness: (request, beforeCall) => pick().lookupBusiness(request, beforeCall),
    placeDetails: (placeId, beforeCall) => pick().placeDetails(placeId, beforeCall),
  };
}
