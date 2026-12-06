// shared/founding.ts
// The founding ladder: one numbered run of Founding Members, #1–150.
//   #1–50    free: the first 50 dogs with a finished profile (onDogProfileFounding)
//   #51–150  $39 once: numbered by the Stripe webhook as each payment lands
// After #150, founding closes for good. Free and paid members get the same
// lifetime entitlement (Pro for life) and the same "⭐ Founding Member #N" badge.
//
// counters/foundingPack is the one source of truth for which step the ladder is
// on. It only ever counts up, so a number is never handed out twice.
//
// No imports on purpose: shared/pro.ts and shared/utils/stripe.ts both import
// this file, and pro.ts already imports stripe.ts, so anything here that
// imported either of them would create a cycle.
//
// The functions package can't import ../../shared, so it keeps a copy in
// firebase/functions/src/founding.ts; shared/serverMirrors.test.ts fails if the
// two drift. Edit this file, then copy from the first `export` line down. The
// payment limit on the Stripe Payment Link (FOUNDING_PAID_SPOTS) is set by hand.

export const FOUNDING_FREE_SPOTS = 50;
export const FOUNDING_PAID_SPOTS = 100;
export const FOUNDING_TOTAL = FOUNDING_FREE_SPOTS + FOUNDING_PAID_SPOTS;

export type FoundingPhase = 'free' | 'paid' | 'closed';

function clampCount(count: number): number {
  return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
}

/** Which step of the ladder a counters/foundingPack count puts us on. */
export function foundingPhase(count: number): FoundingPhase {
  const c = clampCount(count);
  if (c < FOUNDING_FREE_SPOTS) return 'free';
  if (c < FOUNDING_TOTAL) return 'paid';
  return 'closed';
}

/** Spots left in the current phase: free spots while free, paid spots while paid. */
export function foundingSpotsLeft(count: number): number {
  const c = clampCount(count);
  const phase = foundingPhase(c);
  if (phase === 'free') return FOUNDING_FREE_SPOTS - c;
  if (phase === 'paid') return FOUNDING_TOTAL - c;
  return 0;
}

/** Paying members are numbered on the same counter up to here. */
export const EARLY_MEMBER_CAP = 1000;

/** The number a subscriber takes, #151-1000. Not a Founding number: no badge. */
export function nextMemberNumber(count: number): number | null {
  const c = clampCount(count);
  return c >= FOUNDING_TOTAL && c < EARLY_MEMBER_CAP ? c + 1 : null;
}

// What goDoggyDate Pro costs: the early price while the counter is under
// #1000, then the standard one. These are the only numbers to change to
// re-price: shared/pro.ts re-exports them for the Pro screens and the checkout
// route, and the ladder wording below is built from them.
export const PRO_EARLY_MONTHLY_PRICE_CENTS = 499; // $4.99/mo
export const PRO_EARLY_ANNUAL_PRICE_CENTS = 3900; // $39/yr
export const PRO_MONTHLY_PRICE_CENTS = 699; // $6.99/mo
export const PRO_ANNUAL_PRICE_CENTS = 5999; // $59.99/yr

/** Is the early Pro price on? `count` is counters/foundingPack.count. An
 *  unknown count (null) is the standard price: the screens and the checkout
 *  route both call this, so a buyer is never shown less than they are charged. */
export function isEarlyProPrice(count: number | null): boolean {
  return count !== null && count < EARLY_MEMBER_CAP;
}

function proWording(annualCents: number, monthlyCents: number): string {
  const usd = (cents: number) => `$${(cents / 100).toFixed(2).replace('.00', '')}`;
  return `${usd(annualCents)} a year or ${usd(monthlyCents)} a month`;
}

export type OfferId = 'GDD50' | 'GDD100' | 'GDD1000' | 'STANDARD';

export interface LadderStep {
  id: OfferId;
  price: string;
  who: string;
  /** null when unknown (counter unreadable) or uncapped. */
  spotsLeft: number | null;
  open: boolean;
}

/** The whole price ladder for a counter value; null when it can't be read. */
export function priceLadder(count: number | null): LadderStep[] {
  const c = count === null ? null : clampCount(count);
  const step = (id: OfferId, price: string, who: string, from: number, to: number | null): LadderStep => ({
    id,
    price,
    who,
    spotsLeft: c === null || to === null ? null : Math.max(0, to - Math.max(c, from)),
    open: c !== null && c >= from && (to === null || c < to),
  });
  return [
    step('GDD50', 'Free for life', 'First 50 finished profiles', 0, FOUNDING_FREE_SPOTS),
    step('GDD100', '$39 once', 'Next 100 members', FOUNDING_FREE_SPOTS, FOUNDING_TOTAL),
    step('GDD1000', proWording(PRO_EARLY_ANNUAL_PRICE_CENTS, PRO_EARLY_MONTHLY_PRICE_CENTS), 'Members up to #1000', FOUNDING_TOTAL, EARLY_MEMBER_CAP),
    step('STANDARD', proWording(PRO_ANNUAL_PRICE_CENTS, PRO_MONTHLY_PRICE_CENTS), 'After #1000', EARLY_MEMBER_CAP, null),
  ];
}

/** The one Founding badge. A member without a number (bought before the
 *  ladder existed) still gets the badge, just without "#N". */
export function foundingBadgeLabel(foundingNumber?: number | null): string {
  return typeof foundingNumber === 'number'
    ? `⭐ Founding Member #${foundingNumber}`
    : '⭐ Founding Member';
}

// ── Who earns a free number ────────────────────────────────────────────────────
// A number is a scarce public badge, so it goes to a finished profile, not to
// any dogs/{uid} document: the first version numbered whatever was written
// first, and a hollow { name: 'x' } doc took a spot. "Finished" is what the
// apps call a complete profile (isProfileComplete in shared/profile.ts) with
// two differences: the photos must be real (never the '_placeholder_' padding),
// and the location must be on the PUBLIC dog doc. A ZIP lives only in the
// owner's private doc, which a dog-doc trigger can't see, so a ZIP-only profile
// (which other dogs can't discover anyway) waits until it has a city and state,
// a place name or coordinates.

export const FOUNDING_MIN_PHOTOS = 3;
const PLACEHOLDER_PHOTO = '_placeholder_';

/** What the founding check reads from a public dog doc. */
export interface FoundingProfileFields {
  name?: unknown;
  breed?: unknown;
  age?: unknown;
  sex?: unknown;
  size?: unknown;
  energyLevel?: unknown;
  temperament?: unknown;
  playStyles?: unknown;
  photos?: unknown;
  city?: unknown;
  state?: unknown;
  location?: unknown;
  lat?: unknown;
  lng?: unknown;
}

function filled(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function listHasEntries(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

function isZipShaped(value: string): boolean {
  return /^\d{5}(-\d{4})?$/.test(value.trim());
}

function isCoordinate(value: unknown, limit: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

/** A non-empty string that isn't the '_placeholder_' padding token. */
export function isNonPlaceholderPhoto(value: unknown): boolean {
  return filled(value) && (value as string).trim() !== PLACEHOLDER_PHOTO;
}

/**
 * What is still missing for a free Founding number; empty when the profile is
 * finished. `isRealPhoto` decides what counts as a photo: the default only
 * rules out blanks and the placeholder, while the Cloud Function passes a
 * check for this project's own Storage URLs.
 */
export function foundingProfileGaps(
  dog: FoundingProfileFields | null | undefined,
  isRealPhoto: (photo: unknown) => boolean = isNonPlaceholderPhoto,
): string[] {
  if (!dog) return ['profile'];
  const gaps: string[] = [];
  if (!filled(dog.name)) gaps.push('name');
  if (!filled(dog.breed)) gaps.push('breed');
  if (!filled(dog.age)) gaps.push('age');
  if (!filled(dog.sex)) gaps.push('sex');
  if (!filled(dog.size)) gaps.push('size');
  if (typeof dog.energyLevel !== 'number' || !Number.isFinite(dog.energyLevel)) gaps.push('energyLevel');
  if (!listHasEntries(dog.temperament) && !listHasEntries(dog.playStyles)) gaps.push('personality');

  const photos = Array.isArray(dog.photos) ? dog.photos : [];
  if (photos.filter((photo) => isRealPhoto(photo)).length < FOUNDING_MIN_PHOTOS) gaps.push('photos');

  const hasCoords = isCoordinate(dog.lat, 90) && isCoordinate(dog.lng, 180);
  const hasCityState = filled(dog.city) && !isZipShaped(dog.city as string) && filled(dog.state);
  const hasPlace = filled(dog.location) && !isZipShaped(dog.location as string);
  if (!hasCoords && !hasCityState && !hasPlace) gaps.push('location');
  return gaps;
}

export function isFoundingProfileComplete(
  dog: FoundingProfileFields | null | undefined,
  isRealPhoto?: (photo: unknown) => boolean,
): boolean {
  return foundingProfileGaps(dog, isRealPhoto).length === 0;
}

// ── Which Stripe checkouts earn a number ──────────────────────────────────────
// The Payment Link sells one $39 membership. These decide, from the facts on a
// checkout.session.completed event, whether it grants one.

/** Price of one membership, in US cents. */
export const FOUNDING_PRICE_CENTS = 3900;

export type FoundingCheckoutReason =
  | 'ok'
  | 'unpaid'          // not paid (yet): nothing to grant
  | 'zero_amount'     // a 100%-off or free session: nothing was paid, so no number is spent
  | 'below_price'     // cheaper than one membership: a different product
  | 'wrong_currency';

export interface FoundingCheckoutFacts {
  paymentStatus?: string | null;
  /** Before discounts, in cents. A promo code the owner handed out still grants. */
  amountSubtotal?: number | null;
  /** What was actually charged, in cents. */
  amountTotal?: number | null;
  currency?: string | null;
}

export interface FoundingCheckoutVerdict {
  grants: boolean;
  reason: FoundingCheckoutReason;
  /** How many memberships the subtotal pays for (1 unless quantity was raised). */
  quantity: number;
}

export function classifyFoundingCheckout(facts: FoundingCheckoutFacts): FoundingCheckoutVerdict {
  const subtotal = typeof facts.amountSubtotal === 'number' && Number.isFinite(facts.amountSubtotal)
    ? facts.amountSubtotal
    : 0;
  // null when Stripe didn't say: then only the payment status can speak.
  const total = typeof facts.amountTotal === 'number' && Number.isFinite(facts.amountTotal)
    ? facts.amountTotal
    : null;
  const quantity = Math.max(1, Math.floor(subtotal / FOUNDING_PRICE_CENTS));
  const verdict = (reason: FoundingCheckoutReason): FoundingCheckoutVerdict => ({
    grants: reason === 'ok',
    reason,
    quantity,
  });

  // A 100%-off session ends as 'no_payment_required', but check the amount
  // too: a number is only ever spent on money actually taken.
  if (subtotal >= FOUNDING_PRICE_CENTS && total !== null && total <= 0) return verdict('zero_amount');
  if (facts.paymentStatus !== 'paid') return verdict('unpaid');
  if (subtotal < FOUNDING_PRICE_CENTS) return verdict('below_price');
  if (facts.currency !== 'usd') return verdict('wrong_currency');
  return verdict('ok');
}

/** Dollars-and-cents text for an alert, e.g. 7800 -> "$78.00". */
export function formatUsdCents(cents: number | null | undefined): string {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return 'an unknown amount';
  return `$${(cents / 100).toFixed(2)}`;
}
