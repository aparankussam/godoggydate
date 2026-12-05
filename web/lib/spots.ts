'use client';
// web/lib/spots.ts
// Client wiring for Sniff Spots (see firebase/functions/src/spots.ts); mirrors
// mobile/lib/spots.ts. Reads come straight from Firestore, every write is a
// callable. A spot holds Apple Place IDs only: names and addresses are looked up
// when shown and kept in this tab's memory for a few minutes. Never put them in
// storage, analytics, logs or URLs.

import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebase } from '../shared/utils/firebase';
import { answer, loadMapKit, type MKAutocompleteResult, type MKPlace } from './mapkit';
import { rankSpots, SPOT_DETAILS_MAX } from '../../shared/spots';
import type { Spot, SpotReply, SpotVote, Vote } from '../../shared/spots';
import type { PlaceCategory } from '../../shared/places';

export interface PlaceInfo {
  name: string; address: string; lat: number; lng: number;
  /** The Place ID MapKit answered to; a spot may carry stale alternates. */
  placeId?: string;
}
export type SpotPick = { placeId: string } | { query: PlaceInfo };

function callable<Req, Res>(name: string) {
  return async (data: Req) => (await httpsCallable<Req, Res>(getFunctions(getFirebase().app, 'us-central1'), name)(data)).data;
}

export const suggestSpot = (category: PlaceCategory, pick: SpotPick) =>
  callable<SpotPick & { category: PlaceCategory }, { spotId: string; exists: boolean }>('suggestSpot')({ category, ...pick });
export const voteSpot = (spotId: string, vote: Vote, howl: string) =>
  callable<{ spotId: string; vote: Vote; howl: string }, unknown>('voteSpot')({ spotId, vote, howl });
export const editSpotVote = (spotId: string, vote: Vote, text: string) =>
  callable<{ spotId: string; vote: Vote; text: string }, unknown>('editSpotVote')({ spotId, vote, text });
export const deleteSpotVote = (spotId: string) => callable<{ spotId: string }, unknown>('deleteSpotVote')({ spotId });
export const replyToHowl = (voteId: string, text: string) =>
  callable<{ voteId: string; text: string }, unknown>('replyToHowl')({ voteId, text });
export const deleteHowlReply = (voteId: string, replyId: string) =>
  callable<{ voteId: string; replyId: string }, unknown>('deleteHowlReply')({ voteId, replyId });
export const upvoteHowl = (voteId: string, on: boolean) =>
  callable<{ voteId: string; on: boolean }, unknown>('upvoteHowl')({ voteId, on });
export const disputeHowl = (form: { voteId: string; name: string; role: string; email: string; reason: string }) =>
  callable<typeof form, unknown>('disputeHowl')(form);

type Fail = (error: Error) => void;
const db = () => getFirebase().db;

/** A city's businesses of one type, ranked, kept up to date. */
export function watchCitySpots(category: PlaceCategory, cityKey: string, next: (spots: Spot[]) => void, fail: Fail, max = 100): Unsubscribe {
  // shortcut: the `max` best by score, ties ordered only within them; page once a city lists more of one type.
  const q = query(collection(db(), 'spots'), where('category', '==', category), where('cityKeys', 'array-contains', cityKey), orderBy('score', 'desc'), limit(max));
  return onSnapshot(q, (snap) => next(rankSpots(snap.docs.map((d) => d.data() as Spot))), fail);
}

export function watchSpot(spotId: string, next: (spot: Spot | null) => void, fail: Fail): Unsubscribe {
  return onSnapshot(doc(db(), 'spots', spotId), (snap) => next(snap.exists() ? (snap.data() as Spot) : null), fail);
}

export function watchVote(voteId: string, next: (vote: SpotVote | null) => void, fail: Fail): Unsubscribe {
  return onSnapshot(doc(db(), 'spotVotes', voteId), (snap) => next(snap.exists() ? (snap.data() as SpotVote) : null), fail);
}

/** Every vote on a business; sortHowls picks the ones that said something. */
export function watchSpotVotes(spotId: string, next: (votes: SpotVote[]) => void, fail: Fail): Unsubscribe {
  // shortcut: reads every vote on the business; page by upvotes (new index) once that gets slow.
  return onSnapshot(query(collection(db(), 'spotVotes'), where('spotId', '==', spotId)),
    (snap) => next(snap.docs.map((d) => d.data() as SpotVote)), fail);
}

export type HowlReply = SpotReply & { id: string };

/** The most upvoted howl on a business, skipping blocked members; one read without blocks. */
export async function topHowl(spotId: string, blocked: ReadonlySet<string>): Promise<SpotVote | null> {
  // shortcut: with blocks, looks only at the top 10; page further if one member blocks that many howlers.
  const snap = await getDocs(query(
    collection(db(), 'spotVotes'), where('spotId', '==', spotId), where('howl', '>', ''),
    orderBy('upvotes', 'desc'), orderBy('createdAtMs', 'desc'), orderBy('howl', 'desc'), limit(blocked.size ? 10 : 1),
  ));
  return snap.docs.map((d) => d.data() as SpotVote).find((v) => !blocked.has(v.uid)) ?? null;
}

export function watchReplies(voteId: string, next: (replies: HowlReply[]) => void, fail: Fail): Unsubscribe {
  return onSnapshot(query(collection(db(), 'spotVotes', voteId, 'replies'), orderBy('createdAtMs', 'asc'), limit(100)),
    (snap) => next(snap.docs.map((d) => ({ ...(d.data() as SpotReply), id: d.id }))), fail);
}

export async function hasUpvoted(voteId: string, uid: string): Promise<boolean> {
  return (await getDoc(doc(db(), 'spotVotes', voteId, 'upvotes', uid))).exists();
}

const KEPT_MS = 10 * 60 * 1000;
const kept = new Map<string, { value: PlaceInfo | null; untilMs: number }>();

/** Names and addresses by spot id: MapKit by Place ID first, then the
 *  spotDetails callable for the rest. A null value means Apple lists nothing;
 *  `error` is set when Apple couldn't be asked, and those ids are left out. */
export async function lookupSpots(spots: Spot[]): Promise<{ found: Map<string, PlaceInfo | null>; error?: unknown }> {
  const now = Date.now();
  kept.forEach((v, id) => { if (v.untilMs <= now) kept.delete(id); });
  const keep = (id: string, value: PlaceInfo | null) => kept.set(id, { value, untilMs: now + KEPT_MS });
  const kit = await loadMapKit();
  if (kit) {
    const places = new kit.PlaceLookup();
    await Promise.all(spots.filter((s) => !kept.has(s.id)).map(async (spot) => {
      for (const placeId of spot.placeIds) {
        const p = await answer<MKPlace>((done) => places.getPlace(placeId, done)).catch(() => null);
        if (p?.name) {
          keep(spot.id, { name: p.name, address: p.formattedAddress ?? '', lat: p.coordinate.latitude, lng: p.coordinate.longitude, placeId });
          return;
        }
      }
    }));
  }
  const rest = spots.filter((s) => !kept.has(s.id)).map((s) => s.id);
  let error: unknown;
  for (let i = 0; i < rest.length && !error; i += SPOT_DETAILS_MAX) {
    const ids = rest.slice(i, i + SPOT_DETAILS_MAX);
    try {
      const rows = await callable<{ spotIds: string[] }, Array<PlaceInfo & { id: string }>>('spotDetails')({ spotIds: ids });
      const byId = new Map(rows.map(({ id, ...info }) => [id, info]));
      ids.forEach((id) => keep(id, byId.get(id) ?? null));
    } catch (failure) {
      error = failure;
    }
  }
  return { found: new Map(spots.flatMap((s) => (kept.has(s.id) ? [[s.id, kept.get(s.id)!.value] as const] : []))), error };
}

export interface Suggestion { title: string; subtitle: string; at: { lat: number; lng: number } | null; result: MKAutocompleteResult }

/** Apple's business listings matching what was typed; empty when MapKit is unavailable. */
export async function searchBusinesses(text: string, near?: { lat: number; lng: number }): Promise<Suggestion[]> {
  const kit = await loadMapKit();
  if (!kit) return [];
  const search = new kit.Search({ includeAddresses: false, includeQueries: false, includePointsOfInterest: true });
  const options = near ? { coordinate: new kit.Coordinate(near.lat, near.lng) } : undefined;
  const { results } = await answer<{ results: MKAutocompleteResult[] }>((done) => search.autocomplete(text, done, options));
  return results.map((result) => ({
    title: result.displayLines[0] ?? '',
    subtitle: result.displayLines.slice(1).join(', '),
    at: result.coordinate ? { lat: result.coordinate.latitude, lng: result.coordinate.longitude } : null,
    result,
  }));
}

/** What to send for a chosen listing: its Place ID, else a query the server uses once and drops. */
export async function pickSuggestion(suggestion: Suggestion): Promise<SpotPick | null> {
  if (suggestion.result.id) return { placeId: suggestion.result.id };
  const kit = await loadMapKit();
  if (!kit) return null;
  const { places } = await answer<{ places: MKPlace[] }>((done) => new kit.Search().search(suggestion.result, done));
  const place = places[0];
  if (!place) return null;
  if (place.id) return { placeId: place.id };
  return {
    query: { name: place.name ?? suggestion.title, address: place.formattedAddress ?? '', lat: place.coordinate.latitude, lng: place.coordinate.longitude },
  };
}
