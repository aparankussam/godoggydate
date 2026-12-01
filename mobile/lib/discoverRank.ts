// Who is "near" and in what order the deck shows them. Pure, so it can be tested.
// Mirrors loadDiscoverDeck in web/lib/discover.ts; keep the two in step.

export type Locality = 'near' | 'city' | 'state';

interface Place {
  city?: string;
  state?: string;
  location?: string;
}

function normPlace(value: string | undefined | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** The viewer's city/state, falling back to a "City, ST" display location. */
export function viewerPlace(viewer: Place): { city: string; state: string } {
  const text = (viewer.location ?? '').trim();
  const comma = text.lastIndexOf(',');
  const tail = text.slice(comma + 1).trim();
  const parsed = comma >= 1 && /^[a-z]{2}$/i.test(tail) ? { city: text.slice(0, comma), state: tail } : undefined;
  return { city: normPlace(viewer.city ?? parsed?.city), state: normPlace(viewer.state ?? parsed?.state) };
}

/** For a dog with no measured distance: same city, same state, or null (not shown). */
export function unmeasuredLocality(viewer: { city: string; state: string }, dog: Place): Locality | null {
  if (!viewer.state || normPlace(dog.state) !== viewer.state) return null;
  return viewer.city && normPlace(dog.city) === viewer.city ? 'city' : 'state';
}

export interface Ranked {
  /** Declared limits this pairing trips: warned and ranked last, never hidden. */
  cautions: number;
  locality: Locality;
  distanceMiles?: number;
  score: number;
  /** A skip that expired: dealt again, behind dogs not seen yet. */
  returning?: boolean;
}

const LOCALITY_ORDER: Record<Locality, number> = { near: 0, city: 1, state: 2 };

export function compareRanked(a: Ranked, b: Ranked): number {
  return (
    Number(!!a.returning) - Number(!!b.returning) ||
    Number(a.cautions > 0) - Number(b.cautions > 0) ||
    LOCALITY_ORDER[a.locality] - LOCALITY_ORDER[b.locality] ||
    (a.distanceMiles ?? Number.MAX_SAFE_INTEGER) - (b.distanceMiles ?? Number.MAX_SAFE_INTEGER) ||
    b.score - a.score
  );
}

/** Puts `dog` back as the next card: `index` is the current top of `deck`. */
export function restoreToTop<T extends { id: string }>(deck: T[], index: number, dog: T): { deck: T[]; index: number } {
  const others = (list: T[]) => list.filter((d) => d.id !== dog.id);
  const seen = others(deck.slice(0, index));
  return { deck: [...seen, dog, ...others(deck.slice(index))], index: seen.length };
}
