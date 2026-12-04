// firebase/functions/src/spotRules.ts
// MIRROR of shared/spots.ts. Do not edit this copy by hand.
//
// The functions deploy uploads only firebase/functions, so this package can't
// import ../../shared. Everything from the first export line down is
// byte-identical to shared/spots.ts; shared/serverMirrors.test.ts fails if the
// two drift.

import { PLACE_CATEGORIES, placeNameSlug } from './placeKeys';
import type { PlaceCategory } from './placeKeys';
import { checkContent, CONTENT_FILTER_MESSAGE } from './contentFilter';
import { hasContactDetails } from './cityFeedRules';

export type Vote = 'wag' | 'growl';

/** spots/{id} */
export interface Spot {
  id: string;
  category: PlaceCategory;
  name: string;
  address: string;
  lat: number;
  lng: number;
  /** The address city, then any city someone suggested or voted from. */
  cityKeys: string[];
  wags: number;
  growls: number;
  score: number;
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
/** Businesses in a poll before "See all". */
export const SPOT_TOP = 5;
export const SAME_PARK_METERS = 100;
/** Per member, per UTC day. `lookups` caps Apple calls, which share one team quota. */
export const SPOT_DAILY_LIMITS = { suggestions: 5, lookups: 20, votes: 30, replies: 20, upvotes: 100, disputes: 3 };
export const SPOT_CONTACT_MESSAGE = 'Leave links and contact details out.';

export function isVote(value: unknown): value is Vote {
  return value === 'wag' || value === 'growl';
}

export function spotVoteId(uid: string, spotId: string): string {
  return `${uid}__${spotId}`;
}

/** Wags minus growls, then more wags, then name. */
export function rankSpots(spots: Spot[]): Spot[] {
  return [...spots].sort((a, b) => b.score - a.score || b.wags - a.wags || a.name.localeCompare(b.name));
}

/** The totals after one member's vote moves from `from` to `to` (null = no vote). */
export function tally(t: { wags: number; growls: number }, from: Vote | null, to: Vote | null): { wags: number; growls: number; score: number } {
  const next = (vote: Vote, count: number) => Math.max(0, count + (to === vote ? 1 : 0) - (from === vote ? 1 : 0));
  const wags = next('wag', t.wags);
  const growls = next('growl', t.growls);
  return { wags, growls, score: wags - growls };
}

/** Votes that said something, most upvoted first, then newest. */
export function sortHowls(votes: SpotVote[]): SpotVote[] {
  return votes.filter((v) => v.howl || v.edits.length > 0)
    .sort((a, b) => b.upvotes - a.upvotes || b.createdAtMs - a.createdAtMs);
}

function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

/** Within 100 m, and one name equals or contains the other, whole words only. */
export function samePark(a: { name: string; lat: number; lng: number }, b: { name: string; lat: number; lng: number }): boolean {
  if (metersBetween(a, b) > SAME_PARK_METERS) return false;
  // A name with no latin letters has an empty slug: compare it as typed.
  const key = (name: string) => `-${placeNameSlug(name) || name.trim().toLowerCase()}-`;
  const [x, y] = [key(a.name), key(b.name)];
  return x.includes(y) || y.includes(x);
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
