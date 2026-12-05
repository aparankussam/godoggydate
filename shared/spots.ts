// shared/spots.ts
// Sniff Spots: neighbors suggest real businesses, wag or growl at them, and
// discuss them in howls. Apple's license bars storing map data, so a spot keeps
// Apple Place IDs only: names and addresses are looked up when shown. Pure rules shared by the apps and the Cloud Functions
// copy (firebase/functions/src/spotRules.ts, checked by
// shared/serverMirrors.test.ts). Everything is written by the callables in
// firebase/functions/src/spots.ts.

import { PLACE_CATEGORIES } from './places';
import type { PlaceCategory } from './places';
import { checkContent, CONTENT_FILTER_MESSAGE } from './contentFilter';
import { hasContactDetails } from './cityFeed';

export type Vote = 'wag' | 'growl';

/** spots/{id} */
export interface Spot {
  id: string;
  category: PlaceCategory;
  /** The Apple Place ID to look up first, then its alternates. Never a name, address or coordinates. */
  placeIds: string[];
  /** The cities of the members who suggested or voted. */
  cityKeys: string[];
  wags: number;
  growls: number;
  score: number;
  /** Votes that said something. Missing on spots saved before it was counted. */
  howls?: number;
  createdAtMs: number;
}

export interface SpotEdit {
  /** Stored as typed; show it after EDIT_PREFIX. */
  text: string;
  vote: Vote;
  atMs: number;
}

/** spotVotes/{uid}__{spotId} */
export interface SpotVote {
  uid: string;
  spotId: string;
  vote: Vote;
  howl: string;
  edits: SpotEdit[];
  upvotes: number;
  replyCount: number;
  dogName: string;
  photoUrl: string;
  createdAtMs: number;
}

/** spotVotes/{voteId}/replies/{id} */
export interface SpotReply {
  uid: string;
  dogName: string;
  photoUrl: string;
  text: string;
  createdAtMs: number;
}

export const HOWL_PROMPT = 'Leave a comment, tell the neighbarkhood your opinion:';
export const EDIT_PREFIX = 'Edit:';
export const HOWL_MAX = 500;
export const REPLY_MAX = 300;
/** Edits one vote may carry, so its document can't grow without end. */
export const SPOT_MAX_EDITS = 50;
/** Cities one business may be listed in, so its document can't grow without end. */
export const SPOT_MAX_CITIES = 50;
/** Businesses in a poll before "See all". */
export const SPOT_TOP = 5;
/** Per member, per UTC day. `lookups` caps Apple calls, which share one team quota. */
export const SPOT_DAILY_LIMITS = { suggestions: 5, lookups: 20, details: 200, votes: 30, replies: 20, upvotes: 100, disputes: 3 };
/** Spots one spotDetails call may ask about. */
export const SPOT_DETAILS_MAX = 20;
export const SPOT_CONTACT_MESSAGE = 'Leave links and contact details out.';

export function isVote(value: unknown): value is Vote {
  return value === 'wag' || value === 'growl';
}

/** Whether a suggestion or vote from `cityKey` adds that city to a business. */
export function addsCity(cityKeys: string[], cityKey: string): boolean {
  return !cityKeys.includes(cityKey) && cityKeys.length < SPOT_MAX_CITIES;
}

export function spotVoteId(uid: string, spotId: string): string {
  return `${uid}__${spotId}`;
}

/** Wags minus growls, then more wags, then the earlier suggestion. */
export function rankSpots(spots: Spot[]): Spot[] {
  return [...spots].sort((a, b) => b.score - a.score || b.wags - a.wags || a.createdAtMs - b.createdAtMs);
}

/** The totals after one member's vote moves from `from` to `to` (null = no vote). */
export function tally(t: { wags: number; growls: number }, from: Vote | null, to: Vote | null): { wags: number; growls: number; score: number } {
  const next = (vote: Vote, count: number) => Math.max(0, count + (to === vote ? 1 : 0) - (from === vote ? 1 : 0));
  const wags = next('wag', t.wags);
  const growls = next('growl', t.growls);
  return { wags, growls, score: wags - growls };
}

/** A vote someone said something on. */
export function hasWords(vote: { howl?: unknown; edits?: unknown[] }): boolean {
  return !!(vote.howl || vote.edits?.length);
}

/** A listed spot's howl line; `link` when it leads to them. A spot not counted yet gets no number. */
export function howlLine(spot: { howls?: number; wags: number; growls: number }, hasBlocks = false): { text: string; link: boolean } {
  const { howls } = spot;
  if (howls === undefined && spot.wags + spot.growls > 0) return { text: 'See howls', link: true };
  if (!howls) return { text: 'No howls yet', link: false };
  // The stored count includes howls a block hides, so with blocks no number is named.
  if (hasBlocks) return { text: 'See howls', link: true };
  return { text: `${howls} howl${howls === 1 ? '' : 's'} · See all`, link: true };
}

/** Votes that said something, most upvoted first, then newest. */
export function sortHowls(votes: SpotVote[]): SpotVote[] {
  return votes.filter(hasWords)
    .sort((a, b) => b.upvotes - a.upvotes || b.createdAtMs - a.createdAtMs);
}

export function duplicateLine(category: PlaceCategory): string {
  return `That ${PLACE_CATEGORIES[category].noun} has already been suggested. Cast your vote instead.`;
}

/** A howl, edit or reply as it will be saved. An empty one is fine here; callers that need text check for it. */
export function validateHowl(text: unknown, max: number): { ok: true; value: string } | { ok: false; message: string } {
  const value = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (value.length > max) return { ok: false, message: `Keep it to ${max} characters.` };
  if (hasContactDetails(value)) return { ok: false, message: SPOT_CONTACT_MESSAGE };
  if (!checkContent(value).ok) return { ok: false, message: CONTENT_FILTER_MESSAGE };
  return { ok: true, value };
}
