// Business names and addresses for Sniff Spots. Apple's license bars storing
// map data, so answers live in this memory only, for a few minutes: never
// AsyncStorage, logs or analytics. Pure, so node can test it.

export interface PlaceDetails { name: string; address: string; lat: number; lng: number }

const KEPT_MS = 10 * 60 * 1000;

interface Deps {
  /** The device's own Place ID lookup; null below iOS 18. */
  lookup: ((placeId: string) => Promise<PlaceDetails | null>) | null;
  /** The server's lookup, for devices without one. */
  fetch: (spotIds: string[]) => Promise<Array<PlaceDetails & { id: string }>>;
  /** Spots one fetch may ask about. */
  batch: number;
  now?: () => number;
}

/** Details by spot id. A spot Apple no longer lists is left out, and so is one
 *  Apple couldn't be asked about; `error` is set for the latter. */
export function makeSpotDetails({ lookup, fetch, batch, now = Date.now }: Deps) {
  const kept = new Map<string, { value: PlaceDetails; untilMs: number }>();
  return async (spots: ReadonlyArray<{ id: string; placeIds: string[] }>): Promise<{ found: Map<string, PlaceDetails>; error?: unknown }> => {
    let error: unknown;
    for (const [id, entry] of kept) if (entry.untilMs <= now()) kept.delete(id);
    const keep = (id: string, value: PlaceDetails) => kept.set(id, { value, untilMs: now() + KEPT_MS });
    const missing = spots.filter((s) => !kept.has(s.id));
    if (lookup) {
      await Promise.all(missing.map(async (spot) => {
        try {
          for (const placeId of spot.placeIds) {
            const found = await lookup(placeId);
            if (found) { keep(spot.id, found); return; }
          }
        } catch (failure) {
          error = failure;
        }
      }));
    } else {
      // A failed batch ends the asking: the next would likely fail too, and each one costs quota.
      for (let i = 0; i < missing.length && !error; i += batch) {
        try {
          const rows = await fetch(missing.slice(i, i + batch).map((s) => s.id));
          rows.forEach(({ id, ...value }) => keep(id, value));
        } catch (failure) {
          error = failure;
        }
      }
    }
    const found = new Map(spots.flatMap((s) => {
      const entry = kept.get(s.id);
      return entry ? [[s.id, entry.value] as const] : [];
    }));
    return { found, error };
  };
}
