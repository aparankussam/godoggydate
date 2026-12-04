// shared/places.ts
// "Where we go": owners tag the vet, groomer, daycare, trainer or park they
// use, with one tap and no written reviews or star ratings. The server counts
// tags per place in a city and publishes a count only once at least
// PLACE_MIN_OWNERS distinct owners use it, so a count never points at one dog.
// Pure helpers shared by the apps; no imports, so the Cloud Functions copy
// (firebase/functions/src/placeKeys.ts, checked by shared/places.test.ts) can
// be a byte-for-byte mirror.

export type PlaceCategory = 'vet' | 'groomer' | 'daycare' | 'trainer' | 'park' | 'petstore' | 'sitter' | 'other';

export const PLACE_CATEGORIES: Record<PlaceCategory, { label: string; emoji: string; noun: string }> = {
  vet: { label: 'Vet', emoji: '🩺', noun: 'vet' },
  groomer: { label: 'Groomer', emoji: '🛁', noun: 'groomer' },
  daycare: { label: 'Daycare / boarding', emoji: '🏡', noun: 'daycare or boarding place' },
  trainer: { label: 'Trainer', emoji: '🎓', noun: 'trainer' },
  park: { label: 'Favorite park', emoji: '🌳', noun: 'park' },
  petstore: { label: 'Pet store', emoji: '🛍️', noun: 'pet store' },
  sitter: { label: 'Dog sitter', emoji: '🐕', noun: 'dog sitting business' },
  other: { label: 'Other', emoji: '📍', noun: 'dog spot' },
};

export const PLACE_CATEGORY_KEYS = Object.keys(PLACE_CATEGORIES) as PlaceCategory[];

/** A place shows a count only when this many distinct owners use it. */
export const PLACE_MIN_OWNERS = 3;
export const PLACE_NAME_MAX = 60;
/** Tags one owner may keep at a time. */
export const PLACE_MAX_TAGS_PER_OWNER = 20;
/** Neighbors' spots listed before "See all". */
export const PLACE_TOP_NEIGHBORS = 3;
/** Shown where a dog sitter is added: businesses only, so no neighbor gets listed. */
export const SITTER_NAME_HINT = 'Business names only, no private people or home addresses. To swap sitting with neighbors, post in Sitter Swap.';

export function isPlaceCategory(value: unknown): value is PlaceCategory {
  return typeof value === 'string' && value in PLACE_CATEGORIES;
}

function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** One id per city: 'austin-tx'. Doc ids use only [a-z0-9-_], so '__' is a safe separator. */
export function placeCityKey(city: string, state: string): string {
  return `${slug(city)}-${slug(state)}`;
}

/** The same place typed two ways ("Dr. Patel" / "dr patel") gets one id. */
export function placeIdFor(cityKey: string, category: PlaceCategory, name: string): string {
  return `${cityKey}__${category}__${slug(name)}`;
}

export function placeNameSlug(name: string): string {
  return slug(name);
}

/** "12 dogs nearby use Dr. Patel", or null while the count is private. */
export function nearbyLine(ownerCount: number | undefined | null, name: string): string | null {
  return typeof ownerCount === 'number' && ownerCount >= PLACE_MIN_OWNERS
    ? `${ownerCount} dogs nearby use ${name}`
    : null;
}

export const NEW_SPOT_LABEL = 'New spot';

/** A listed place's line: the count from 3 owners, else "New spot" with no count. */
export function spotLine(ownerCount: number | null | undefined, name: string): string {
  return nearbyLine(ownerCount, name) ?? NEW_SPOT_LABEL;
}

/** "3 go here" on one of your spots, or null while the count is private. */
export function goHereLine(ownerCount: number | null | undefined): string | null {
  return typeof ownerCount === 'number' && ownerCount >= PLACE_MIN_OWNERS ? `${ownerCount} go here` : null;
}

export interface SpotRow {
  placeId: string;
  category: PlaceCategory;
  name: string;
  ownerCount?: number | null;
  city?: string;
}

/** Splits spots into the ones you tagged and the rest, each by count then name, for one category or all (null). */
export function groupSpots(rows: SpotRow[], tags: SpotRow[], category: PlaceCategory | null): { yours: SpotRow[]; neighbors: SpotRow[] } {
  const mine = new Set(tags.map((t) => t.placeId));
  const pick = (list: SpotRow[]) => list
    .filter((r) => !category || r.category === category)
    .sort((a, b) => (b.ownerCount ?? 0) - (a.ownerCount ?? 0) || a.name.localeCompare(b.name));
  return { yours: pick(tags), neighbors: pick(rows.filter((r) => !mine.has(r.placeId))) };
}

interface PackDayLike {
  id: string;
  placeName: string;
  status: string;
  startsAtMs: number;
}

export interface PackDayPark<T extends PackDayLike = PackDayLike> {
  slug: string;
  name: string;
  /** Pack Days that already happened here (cancelled ones don't count). */
  held: number;
  upcoming: T[];
}

/** Every Pack Day location is a park page: group events by place, soonest upcoming first. */
export function packDayParks<T extends PackDayLike>(events: T[], nowMs: number): Array<PackDayPark<T>> {
  const parks = new Map<string, PackDayPark<T>>();
  for (const event of events) {
    const key = slug(event.placeName);
    if (!key || event.status === 'cancelled') continue;
    const park = parks.get(key) ?? { slug: key, name: event.placeName.trim(), held: 0, upcoming: [] };
    if (event.startsAtMs > nowMs) park.upcoming.push(event);
    else park.held += 1;
    parks.set(key, park);
  }
  for (const park of parks.values()) park.upcoming.sort((a, b) => a.startsAtMs - b.startsAtMs);
  return [...parks.values()].sort((a, b) => b.held + b.upcoming.length - (a.held + a.upcoming.length));
}

/** Whether two names mean one place: every word of the shorter is in the longer
 *  ("Zilker Park" / "Zilker Metropolitan Park"). One word alone must match exactly. */
export function samePlaceName(a: string, b: string): boolean {
  const [short, long] = [slug(a).split('-'), slug(b).split('-')].sort((x, y) => x.length - y.length);
  if (short.join('-') === long.join('-')) return short[0] !== '';
  return short.length > 1 && short.every((word) => long.includes(word));
}

/** The Pack Days at a park known by `name`, however each host typed it. */
export function packDayParkNamed<T extends PackDayLike>(events: T[], name: string, nowMs: number): PackDayPark<T> | undefined {
  return packDayParks(events.filter((e) => samePlaceName(e.placeName, name)).map((e) => ({ ...e, placeName: name })), nowMs)[0];
}
