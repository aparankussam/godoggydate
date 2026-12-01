// shared/skips.ts
// Skipped dogs on Discover (a swipe stored as 'pass'), the same on web and iPhone.

/** How long a skip keeps its dog out of the deck. Short while there are few
 *  users: raise it as the area fills up. */
export const SKIP_EXPIRY_MS = 2 * 24 * 60 * 60 * 1000;

/** True when a stored swipe is a skip old enough for the dog to come back. A
 *  skip with no time yet (the write is still pending) is not expired. Likes
 *  never expire. */
export function isExpiredSkip(action: unknown, atMs: number | null | undefined, nowMs: number = Date.now()): boolean {
  return action === 'pass' && typeof atMs === 'number' && nowMs - atMs >= SKIP_EXPIRY_MS;
}

export const NO_SKIPPED_DOGS = 'No skipped dogs';
export const SNIFF_AGAIN_HELPER = 'Dogs change. A pup you skipped might be worth another sniff.';

export function sniffAgainLabel(count: number): string {
  return `Sniff again (${count})`;
}

/** What to say after "Sniff again" brought `count` dogs back. */
export function skippedBackMessage(count: number): string {
  if (count === 0) return 'No skipped dogs to bring back.';
  return count === 1 ? '1 skipped dog is back.' : `${count} skipped dogs are back.`;
}
