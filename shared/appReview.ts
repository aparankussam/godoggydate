// shared/appReview.ts
// The App Review demo world. Its accounts have uids that start with
// APP_REVIEW_PREFIX. Only the server mints them, through a Firebase custom
// token (web/app/api/auth/app-review), so a Google or Apple account can never
// get one. They live in a made-up town and never meet real members: Discover
// keeps the two worlds apart, and firestore.rules refuses swipes across them.
// firebase/functions/src/appReview.ts is a byte-identical copy (serverMirrors.test.ts).

export const APP_REVIEW_PREFIX = 'appreview_';
export const APP_REVIEWER_UID = 'appreview_reviewer';
export const APP_REVIEW_TOWN = { city: 'Barkhaven', state: 'NV', lat: 39.55, lng: -116.75 } as const;
const MIN_CODE_LENGTH = 16;

export function isAppReviewId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(APP_REVIEW_PREFIX);
}

/** Both demo accounts or both real ones. */
export function sameReviewWorld(a: string, b: string): boolean {
  return isAppReviewId(a) === isAppReviewId(b);
}

/**
 * The reviewer's code against the configured one, ignoring case, spaces and
 * dashes (iOS may capitalise the first letter of a typed code). A configured
 * code under 16 characters, or none, turns sign-in off.
 */
export function reviewCodeMatches(givenRaw: unknown, expectedRaw: string | undefined): boolean {
  const plain = (value: string) => value.toLowerCase().replace(/[\s-]+/g, '');
  if (typeof expectedRaw !== 'string' || typeof givenRaw !== 'string') return false;
  const expected = plain(expectedRaw);
  const given = plain(givenRaw);
  if (expected.length < MIN_CODE_LENGTH) return false;
  // Constant time over the expected code, so timing can't reveal how much of a guess was right.
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i % Math.max(given.length, 1));
  return diff === 0;
}
