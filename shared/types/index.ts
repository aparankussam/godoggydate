// shared/types/index.ts

import type { ReminderRepeat } from '../reminderSchedule';

export type DogSize = 'S' | 'M' | 'L' | 'XL';
export type DogAge  = 'puppy' | 'adult' | 'senior';
export type DogSex  = 'M' | 'F';

export type PlayStyle =
  | 'loves fetch 🎾'
  | 'wrestling 🤼'
  | 'gentle play 🐾'
  | 'high-energy runner ⚡'
  | 'calm 🧘'
  | 'explorer 👃';

export type GoodWith =
  | 'small dogs' | 'large dogs' | 'puppies'
  | 'calm dogs' | 'high-energy dogs' | 'all dogs'
  | 'medium dogs' | 'seniors' | 'adults';

export type NotGoodWith =
  | 'small dogs' | 'large dogs' | 'puppies'
  | 'high-energy dogs' | 'rough play' | 'overstimulated'
  | 'resource guarding dogs' | 'off-leash dogs';

export type SpecialNeed =
  | 'blind' | 'deaf' | 'mobility limited'
  | 'anxiety' | 'medical notes';

export type BehaviorFlag =
  | 'anxious with dogs'
  | 'not comfortable with kids'
  | 'not comfortable with strangers'
  | 'prefers calm dogs'
  | 'needs slow introduction'
  | 'easily overstimulated'
  | 'resource guarding'
  | 'reactive on leash only';

export type RatingTag =
  | 'Friendly 😊' | 'Great match ✨' | 'Calm 🧘'
  | 'High energy ⚡' | 'Too rough ⚠️'
  | 'Slow intro needed 🔄' | 'Would go again! 🔁';

// ─── CORE ENTITIES ─────────────────────────────────────────────────────────────

export interface DogProfile {
  id: string;
  ownerId: string;
  name: string;
  breed: string;
  purebred: boolean;
  size: DogSize;
  age: DogAge;
  sex: DogSex;
  fixed: boolean;
  energyLevel: number; // 0–100
  birthYear?: number;

  // Media
  photos: string[];     // Firebase Storage URLs
  videoUrl?: string;

  // Compatibility
  goodWith: GoodWith[];
  notGoodWith: NotGoodWith[];
  playStyles: PlayStyle[];
  boundaries: string[];
  allergies: string[];

  // Health (self-reported)
  // null = the owner never answered. Distinct from false, which is an explicit
  // "no" and is the ONLY value that flips a pairing to 'blocked' in
  // calculateCompatibility — null must never be coerced to false on its way here.
  vaccinated: boolean | null;
  // Owner-typed rabies certificate expiry, 'YYYY-MM-DD'. Optional and usually
  // absent, which is the point: unlike `vaccinated` (a boolean that used to be
  // initialised to true by the form, so it said nothing about any real dog), a
  // date here was read off an actual certificate. Compare it only through
  // getVaccinationStatus/parseLocalIsoDate in shared/profile.ts — never
  // new Date(iso), which parses 'YYYY-MM-DD' as UTC midnight and therefore
  // reads as expired a day early everywhere west of Greenwich.
  rabiesExpiry?: string;
  vetChecked: boolean;
  lastVetVisit?: string; // ISO date string
  healthNotes?: string;

  // Special needs & behavior
  specialNeeds: SpecialNeed[];
  behaviorFlags: BehaviorFlag[];
  bio?: string;
  /** Memorial mode (see shared/profile.ts SavedDogProfile.memorialSince). */
  memorialSince?: string;

  // Mode (strictly separate)
  mode: 'playdate' | 'breeding';

  // Computed/cached — trustScore/ratingCount/meetAgainRate are written
  // server-side by onRatingCreated (firebase/functions/src/index.ts) and are
  // ABSENT (not defaulted to any baseline) until a dog's first rating comes
  // in — the function only fires on rating creation. Both trustScore and
  // meetAgainRate are 0-1 fractions, NOT 0-100 — a since-removed dead
  // function elsewhere in this codebase used a 0-100/baseline-70 convention
  // that never matched what's actually written to Firestore.
  trustScore?: number; // 0–1, absent until rated at least once
  ratingCount?: number;
  meetAgainRate?: number; // 0–1
  totalMeetups: number;

  // Timestamps
  createdAt: number; // unix ms
  updatedAt: number;

  // Enhanced profile fields (optional, backward-compatible)
  temperament?: string[];
  location?: string;
  lat?: number;
  lng?: number;
  prompts?: { prompt: string; answer: string }[];

  // Owner-chosen cover photo + crop focal point (see SavedDogProfile). Carried
  // through so the discover/swipe card honors the owner's hero pick instead of
  // always starting at photos[0] with a center crop.
  coverPhotoIndex?: number | null;
  coverFocusX?: number | null;
  coverFocusY?: number | null;

  // Server-assigned by the onDogProfileCreated Cloud Function trigger.
  foundingPackNumber?: number;

  // AI-generated content (Vibe Check onboarding). See DogAIProfile.
  ai?: DogAIProfile;

  // Household — uids granted access to this dog's private data (Cadence
  // reminders today). Written ONLY by the acceptHouseholdInvite /
  // removeHouseholdMember Cloud Functions (Admin SDK) — never directly by
  // the client, even the owner; see firestore.rules' preservesServerOnlyDogFields.
  householdMemberIds?: string[];
  // Display labels captured once at invite-accept time (users/{uid} is
  // owner-read-only, so there's no other way to show a member's name).
  householdMemberNames?: Record<string, string>;
  // The dog's designated Best Friend — a matchId, owner's own preference,
  // freely client-writable (not server-computed, so no guard needed).
  bestFriendMatchId?: string;
}

// ─── AI-GENERATED PROFILE CONTENT ("Vibe Check") ───────────────────────────
// Generated once from 2-3 uploaded photos + a few taps, persisted to
// dogs/{uid}.ai by the server (web/app/api/ai/vibe-check/route.ts), and
// never written by the client directly — see the "ai" field guard in
// firestore.rules. Stable once generated (a personality that changes on
// reload is worse than no personality) — regenerated only on an explicit
// user-initiated "redo" action, which bumps promptVersion.

export interface DogArchetype {
  name: string; // e.g. "Chaos Gremlin" — never a rarity/percentage claim, see getFoundingPackPitch
  code: string; // 4-letter axis code across energy/sociability/boldness/focus, e.g. "ESBF"
  description: string; // 1 sentence, grounded in specific profile fields — no generic filler
}

export interface DogVibeCheck {
  breedGuess: {
    name: string; // must resolve via shared/types/breeds.ts's resolveBreed()
    confidence: 'low' | 'medium' | 'high';
  };
  sizeEstimate?: DogSize;
  energyEstimate?: number; // 0-100
  playStyleGuesses?: PlayStyle[]; // must be drawn from the PlayStyle union — never freeform
  temperamentGuesses?: string[];
  bio: string; // written in the dog's voice, 1-3 sentences
  archetype: DogArchetype;
  heroPhotoIndex?: number; // which uploaded photo index Claude judged best for the swipe card
  basis: string; // dev-only: what in the input the model reasoned from — never shown in UI
}

export interface DogAIProfile {
  vibeCheck?: DogVibeCheck;
  model: string;
  promptVersion: string;
  generatedAt: number; // unix ms
}

// ─── CADENCE (reminders) ────────────────────────────────────────────────────
// dogs/{dogId}/reminders/{reminderId}. Client-owned (owner reads/writes their
// own dog's reminders directly — no server computation here, unlike
// trustScore/foundingPackNumber/ai). A scheduled Cloud Function
// (sendReminderNotifications) pushes a notification once per due date and
// advances recurring reminders when marked complete.
export type ReminderType =
  | 'heartworm' | 'flea_tick' | 'booster' | 'rabies' | 'license'
  | 'grooming' | 'vet_visit' | 'insurance_claim' | 'medication' | 'microchip_check' | 'custom';

/** Reminder types that are a real appointment somewhere, so a time and place
 *  are worth asking for. The rest (meds, prevention, filing deadlines) happen
 *  at home — a location field there would just be blank noise. */
export const APPOINTMENT_REMINDER_TYPES: ReminderType[] = ['vet_visit', 'grooming', 'rabies', 'booster', 'license', 'microchip_check'];

export interface Reminder {
  id: string;
  label: string;
  type: ReminderType;
  dueDate: number; // unix ms
  time?: string; // 'HH:MM' 24-hour, appointment reminders only
  location?: string;
  recurrenceDays?: number; // undefined = one-time (e.g. an insurance claim window)
  // Calendar repeat (see shared/reminderSchedule.ts). recurrenceDays is always
  // saved with it, because older apps delete a reminder on Done without it.
  repeat?: ReminderRepeat;
  anchorDay?: number; // intended day of month for month/year repeats (Jan 31 -> Feb 28 -> Mar 31)
  timeZone?: string; // IANA zone of the device that last set the date or time
  lastCompletedAt?: number;
  notifiedAt?: number; // last due date (unix ms) a push already fired for — prevents duplicate sends
  createdAt: number;
  // Consecutive on-time completions of a RECURRING reminder (undefined/0 for
  // one-time reminders, which get deleted on completion rather than
  // repeating). Incremented in completeReminder() when completed at or
  // before dueDate; reset to 0 on a late completion. Only ever counts
  // forward from when this field shipped — no retroactive history exists.
  currentStreak?: number;
}

export interface UserProfile {
  id: string;
  phone: string;
  displayName: string;
  avatarUrl?: string;
  dogs: string[]; // DogProfile IDs
  location?: GeoPoint;
  createdAt: number;
  isPro: boolean;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Match {
  id: string;
  dogA: string; // DogProfile ID
  dogB: string;
  ownerA: string;
  ownerB: string;
  compatScore: number;
  reasons: string[];
  warnings: string[];
  chatUnlocked: boolean;
  paymentId?: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  senderId: string;
  text: string;
  createdAt: number;
  read: boolean;
}

export interface Rating {
  id: string;
  matchId: string;
  raterId: string;
  ratedDogId: string;
  stars: number; // 1–5
  wouldMeetAgain: boolean;
  tags: RatingTag[];
  notes?: string;
  createdAt: number;
}

export interface Payment {
  id: string;
  matchId: string;
  userId: string;
  stripePaymentIntentId: string;
  amount: number; // cents
  status: 'pending' | 'succeeded' | 'failed';
  createdAt: number;
}

// ─── MATCHING ──────────────────────────────────────────────────────────────────

export type MatchQuality = 'perfect' | 'good' | 'blocked';

/**
 * One owner-declared limit (an entry from notGoodWith / behaviorFlags), read
 * against the other dog. These are the owners' STATED limits, not verified facts.
 *  - 'caution'  : the limit is tripped by the other dog (e.g. "prefers no puppies"
 *                 and the other dog is a puppy). Costs score and sinks in the deck.
 *  - 'note'     : worth knowing before any meeting, whatever the other dog is
 *                 (kids, off-leash, slow introduction, ...). Never costs score.
 *  - 'declared' : a conditional limit the other dog does NOT trip. Shown so the
 *                 owner's limits are visible up front, never counted as a warning.
 * Every (side, chip) pair appears once, so counts never double count.
 */
export interface LimitItem {
  id: string;                         // `${side}:${kind}:${chip}`
  side: 'theirs' | 'yours';           // whose limit: the OTHER dog's owner, or the viewer
  kind: 'notGoodWith' | 'behaviorFlag';
  chip: string;                       // the owner's own chip, verbatim
  severity: 'caution' | 'note' | 'declared';
  concern: string;                    // cautions sharing a concern are one penalty
  text: string;                       // owner-named sentence, e.g. "Moose's owner prefers no puppies"
  detail?: string;                    // why it is tripped, e.g. "Waffles is a puppy"
}

export interface LimitAnalysis {
  items: LimitItem[];                 // cautions first, then notes, then declared
  cautionCount: number;               // distinct tripped limits (both owners)
  noteCount: number;
  declaredCount: number;
  total: number;                      // items.length: each chip once
}

export interface CompatibilityResult {
  score: number;           // 0–100
  quality: MatchQuality;   // 🟢 perfect | 🟡 good | 🔴 blocked
  label: string;           // short display label e.g. "Strong fit"
  microcopy: string;       // one-line trust copy shown on card
  reasons: string[];       // up to 4 positive match reasons
  warnings: string[];      // owner-named heads-ups: tripped limits + always-relevant notes (+ vaccination)
  limits?: LimitAnalysis;  // the same limits, structured (web renders from this)
  breakdown: {
    breedScore: number;
    sizeScore: number;
    energyScore: number;
    goodWithScore: number;
    playStyleScore: number;
    healthScore: number;
    distanceScore: number;
    penalty: number;
  };
}

export interface FeedDog extends DogProfile {
  compat: CompatibilityResult;
  distanceMiles: number;
  ownerName: string;
}
