// mobile/lib/spots.ts
// Client wiring for Sniff Spots (see firebase/functions/src/spots.ts): reads
// come straight from Firestore, every write goes through a callable. Spots keep
// Apple Place IDs only; names and addresses are looked up when shown.

import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { canLookUp, lookup } from '../modules/apple-place-search';
import { getFirebase } from './firebase';
import { makeSpotDetails, type PlaceDetails } from './spotDetails';
import type { PlaceCategory } from '../../shared/places';
import { rankSpots, SPOT_DETAILS_MAX, sortHowls, spotVoteId } from '../../shared/spots';
import type { Spot, SpotReply, SpotVote, Vote } from '../../shared/spots';

export type { PlaceDetails };
/** A vote with its document id. */
export type Howl = SpotVote & { id: string };
export type HowlReply = SpotReply & { id: string };

function callable<Req, Res>(name: string) {
  return async (input: Req) =>
    (await httpsCallable<Req, Res>(getFunctions(getFirebase().app, 'us-central1'), name)(input)).data;
}

export const spotPlaces = makeSpotDetails({
  lookup: canLookUp ? lookup : null,
  fetch: (spotIds) => callable<{ spotIds: string[] }, Array<PlaceDetails & { id: string }>>('spotDetails')({ spotIds }),
  batch: SPOT_DETAILS_MAX,
});

function toSpot(id: string, d: Record<string, unknown>): Spot {
  return {
    id, category: d.category as PlaceCategory, placeIds: (d.placeIds as string[]) ?? [], cityKeys: (d.cityKeys as string[]) ?? [],
    wags: Number(d.wags ?? 0), growls: Number(d.growls ?? 0), score: Number(d.score ?? 0),
    howls: typeof d.howls === 'number' ? d.howls : undefined, createdAtMs: Number(d.createdAtMs ?? 0),
    businessId: typeof d.businessId === 'string' ? d.businessId : null,
  };
}

/** A city's businesses of one type, best first. */
export async function listSpots(category: PlaceCategory, cityKey: string, max = 100): Promise<Spot[]> {
  // shortcut: ties are only ordered within the first `max`; page the query once a city's type passes it.
  const snap = await getDocs(query(
    collection(getFirebase().db, 'spots'),
    where('category', '==', category), where('cityKeys', 'array-contains', cityKey), orderBy('score', 'desc'), limit(max),
  ));
  return rankSpots(snap.docs.map((d) => toSpot(d.id, d.data())));
}

export async function getSpot(spotId: string): Promise<Spot | null> {
  if (!spotId || spotId.includes('/')) return null; // ids arrive from links
  const snap = await getDoc(doc(getFirebase().db, 'spots', spotId));
  return snap.exists() ? toSpot(snap.id, snap.data()) : null;
}

function toHowl(id: string, d: Record<string, unknown>): Howl {
  return {
    id, uid: String(d.uid), spotId: String(d.spotId), vote: d.vote === 'growl' ? 'growl' : 'wag', howl: String(d.howl ?? ''),
    edits: (d.edits as Howl['edits']) ?? [], upvotes: Number(d.upvotes ?? 0), replyCount: Number(d.replyCount ?? 0),
    dogName: String(d.dogName ?? 'A dog'), photoUrl: String(d.photoUrl ?? ''), createdAtMs: Number(d.createdAtMs ?? 0),
  };
}

/** This member's votes, by spot id. */
export async function listMyVotes(uid: string): Promise<Map<string, Howl>> {
  const snap = await getDocs(query(collection(getFirebase().db, 'spotVotes'), where('uid', '==', uid)));
  return new Map(snap.docs.map((d) => {
    const vote = toHowl(d.id, d.data());
    return [vote.spotId, vote];
  }));
}

/** A business's howls, most upvoted first, without blocked members (their votes still count). */
export async function listHowls(spotId: string, blocked: ReadonlySet<string>): Promise<Howl[]> {
  // shortcut: reads every vote on the business; page by upvotes once that gets slow.
  const snap = await getDocs(query(collection(getFirebase().db, 'spotVotes'), where('spotId', '==', spotId)));
  return sortHowls(snap.docs.map((d) => toHowl(d.id, d.data())).filter((v) => !blocked.has(v.uid))) as Howl[];
}

/** The most upvoted howl on a business, skipping blocked members; one read without blocks. */
export async function topHowl(spotId: string, blocked: ReadonlySet<string>): Promise<Howl | null> {
  // shortcut: with blocks, looks only at the top 10; page further if one member blocks that many howlers.
  const snap = await getDocs(query(
    collection(getFirebase().db, 'spotVotes'), where('spotId', '==', spotId), where('howl', '>', ''),
    orderBy('upvotes', 'desc'), orderBy('createdAtMs', 'desc'), orderBy('howl', 'desc'), limit(blocked.size ? 10 : 1),
  ));
  return snap.docs.map((d) => toHowl(d.id, d.data())).find((v) => !blocked.has(v.uid)) ?? null;
}

/** This member's vote on one business. */
export async function getMyVote(uid: string, spotId: string): Promise<Howl | null> {
  const snap = await getDoc(doc(getFirebase().db, 'spotVotes', spotVoteId(uid, spotId)));
  return snap.exists() ? toHowl(snap.id, snap.data()) : null;
}

export async function listReplies(voteId: string, blocked: ReadonlySet<string>): Promise<HowlReply[]> {
  const replies = collection(getFirebase().db, 'spotVotes', voteId, 'replies');
  const snap = await getDocs(query(replies, orderBy('createdAtMs', 'asc'), limit(100)));
  return snap.docs.map((d) => ({ ...(d.data() as SpotReply), id: d.id })).filter((r) => !blocked.has(r.uid));
}

export async function hasUpvoted(voteId: string, uid: string): Promise<boolean> {
  return (await getDoc(doc(getFirebase().db, 'spotVotes', voteId, 'upvotes', uid))).exists();
}

export const suggestSpot = callable<
  { category: PlaceCategory; placeId?: string; query?: PlaceDetails }, { spotId: string; exists: boolean }
>('suggestSpot');
export const voteSpot = callable<{ spotId: string; vote: Vote; howl?: string }, { voteId: string }>('voteSpot');
export const editSpotVote = callable<{ spotId: string; vote: Vote; text: string }, { voteId: string }>('editSpotVote');
export const deleteSpotVote = callable<{ spotId: string }, { ok: boolean }>('deleteSpotVote');
export const replyToHowl = callable<{ voteId: string; text: string }, { replyId: string }>('replyToHowl');
export const deleteHowlReply = callable<{ voteId: string; replyId: string }, { ok: boolean }>('deleteHowlReply');
export const upvoteHowl = callable<{ voteId: string; on: boolean }, { upvotes: number }>('upvoteHowl');
export const disputeHowl = callable<
  { voteId: string; name: string; role: string; email: string; reason: string }, { disputeId: string }
>('disputeHowl');
