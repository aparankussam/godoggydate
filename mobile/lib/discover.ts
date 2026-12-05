import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { isProfileComplete, toFullProfile, type SavedDogProfile } from '../../shared/profile';
import { calculateCompatibility, cautionCountOf } from '../../shared/utils/matchingEngine';
import { compareRanked, unmeasuredLocality, viewerPlace, type Locality } from './discoverRank';
import type { CompatibilityResult, DogProfile } from '../../shared/types';
import { getFirebase } from './firebase';
import { getBlockedUserIds } from './blocks';
import { getRenderablePhotos } from './photos';
import { isExpiredSkip } from '../../shared/skips';
import { validRadius } from '../../shared/discoverLanding';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface DiscoverDog {
  id: string;
  ownerId: string;
  createdAt?: number;
  /** The stored creation date; `createdAt` defaults to now when a profile has none. */
  joinedAt?: number;
  name: string;
  breed: string;
  age: 'puppy' | 'adult' | 'senior';
  sex: 'M' | 'F';
  size: 'S' | 'M' | 'L' | 'XL';
  energyLevel: number;
  photos: string[];
  playStyles: string[];
  temperament: string[];
  /** Owner-written prompt answers; unanswered prompts are already dropped. */
  prompts: { prompt: string; answer: string }[];
  /** The owner's About text. */
  bio?: string;
  /** What the card shows under the name: the neighbourhood, or 'Local match'. */
  location: string;
  /** The public city/state (or location text) when the owner gave one. Unset
   *  when there's nothing real to show, so a "Neighbourhood" row never reads
   *  'Local match'. */
  neighbourhood?: string;
  /** Unset when either dog has no coordinates. 0 is a real distance (both dogs
   *  in the same rounded ~1 km cell), not "unknown". */
  distanceMiles?: number;
  /** Owner's answer, attributed as such. null/undefined both mean not stated;
   *  false is an explicit no, which the engine turns into a 'blocked' tier. */
  vaccinated?: boolean | null;
  /** Owner-typed rabies certificate expiry, 'YYYY-MM-DD'. Read it through
   *  getVaccinationStatus, never with a raw Date comparison. */
  rabiesExpiry?: string | null;
  tagline: string;
  /** Vibe Check output for THIS dog (archetype, breed read).
   *  Optional: dogs created before Vibe Check shipped, or whose generation
   *  failed, have none — consumers render nothing rather than a placeholder. */
  ai?: DogProfile['ai'];
  /** Owner's cover-photo pick, so the swipe card opens on the chosen hero. */
  coverPhotoIndex?: number | null;
  /** Owner-set focal point for that cover (0–100), so the crop keeps the subject. */
  coverFocusX?: number | null;
  coverFocusY?: number | null;
  compat: CompatibilityResult;
  /** How the deck knows this dog is close; set on deck dogs only. */
  locality?: Locality;
}

export const DEFAULT_DISCOVER_RADIUS_MILES = 50;
/** The same choices as the website's Discover (web/lib/discover.ts). */
export const DISCOVER_RADIUS_OPTIONS = [10, 25, 50, 100] as const;
const RADIUS_KEY = 'gdd.discover.radius';

/** The radius this person last picked on this phone, or the default. */
export async function loadDiscoverRadius(): Promise<number> {
  try {
    return validRadius(Number(await AsyncStorage.getItem(RADIUS_KEY)), DISCOVER_RADIUS_OPTIONS) ?? DEFAULT_DISCOVER_RADIUS_MILES;
  } catch {
    return DEFAULT_DISCOVER_RADIUS_MILES; // storage unavailable: the default stays
  }
}

// One radius per account, kept in the owner's private docs so web and iPhone
// agree. The copy on this phone covers a failed read. Mirrors web/lib/discover.ts.
const radiusDoc = (uid: string) => doc(getFirebase().db, 'users', uid, 'private', 'discover');
const saveLocalRadius = (miles: number) => {
  AsyncStorage.setItem(RADIUS_KEY, String(miles)).catch(() => { /* storage unavailable */ });
};

/** The account's radius, or null when none is saved or it can't be read. */
export async function loadAccountRadius(uid: string): Promise<number | null> {
  try {
    const miles = validRadius((await getDoc(radiusDoc(uid))).data()?.radiusMiles, DISCOVER_RADIUS_OPTIONS);
    if (miles) saveLocalRadius(miles);
    return miles;
  } catch {
    return null;
  }
}

export function saveDiscoverRadius(uid: string | undefined, miles: number): void {
  saveLocalRadius(miles);
  if (uid) setDoc(radiusDoc(uid), { radiusMiles: miles }, { merge: true }).catch(() => { /* this phone still remembers */ });
}

export interface FetchDiscoverFeedOptions {
  radiusMiles?: number;
}

export interface DiscoverFeedResult {
  dogs: DiscoverDog[];
  radiusApplied: boolean;
  /** Dogs left out only because they are farther than the radius (for "try a wider radius"). */
  beyondRadiusCount: number;
  /** Their distances: what "Start sniffing" would widen to. */
  beyondRadiusMiles: number[];
  /** Up to 5 of those, nearest first: Today's drop when nobody is in range. */
  fartherDogs: DiscoverDog[];
  /** Dogs in range already swiped (with a radius, only measured ones). */
  seenCount: number;
  /** Dogs in range that a skip is hiding ("Sniff again"). */
  skippedIds: string[];
  /** Of `dogs`, the ones whose skip expired (they are at the end). */
  returningCount: number;
}

function isSeedUserId(id: string): boolean {
  return id.startsWith('user_seed_');
}

export function milesBetween(a: Pick<DogProfile, 'lat' | 'lng'>, b: Pick<DogProfile, 'lat' | 'lng'>): number {
  if (typeof a.lat !== 'number' || typeof a.lng !== 'number') return -1;
  if (typeof b.lat !== 'number' || typeof b.lng !== 'number') return -1;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusMiles = 3958.8;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const haversine =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

  return +(
    2 * earthRadiusMiles * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
  ).toFixed(1);
}

type Swipe = { action: unknown; at: number | null };

async function getSwipes(uid: string): Promise<Map<string, Swipe>> {
  try {
    const { db } = getFirebase();
    const swipeSnap = await getDocs(collection(db, 'swipes', uid, 'decisions'));
    return new Map(
      swipeSnap.docs.map((docSnap) => {
        const data = docSnap.data();
        return [docSnap.id, { action: data.action, at: data.timestamp?.toMillis?.() ?? null }];
      }),
    );
  } catch {
    return new Map();
  }
}

function publicNeighbourhood(saved: SavedDogProfile): string | undefined {
  const location = saved.location?.trim();
  // A ZIP-shaped location is a legacy value that toPublicSavedDogProfile would
  // strip today; treat it as absent rather than display it.
  if (location && !/^\d{5}(-\d{4})?$/.test(location)) return location;
  const city = saved.city?.trim();
  const state = saved.state?.trim();
  if (city && state) return `${city}, ${state.toUpperCase()}`;
  return undefined;
}

function toDiscoverDog(baseDog: DogProfile, id: string, saved: SavedDogProfile): DiscoverDog {
  const dog = toFullProfile(saved, id);
  // milesBetween() returns -1 when either side has no coordinates. That -1 goes
  // to the engine as-is (it scores an unknown distance as 0 proximity), the
  // same as web/lib/discover.ts. It used to be swapped for 1 mile here, which
  // handed every unlocated dog a proximity bonus it never earned.
  const distanceMiles = milesBetween(baseDog, dog);
  const distanceKnown = distanceMiles >= 0;
  const compat = calculateCompatibility(baseDog, dog, distanceMiles);
  // ZIP is stripped from the public dog doc (toPublicSavedDogProfile), so a
  // ZIP here would only ever come from a legacy doc. Never show it.
  const neighbourhood = publicNeighbourhood(saved);

  return {
    id: dog.id,
    ownerId: dog.ownerId,
    createdAt: dog.createdAt,
    joinedAt: saved.createdAt,
    name: dog.name,
    breed: dog.breed,
    age: dog.age,
    sex: dog.sex,
    size: dog.size,
    energyLevel: dog.energyLevel,
    // Strip the '_placeholder_' padding token here — this is the boundary
    // where photos reach an <Image source={{uri}}>. Placeholders are only
    // ever appended AFTER the real photos, so a real photo's index (and
    // coverPhotoIndex, which points into it) never shifts.
    photos: getRenderablePhotos(dog.photos),
    playStyles: dog.playStyles,
    temperament: dog.temperament ?? [],
    prompts: (dog.prompts ?? []).filter(
      (prompt) => typeof prompt?.prompt === 'string' && typeof prompt?.answer === 'string' && prompt.answer.trim(),
    ),
    bio: dog.bio,
    location: neighbourhood ?? 'Local match',
    neighbourhood,
    distanceMiles: distanceKnown ? distanceMiles : undefined,
    vaccinated: dog.vaccinated ?? null,
    rabiesExpiry: saved.rabiesExpiry ?? null,
    // The owner's own words first.
    tagline:
      dog.bio?.trim() ||
      dog.prompts?.find((prompt) => prompt.answer?.trim())?.answer?.trim() ||
      compat.microcopy,
    ai: dog.ai,
    coverPhotoIndex: dog.coverPhotoIndex,
    coverFocusX: dog.coverFocusX,
    coverFocusY: dog.coverFocusY,
    compat,
  };
}

function normalizeSavedProfile(value: SavedDogProfile): SavedDogProfile {
  return {
    ...value,
    playStyles: Array.isArray(value.playStyles) ? value.playStyles : [],
    // Deliberately the RAW stored array. isProfileComplete() only counts
    // photos.length (shared/profile.ts) and both save paths PAD with the
    // '_placeholder_' token precisely to reach that minimum — so stripping
    // placeholders HERE would fail the completeness gate below and empty the
    // whole feed. Placeholders are stripped at the DiscoverDog boundary
    // instead, which is what actually reaches an <Image>.
    photos: Array.isArray(value.photos) ? value.photos.filter(Boolean) : [],
    temperament: Array.isArray(value.temperament) ? value.temperament : [],
    prompts: Array.isArray(value.prompts) ? value.prompts : [],
  };
}

/** One dog by id, scored against the viewer's; null when there is no profile. */
export async function loadDiscoverDog(
  viewerId: string,
  viewer: SavedDogProfile,
  dogId: string,
): Promise<{ dog: DiscoverDog; complete: boolean; memorial: boolean } | null> {
  const snap = await getDoc(doc(getFirebase().db, 'dogs', dogId));
  if (!snap.exists()) return null;
  const saved = normalizeSavedProfile(snap.data() as SavedDogProfile);
  const baseDog = toFullProfile(normalizeSavedProfile(viewer), viewerId);
  return { dog: toDiscoverDog(baseDog, dogId, saved), complete: isProfileComplete(saved), memorial: !!saved.memorialSince };
}

export async function fetchDiscoverFeed(
  userId: string,
  options: FetchDiscoverFeedOptions = {},
): Promise<DiscoverFeedResult> {
  const nothing = { dogs: [], radiusApplied: false, beyondRadiusCount: 0, beyondRadiusMiles: [], fartherDogs: [], seenCount: 0, skippedIds: [], returningCount: 0 };
  if (!userId) return nothing;

  const { db } = getFirebase();
  const currentSnap = await getDocs(collection(db, 'dogs'));
  const currentDoc = currentSnap.docs.find((docSnap) => docSnap.id === userId);
  if (!currentDoc) return nothing;

  const currentSaved = normalizeSavedProfile(currentDoc.data() as SavedDogProfile);
  if (!isProfileComplete(currentSaved)) return nothing;

  const baseDog = toFullProfile(currentSaved, userId);
  const [swipes, blockedIds] = await Promise.all([
    getSwipes(userId),
    getBlockedUserIds(userId),
  ]);

  const baseHasCoords = typeof baseDog.lat === 'number' && typeof baseDog.lng === 'number';
  const radiusMiles = options.radiusMiles ?? DEFAULT_DISCOVER_RADIUS_MILES;
  const applyRadius = baseHasCoords && radiusMiles > 0;

  const viewer = viewerPlace(currentSaved);
  const beyondRadiusMiles: number[] = [];
  const farther: DiscoverDog[] = [];
  const skippedIds: string[] = [];
  let seenCount = 0;
  const ranked: { dog: DiscoverDog; locality: Locality; returning: boolean }[] = [];

  for (const docSnap of currentSnap.docs) {
    const id = docSnap.id;
    const saved = normalizeSavedProfile(docSnap.data() as SavedDogProfile);
    if (id === userId) continue;
    if (isSeedUserId(id)) continue;
    if (saved.memorialSince) continue; // a dog that has passed away is never offered as a match
    const swipe = swipes.get(id);
    const returning = !!swipe && isExpiredSkip(swipe.action, swipe.at);
    if (swipe?.action === 'block') continue;
    if (blockedIds.has(id)) continue;
    if (!isProfileComplete(saved)) continue;

    const dog = toDiscoverDog(baseDog, id, saved);
    // A measured distance decides on its own. Without one (no coordinates on
    // either side) only a dog from the same state is local enough to show.
    let locality: Locality | null = 'near';
    if (typeof dog.distanceMiles !== 'number') {
      locality = unmeasuredLocality(viewer, saved);
    } else if (applyRadius && dog.distanceMiles > radiusMiles) {
      if (!swipe || returning) {
        beyondRadiusMiles.push(dog.distanceMiles);
        farther.push({ ...dog, locality: 'near' });
      }
      locality = null;
    }
    if (!locality) continue;
    if (swipe && !returning) {
      if (!applyRadius || typeof dog.distanceMiles === 'number') seenCount += 1;
      if (swipe.action === 'pass') skippedIds.push(id);
    } else ranked.push({ dog: { ...dog, locality }, locality, returning });
  }

  // The same order as web/lib/discover.ts, so a person sees the same deck on
  // either surface.
  const rankOf = ({ dog, locality, returning }: (typeof ranked)[number]) => ({
    returning,
    cautions: cautionCountOf(dog.compat),
    locality,
    distanceMiles: dog.distanceMiles,
    score: dog.compat.score,
  });
  const dogs = ranked.sort((a, b) => compareRanked(rankOf(a), rankOf(b))).map((r) => r.dog);

  const returningCount = ranked.filter((r) => r.returning).length;
  const fartherDogs = farther.sort((a, b) => (a.distanceMiles ?? 0) - (b.distanceMiles ?? 0)).slice(0, 5);
  return { dogs, radiusApplied: applyRadius, beyondRadiusCount: beyondRadiusMiles.length, beyondRadiusMiles, fartherDogs, seenCount, skippedIds, returningCount };
}

/**
 * Re-read one dog's doc and recompute the pairing just before the match
 * pop-up shows it. Mirrors refreshCompat in web/app/app/page.tsx: the deck's
 * compat was computed when the feed loaded, and if the other owner changed
 * their vaccination answer, energy or size since, the pop-up would present
 * stale values as current — including the quality tier, which an explicit
 * "not vaccinated" flips to 'blocked' on its own. The distance isn't
 * recomputed; it rides along from feed time. Falls back to the cached dog on
 * any failure.
 */
export async function refreshDiscoverDog(
  viewerId: string,
  viewer: SavedDogProfile | null,
  dog: DiscoverDog,
): Promise<DiscoverDog> {
  if (!viewerId || !viewer) return dog;
  try {
    const { db } = getFirebase();
    const snap = await getDoc(doc(db, 'dogs', dog.id));
    if (!snap.exists()) return dog;
    const fresh = toFullProfile(normalizeSavedProfile(snap.data() as SavedDogProfile), dog.id);
    const baseDog = toFullProfile(normalizeSavedProfile(viewer), viewerId);
    return {
      ...dog,
      vaccinated: fresh.vaccinated ?? null,
      rabiesExpiry: fresh.rabiesExpiry ?? null,
      compat: calculateCompatibility(baseDog, fresh, dog.distanceMiles ?? -1),
    };
  } catch {
    return dog;
  }
}
