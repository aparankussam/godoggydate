// Sniff Spots: suggest a business, wag or growl at it, discuss it in howls.
// Every write is here; firestore.rules lets members read and never write.
//
//   spots/{spotId}                     Apple Place IDs, type, cities, totals, howl count
//   spotAliases/{category}__{placeId}  → {spotId}: one business per id and type,
//                                      or {removed: true} once taken down
//   spotVotes/{uid}__{spotId}          one member's vote, howl and edits
//     replies/{id}, upvotes/{uid}
//   spotDisputes/{id}                  a business's complaint; no client reads
//
// Apple's license bars storing map data: nothing here saves, logs or alerts a
// business's name, address or coordinates (see ./appleMaps.ts). Daily limits are
// counted in cityQuotas/{uid}_{day}, and the team's Apple calls in
// cityQuotas/appleCalls_{day}, both of which cleanupCityFeed already sweeps.

import * as functions from 'firebase-functions';
import type { AppleMaps, BusinessQuery, PlaceDetails, VerifiedPlace } from './appleMaps';
import { isCompleteDog } from './cityFeed';
import { isSafeDocId } from './moderation';
import { pushDayKey } from './notifyLimit';
import { isOwnStoragePhotoUrl } from './photoUrl';
import type { PhotoUrlPolicy } from './photoUrl';
import { isPlaceCategory, placeCityKey } from './placeKeys';
import type { PlaceCategory } from './placeKeys';
import { howlsAfter, removeFromHowl, removeSpotVote } from './spotData';
import {
  addsCity, hasWords, HOWL_MAX, isVote, REPLY_MAX, SPOT_DAILY_LIMITS, SPOT_DETAILS_MAX, SPOT_MAX_EDITS, spotVoteId, tally, validateHowl,
} from './spotRules';
import type { Vote } from './spotRules';

const HttpsError = functions.https.HttpsError;

const APPLE_DOWN = 'Apple Maps isn’t answering right now. Try again in a little while.';
const NOT_A_BUSINESS = 'Pick a business listing from Apple Maps. A plain address can’t be added.';
const HOWL_GONE = 'That howl is gone.';
const REMOVED = 'That business was removed from Sniff Spots, so it can’t be added again.';
/** Apple allows the whole team 25,000 service calls a day; we stop short of it. */
export const APPLE_DAILY_CALLS = 20_000;
const LIMIT_MESSAGE = 'You’ve reached today’s limit for that. Try again tomorrow.';
const DETAILS_KEPT_MS = 10 * 60 * 1000;
const DETAILS_KEPT_MAX = 500;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Quota = 'spotSuggestions' | 'spotLookups' | 'spotDetails' | 'spotVotes' | 'spotReplies' | 'spotUpvotes' | 'spotDisputes';

export interface SpotDeps {
  db: FirebaseFirestore.Firestore;
  apple: AppleMaps;
  isBlockedEitherWay: (uidA: string, uidB: string) => Promise<boolean>;
  photoUrlPolicy: () => PhotoUrlPolicy;
  sendOpsAlert: (text: string) => Promise<void>;
  appleSecrets?: Array<{ name: string }>;
  opsSecrets?: Array<{ name: string }>;
}

function requireUid(context: functions.https.CallableContext): string {
  const uid = context.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  return uid;
}

/** A taken-down business leaves its ids behind (scripts/spot-remove.cjs). */
function assertNotRemoved(alias: FirebaseFirestore.DocumentSnapshot) {
  if (alias.get('removed')) throw new HttpsError('failed-precondition', REMOVED);
}

function requireId(value: unknown): string {
  if (!isSafeDocId(value)) throw new HttpsError('invalid-argument', 'Invalid request.');
  return value;
}

function requireVote(value: unknown): Vote {
  if (!isVote(value)) throw new HttpsError('invalid-argument', 'Pick wag or growl.');
  return value;
}

function cleanText(value: unknown, max: number): string {
  const checked = validateHowl(value, max);
  if (!checked.ok) throw new HttpsError('invalid-argument', checked.message);
  return checked.value;
}

/** A required, bounded line of the dispute form. */
function formField(value: unknown, label: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new HttpsError('invalid-argument', `Add ${label}.`);
  if (text.length > max) throw new HttpsError('invalid-argument', `Keep ${label} to ${max} characters.`);
  return text;
}

/** What the app picked: a Place ID, or on devices without one a name and location, used for the lookup only. */
function parsePick(data: { placeId?: unknown; query?: unknown } | undefined): { placeId?: string; query?: BusinessQuery } {
  const bad = () => new HttpsError('invalid-argument', 'Pick a business from the list.');
  if (data?.placeId !== undefined && data.placeId !== null) {
    if (typeof data.placeId !== 'string' || !/^[\w.:-]{1,200}$/.test(data.placeId)) throw bad();
    return { placeId: data.placeId };
  }
  const q = (data?.query ?? {}) as Record<string, unknown>;
  const name = typeof q.name === 'string' ? q.name.trim() : '';
  const address = typeof q.address === 'string' ? q.address.trim() : '';
  const { lat, lng } = q;
  if (!name || name.length > 200 || address.length > 400
    || typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) throw bad();
  return { query: { name, address, lat, lng } };
}

export function makeSpotFunctions(deps: SpotDeps) {
  const { db, apple, isBlockedEitherWay, photoUrlPolicy, sendOpsAlert } = deps;

  /** The city of a dog profile, which must name one and its state. */
  function homeCity(dog: FirebaseFirestore.DocumentData | undefined): string {
    const city = typeof dog?.city === 'string' ? dog.city.trim() : '';
    const state = typeof dog?.state === 'string' ? dog.state.trim() : '';
    if (!city || !state) throw new HttpsError('failed-precondition', 'Add your city to your dog’s profile first.');
    return placeCityKey(city, state);
  }

  /** The caller as a voter: a finished dog profile with a city. */
  async function member(uid: string) {
    const dog = (await db.doc(`dogs/${uid}`).get()).data();
    if (!isCompleteDog(dog)) throw new HttpsError('failed-precondition', 'Finish your dog’s profile first.');
    const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const photos: unknown[] = Array.isArray(dog?.photos) ? dog.photos : [];
    const policy = photoUrlPolicy();
    return {
      cityKey: homeCity(dog),
      dogName: text(dog?.name) || 'A dog',
      photoUrl: (photos.find((p) => isOwnStoragePhotoUrl(p, uid, policy)) as string | undefined) ?? '',
    };
  }

  const quotaRef = (uid: string) => db.doc(`cityQuotas/${uid}_${pushDayKey(Date.now())}`);

  /** Counts `n` against today's limit inside `tx`; `snap` is the quota doc read in it. */
  function spend(
    tx: FirebaseFirestore.Transaction, snap: FirebaseFirestore.DocumentSnapshot, uid: string, field: Quota, limit: number, n = 1,
  ) {
    const used = Number(snap.get(field) ?? 0);
    if (used + n > limit) throw new HttpsError('resource-exhausted', LIMIT_MESSAGE);
    tx.set(snap.ref, { uid, day: pushDayKey(Date.now()), [field]: used + n }, { merge: true });
  }

  const claim = (uid: string, field: Quota, limit: number, n = 1) =>
    db.runTransaction(async (tx) => spend(tx, await tx.get(quotaRef(uid)), uid, field, limit, n));

  // One at a time in this instance, so a batch of lookups doesn't fight itself over the counter.
  let counting: Promise<unknown> = Promise.resolve();

  /** Counts one request to Apple against the team's day, or throws once it's used up. */
  function countAppleCall(): Promise<void> {
    // shortcut: one counter document, written per call; shard it if calls near one a second.
    const next = counting.then(() => db.runTransaction(async (tx) => {
      const day = pushDayKey(Date.now());
      const ref = db.doc(`cityQuotas/appleCalls_${day}`);
      const used = Number((await tx.get(ref)).get('calls') ?? 0);
      if (used >= APPLE_DAILY_CALLS) throw new Error('The team’s daily Apple Maps cap is reached');
      tx.set(ref, { day, calls: used + 1 });
    }));
    counting = next.catch(() => undefined);
    return next;
  }

  /** Apple's errors carry no request data (see ./appleMaps.ts), so their message is safe to log. */
  async function askApple<T>(what: string, ask: () => Promise<T>): Promise<T> {
    try {
      return await ask();
    } catch (error) {
      console.error(`${what}: Apple lookup failed`, { error: (error as Error).message });
      throw new HttpsError('unavailable', APPLE_DOWN);
    }
  }

  const aliasRef = (category: PlaceCategory, placeId: string) => db.doc(`spotAliases/${category}__${encodeURIComponent(placeId)}`);

  /** Whose quota a new city is charged to: a member, with their quota doc read in the same transaction. */
  type Payer = { uid: string; quota: FirebaseFirestore.DocumentSnapshot };

  /** Adds the city, which spends the payer's suggestion, and any ids not seen before,
   *  to a spot read in `tx`. No payer, no charge (a business listing itself). */
  function joinSpot(
    tx: FirebaseFirestore.Transaction, spot: FirebaseFirestore.DocumentSnapshot, payer: Payer | null, cityKey: string, ids: string[] = [],
  ) {
    const cityKeys: string[] = spot.get('cityKeys') ?? [];
    const placeIds: string[] = spot.get('placeIds') ?? [];
    const added = ids.filter((id) => !placeIds.includes(id));
    const newCity = addsCity(cityKeys, cityKey);
    if (newCity && payer) spend(tx, payer.quota, payer.uid, 'spotSuggestions', SPOT_DAILY_LIMITS.suggestions);
    if (newCity || added.length) {
      tx.update(spot.ref, { cityKeys: newCity ? [...cityKeys, cityKey] : cityKeys, placeIds: [...placeIds, ...added] });
    }
  }

  /** Finds or makes the spot for `found`; `uid` pays for it, or nobody does. A taken-down id makes no spot. */
  async function saveSpot(uid: string | null, category: PlaceCategory, cityKey: string, ids: string[]) {
    return db.runTransaction(async (tx) => {
      const aliases = await tx.getAll(...ids.map((id) => aliasRef(category, id)));
      if (aliases.some((a) => a.get('removed'))) return { removed: true as const };
      const knownId = aliases.find((a) => a.exists)?.get('spotId') as string | undefined;
      const known = knownId ? await tx.get(db.doc(`spots/${knownId}`)) : null;
      const payer = uid ? { uid, quota: await tx.get(quotaRef(uid)) } : null;
      const spotRef = known?.exists ? known.ref : db.collection('spots').doc();
      if (known?.exists) {
        joinSpot(tx, known, payer, cityKey, ids);
      } else {
        if (payer) spend(tx, payer.quota, payer.uid, 'spotSuggestions', SPOT_DAILY_LIMITS.suggestions);
        tx.set(spotRef, {
          id: spotRef.id, category, placeIds: ids, cityKeys: [cityKey], wags: 0, growls: 0, score: 0, howls: 0,
          createdAtMs: Date.now(),
        });
      }
      aliases.forEach((a) => { if (!a.exists || !known?.exists) tx.set(a.ref, { spotId: spotRef.id }); });
      return { spotId: spotRef.id, exists: known?.exists === true };
    });
  }

  /** Asks Apple about a picked business and refuses anything that isn't one. */
  async function lookupBusiness(what: string, pick: ReturnType<typeof parsePick>): Promise<VerifiedPlace> {
    const found = await askApple(what, () => apple.lookupBusiness(pick, countAppleCall));
    if (!found) throw new HttpsError('failed-precondition', NOT_A_BUSINESS);
    return found;
  }

  /** For a business signing itself up: what Apple knows of the pick, counted against the team's day. */
  const verifyPlace = (data: unknown) => lookupBusiness('verifyPlace', parsePick(data as Parameters<typeof parsePick>[0]));

  /** The spot for a business's own listing: spends no member quota, never resets counts. */
  async function linkBusinessSpot(category: PlaceCategory, cityKey: string, placeIds: string[]): Promise<{ spotId: string } | { removed: true }> {
    const saved = await saveSpot(null, category, cityKey, placeIds);
    return 'removed' in saved ? saved : { spotId: saved.spotId };
  }

  const suggestSpot = functions.runWith({ secrets: (deps.appleSecrets ?? []).map((s) => s.name) }).https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const category: unknown = data?.category;
    if (!isPlaceCategory(category)) throw new HttpsError('invalid-argument', 'Pick a category.');
    const pick = parsePick(data);
    const { cityKey } = await member(uid);
    // A listing already here needs no Apple call.
    if (pick.placeId) {
      const alias = await aliasRef(category, pick.placeId).get();
      assertNotRemoved(alias);
      const spotId = alias.get('spotId') as string | undefined;
      if (spotId && await db.runTransaction(async (tx) => {
        const [spot, quota] = await tx.getAll(db.doc(`spots/${spotId}`), quotaRef(uid));
        if (spot.exists) joinSpot(tx, spot, { uid, quota }, cityKey);
        return spot.exists;
      })) return { spotId, exists: true };
    }
    await claim(uid, 'spotLookups', SPOT_DAILY_LIMITS.lookups);
    const found = await lookupBusiness('suggestSpot', pick);
    const saved = await saveSpot(uid, category, cityKey, found.ids);
    if ('removed' in saved) throw new HttpsError('failed-precondition', REMOVED);
    return saved;
  });

  // This instance's memory only, never Firestore.
  const details = new Map<string, { value: PlaceDetails | null; untilMs: number }>();

  /** Names and addresses for devices that can't look a Place ID up themselves. */
  const spotDetails = functions.runWith({ secrets: (deps.appleSecrets ?? []).map((s) => s.name) }).https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const asked: unknown = data?.spotIds;
    if (!Array.isArray(asked) || asked.length < 1 || asked.length > SPOT_DETAILS_MAX) {
      throw new HttpsError('invalid-argument', 'Invalid request.');
    }
    const spotIds = [...new Set(asked.map(requireId))];
    // Looking needs a city, not a finished profile.
    homeCity((await db.doc(`dogs/${uid}`).get()).data());
    const now = Date.now();
    for (const [id, kept] of details) if (kept.untilMs <= now) details.delete(id);
    const found = new Map(spotIds.flatMap((id) => (details.has(id) ? [[id, details.get(id)!.value] as const] : [])));
    const missing = spotIds.filter((id) => !found.has(id));
    if (missing.length) {
      const spots = (await db.getAll(...missing.map((id) => db.doc(`spots/${id}`)))).filter((s) => s.exists);
      if (spots.length) await claim(uid, 'spotDetails', SPOT_DAILY_LIMITS.details, spots.length);
      await askApple('spotDetails', () => Promise.all(spots.map(async (spot) => {
        let value: PlaceDetails | null = null;
        for (const placeId of (spot.get('placeIds') ?? []) as string[]) {
          value = await apple.placeDetails(placeId, countAppleCall);
          if (value) break;
        }
        if (details.size >= DETAILS_KEPT_MAX) details.clear();
        details.set(spot.id, { value, untilMs: now + DETAILS_KEPT_MS });
        found.set(spot.id, value);
      })));
    }
    return spotIds.flatMap((id) => {
      const value = found.get(id);
      return value ? [{ id, ...value }] : [];
    });
  });

  const voteSpot = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const spotId = requireId(data?.spotId);
    const vote = requireVote(data?.vote);
    const howl = cleanText(data?.howl, HOWL_MAX);
    const me = await member(uid);
    const voteId = spotVoteId(uid, spotId);
    await db.runTransaction(async (tx) => {
      const [spot, mine, quota] = await tx.getAll(db.doc(`spots/${spotId}`), db.doc(`spotVotes/${voteId}`), quotaRef(uid));
      if (!spot.exists) throw new HttpsError('not-found', 'That spot is gone.');
      if (mine.exists) throw new HttpsError('already-exists', 'You’ve already voted here. Edit your vote instead.');
      const howls = await howlsAfter(db, tx, spot, voteId, false, !!howl);
      spend(tx, quota, uid, 'spotVotes', SPOT_DAILY_LIMITS.votes);
      tx.set(mine.ref, {
        uid, spotId, vote, howl, edits: [], upvotes: 0, replyCount: 0, dogName: me.dogName, photoUrl: me.photoUrl, createdAtMs: Date.now(),
      });
      const cityKeys: string[] = spot.get('cityKeys') ?? [];
      tx.update(spot.ref, {
        ...tally({ wags: Number(spot.get('wags') ?? 0), growls: Number(spot.get('growls') ?? 0) }, null, vote),
        howls,
        ...(addsCity(cityKeys, me.cityKey) ? { cityKeys: [...cityKeys, me.cityKey] } : {}),
      });
    });
    return { voteId };
  });

  /** The howl stays as written; each change is added under it. A first comment on a wordless vote is the howl. */
  const editSpotVote = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const spotId = requireId(data?.spotId);
    const vote = requireVote(data?.vote);
    const text = cleanText(data?.text, HOWL_MAX);
    await member(uid);
    const voteId = spotVoteId(uid, spotId);
    await db.runTransaction(async (tx) => {
      const [spot, mine, quota] = await tx.getAll(db.doc(`spots/${spotId}`), db.doc(`spotVotes/${voteId}`), quotaRef(uid));
      if (!spot.exists || !mine.exists) throw new HttpsError('not-found', 'Vote first, then you can edit it.');
      const was = mine.get('vote') as Vote;
      if (!text && vote === was) throw new HttpsError('invalid-argument', 'Change your vote or add a comment.');
      const howl = String(mine.get('howl') ?? '');
      const edits: unknown[] = mine.get('edits') ?? [];
      if (text && howl && edits.length >= SPOT_MAX_EDITS) {
        throw new HttpsError('resource-exhausted', 'This vote has all the edits it can hold.');
      }
      const had = hasWords({ howl, edits });
      const howls = await howlsAfter(db, tx, spot, voteId, had, had || !!text);
      spend(tx, quota, uid, 'spotVotes', SPOT_DAILY_LIMITS.votes);
      tx.update(mine.ref, {
        vote,
        ...(!text ? {} : !had ? { howl: text } : { edits: [...edits, { text, vote, atMs: Date.now() }] }),
      });
      tx.update(spot.ref, { ...tally({ wags: Number(spot.get('wags') ?? 0), growls: Number(spot.get('growls') ?? 0) }, was, vote), howls });
    });
    return { voteId };
  });

  const deleteSpotVote = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    await removeSpotVote(db, spotVoteId(uid, requireId(data?.spotId)));
    return { ok: true };
  });

  /** A vote someone said something on; wordless votes can't be replied to, upvoted or disputed. */
  function requireHowl(vote: FirebaseFirestore.DocumentSnapshot) {
    if (!vote.exists || !hasWords(vote.data()!)) throw new HttpsError('not-found', HOWL_GONE);
  }

  /** Refused between members who blocked each other. The author never changes, so this needn't be in the transaction. */
  async function assertNotBlocked(uid: string, voteId: string) {
    const vote = await db.doc(`spotVotes/${voteId}`).get();
    requireHowl(vote);
    const author = vote.get('uid') as string;
    if (author !== uid && await isBlockedEitherWay(uid, author)) {
      throw new HttpsError('failed-precondition', 'You can’t interact with this howl.');
    }
  }

  const replyToHowl = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const voteId = requireId(data?.voteId);
    const text = cleanText(data?.text, REPLY_MAX);
    if (!text) throw new HttpsError('invalid-argument', 'Write a reply first.');
    const [me] = await Promise.all([member(uid), assertNotBlocked(uid, voteId)]);
    const ref = db.collection(`spotVotes/${voteId}/replies`).doc();
    await db.runTransaction(async (tx) => {
      const [vote, quota] = await tx.getAll(db.doc(`spotVotes/${voteId}`), quotaRef(uid));
      requireHowl(vote);
      spend(tx, quota, uid, 'spotReplies', SPOT_DAILY_LIMITS.replies);
      tx.set(ref, { uid, dogName: me.dogName, photoUrl: me.photoUrl, text, createdAtMs: Date.now() });
      tx.update(vote.ref, { replyCount: Number(vote.get('replyCount') ?? 0) + 1 });
    });
    return { replyId: ref.id };
  });

  const deleteHowlReply = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const voteId = requireId(data?.voteId);
    const replyId = requireId(data?.replyId);
    const reply = await db.doc(`spotVotes/${voteId}/replies/${replyId}`).get();
    if (reply.exists && reply.get('uid') !== uid) throw new HttpsError('permission-denied', 'Only its author can delete a reply.');
    await removeFromHowl(db, voteId, 'replies', replyId);
    return { ok: true };
  });

  const upvoteHowl = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const voteId = requireId(data?.voteId);
    if (typeof data?.on !== 'boolean') throw new HttpsError('invalid-argument', 'Invalid request.');
    // Taking one back is always allowed.
    if (!data.on) return { upvotes: await removeFromHowl(db, voteId, 'upvotes', uid) };
    await member(uid);
    await assertNotBlocked(uid, voteId);
    const upvotes = await db.runTransaction(async (tx) => {
      const [vote, mine, quota] = await tx.getAll(db.doc(`spotVotes/${voteId}`), db.doc(`spotVotes/${voteId}/upvotes/${uid}`), quotaRef(uid));
      requireHowl(vote);
      if (vote.get('uid') === uid) throw new HttpsError('failed-precondition', 'You can’t upvote your own howl.');
      const count = Number(vote.get('upvotes') ?? 0);
      if (mine.exists) return count;
      spend(tx, quota, uid, 'spotUpvotes', SPOT_DAILY_LIMITS.upvotes);
      tx.set(mine.ref, { uid, createdAtMs: Date.now() });
      tx.update(vote.ref, { upvotes: count + 1 });
      return count + 1;
    });
    return { upvotes };
  });

  /** A business's complaint about a howl. The howl stays up while the owner reviews it. */
  const disputeHowl = functions.runWith({ secrets: (deps.opsSecrets ?? []).map((s) => s.name) }).https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const voteId = requireId(data?.voteId);
    const form = {
      name: formField(data?.name, 'your name', 80),
      role: formField(data?.role, 'your role at the business', 80),
      email: formField(data?.email, 'a contact email', 200),
      reason: formField(data?.reason, 'a reason', 1000),
    };
    if (!EMAIL.test(form.email)) throw new HttpsError('invalid-argument', 'Check the email address.');
    const ref = db.collection('spotDisputes').doc();
    await db.runTransaction(async (tx) => {
      const [vote, quota] = await tx.getAll(db.doc(`spotVotes/${voteId}`), quotaRef(uid));
      requireHowl(vote);
      spend(tx, quota, uid, 'spotDisputes', SPOT_DAILY_LIMITS.disputes);
      tx.set(ref, { uid, voteId, spotId: vote.get('spotId'), ...form, status: 'open', createdAtMs: Date.now() });
    });
    // Ids only: what was written stays in Firestore, not in a chat tool.
    await sendOpsAlert(
      `GoDoggyDate howl dispute ${ref.id} on vote ${voteId}, filed by ${uid}. Read spotDisputes/${ref.id}, then: ` +
      `node scripts/spot-dispute.cjs ${ref.id} --remove text|all|none (dry run; add --apply).`,
    );
    return { disputeId: ref.id };
  });

  return { verifyPlace, linkBusinessSpot, suggestSpot, spotDetails, voteSpot, editSpotVote, deleteSpotVote, replyToHowl, deleteHowlReply, upvoteHowl, disputeHowl };
}
