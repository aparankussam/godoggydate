// firebase/functions/src/places.ts
// "Where we go": owners tag the vet, groomer, daycare, trainer or park they
// use. No reviews, no ratings: a tag is just "we go here".
//
//   placeTags/{uid}__{placeId}  one owner's tag. Owner-readable and
//                               owner-deletable only (firestore.rules); created
//                               here, after the content filter.
//   places/{placeId}            public count doc, written ONLY by
//                               onPlaceTagWritten and ONLY while at least
//                               PLACE_MIN_OWNERS distinct owners use the place,
//                               so a count can never point at a single dog.
//   newSpots/{placeId}          the same place while only 1 or 2 owners use it
//                               AND each of them tagged it with shareNew (a
//                               build that told them new places show to
//                               neighbors): name, category and city, never a
//                               count, owner, map link or time. Older builds
//                               never read it, and their tags never create one.
//   placeAsks/{uid}__{category} "Ask for a rec" record (once a day per category);
//                               the city feed can read it.

import * as functions from 'firebase-functions';
import { checkContent, CONTENT_FILTER_MESSAGE } from './contentFilter';
import {
  isPlaceCategory, PLACE_CATEGORIES, PLACE_MAX_TAGS_PER_OWNER, PLACE_MIN_OWNERS, PLACE_NAME_MAX,
  placeCityKey, placeIdFor,
} from './placeKeys';
import type { PlaceCategory } from './placeKeys';
import { hasContactDetails, postExpiresAtMs } from './cityFeedRules';
import { checkPostingGate } from './cityFeed';

const HttpsError = functions.https.HttpsError;
const ASK_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_ASK_RECIPIENTS = 50;
const MAX_ASK_DETAIL = 200;
// Map links: only the big map apps, so a place link can't point at spam.
const MAP_LINK = /^https:\/\/(maps\.apple\.com|maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)(\/|\?|$)/i;
// Contact details and links in a NAME are how a listing gets used for spam.
const CONTACT_PATTERN = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|me|app)\b|@|\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b/i;

export interface PlaceDeps {
  db: FirebaseFirestore.Firestore;
  sendPushToUser: (uid: string, payload: { title: string; body: string; data: Record<string, string> }) => Promise<void>;
  isBlockedEitherWay: (uidA: string, uidB: string) => Promise<boolean>;
}

// A number then a street word: someone's address, which a dog sitter listing must never be.
// shortcut: US-style addresses only; a private person's name still relies on reports.
const STREET_ADDRESS = /\b\d{1,6}\s+(?:[\w.'-]+\s+){0,4}(?:street|st|avenue|ave|road|rd|drive|lane|ln|boulevard|blvd|court|ct|apt)\b/i;

export function cleanPlaceName(value: unknown, category?: PlaceCategory): string {
  if (typeof value !== 'string') throw new HttpsError('invalid-argument', 'Enter the place’s name.');
  // eslint-disable-next-line no-control-regex
  const name = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) throw new HttpsError('invalid-argument', 'Enter the place’s name.');
  if (name.length > PLACE_NAME_MAX) throw new HttpsError('invalid-argument', `Keep the name to ${PLACE_NAME_MAX} characters.`);
  if (CONTACT_PATTERN.test(name)) throw new HttpsError('invalid-argument', 'Just the place’s name, without links or contact details.');
  if (category === 'sitter' && STREET_ADDRESS.test(name)) {
    throw new HttpsError('invalid-argument', 'Use the business’s name, not a home address.');
  }
  if (!checkContent(name).ok) throw new HttpsError('invalid-argument', CONTENT_FILTER_MESSAGE);
  return name;
}

/** The caller's city, from their public dog profile. */
async function callerPlace(db: PlaceDeps['db'], uid: string) {
  const dog = (await db.doc(`dogs/${uid}`).get()).data() ?? {};
  const city = typeof dog.city === 'string' ? dog.city.trim() : '';
  const state = typeof dog.state === 'string' ? dog.state.trim() : '';
  if (!city || !state) throw new HttpsError('failed-precondition', 'Add your city to your dog’s profile first.');
  const name = typeof dog.name === 'string' ? dog.name.trim() : '';
  return { city, state, name, cityKey: placeCityKey(city, state) };
}

function requireUid(context: functions.https.CallableContext): string {
  const uid = context.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  return uid;
}

export function makePlaceFunctions({ db, sendPushToUser, isBlockedEitherWay }: PlaceDeps) {
  const tagPlace = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const category = data?.category;
    if (!isPlaceCategory(category)) throw new HttpsError('invalid-argument', 'Pick a category.');
    const name = cleanPlaceName(data?.name, category);
    const mapUrl = typeof data?.mapUrl === 'string' ? data.mapUrl.trim() : '';
    if (mapUrl && (mapUrl.length > 300 || !MAP_LINK.test(mapUrl))) {
      throw new HttpsError('invalid-argument', 'Use a link from Apple Maps or Google Maps.');
    }
    const place = await callerPlace(db, uid);
    const placeId = placeIdFor(place.cityKey, category, name);
    const ref = db.doc(`placeTags/${uid}__${placeId}`);
    if (!(await ref.get()).exists) {
      const mine = await db.collection('placeTags').where('ownerId', '==', uid).count().get();
      if (mine.data().count >= PLACE_MAX_TAGS_PER_OWNER) {
        throw new HttpsError('resource-exhausted', 'You’ve tagged as many places as we allow. Remove one first.');
      }
    }
    // Builds before stage 5 promised tags stay private below 3 owners and don't
    // send shareNew, so their tags never surface a New spot.
    await ref.set({
      ownerId: uid, placeId, category, name, city: place.city, state: place.state, cityKey: place.cityKey,
      ...(mapUrl ? { mapUrl } : {}), ...(data?.shareNew === true ? { shareNew: true } : {}), createdAtMs: Date.now(),
    });
    return { placeId };
  });

  // Keeps the public count doc in step with the tags. Recounting (rather than
  // incrementing) makes it safe to run twice and to repair after any failure.
  const onPlaceTagWritten = functions.firestore.document('placeTags/{tagId}').onWrite(async (change) => {
    const placeId = (change.after.exists ? change.after : change.before).data()?.placeId;
    if (typeof placeId !== 'string') return;
    const tags = db.collection('placeTags').where('placeId', '==', placeId);
    const ref = db.doc(`places/${placeId}`);
    const spotRef = db.doc(`newSpots/${placeId}`);
    // One transaction reads the tags and writes both docs, so a place is never in
    // both collections, and never in neither while 3 or more owners use it.
    await db.runTransaction(async (tx) => {
      const count = (await tx.get(tags.count())).data().count;
      const few = count === 0 ? [] : (await tx.get(count < PLACE_MIN_OWNERS ? tags : tags.limit(1))).docs;
      const sample = few[0]?.data();
      if (!sample) {
        tx.delete(ref);
        tx.delete(spotRef);
        return;
      }
      const where = { category: sample.category, name: sample.name, city: sample.city, state: sample.state, cityKey: sample.cityKey };
      if (count >= PLACE_MIN_OWNERS) {
        tx.set(ref, { ...where, ...(sample.mapUrl ? { mapUrl: sample.mapUrl } : {}), ownerCount: count, updatedAtMs: Date.now() });
        tx.delete(spotRef);
        return;
      }
      tx.delete(ref);
      if (few.every((d) => d.get('shareNew') === true)) tx.set(spotRef, where);
      else tx.delete(spotRef);
    });
  });

  // Push to owners in the caller's city who tagged this category, AND post the
  // ask publicly to the city feed (Neighbarkhood) so neighbors who haven't
  // tagged that category yet — the ones most likely to have a recommendation
  // worth typing out — see it too. The asker learns only whether the private
  // push went out, never how many or who, so a quiet category can't be used
  // to unmask the one dog that tagged it; the public post carries no such risk.
  // An optional detail is filtered like a post and needs posting eligibility;
  // without it the ask has no account-age rule. Asks don't count toward the
  // live-post limit (fromAsk).
  const askPlaceRec = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const category = data?.category as PlaceCategory;
    if (!isPlaceCategory(category)) throw new HttpsError('invalid-argument', 'Pick a category.');
    const detail = typeof data?.detail === 'string' ? data.detail.replace(/\s+/g, ' ').trim() : '';
    if (detail.length > MAX_ASK_DETAIL) throw new HttpsError('invalid-argument', `Keep the detail to ${MAX_ASK_DETAIL} characters.`);
    if (detail) {
      if (hasContactDetails(detail)) {
        throw new HttpsError('invalid-argument', 'Leave links and contact details out. Neighbors can reach you through a Pack Day or a match.');
      }
      if (!checkContent(detail).ok) throw new HttpsError('invalid-argument', CONTENT_FILTER_MESSAGE);
      await checkPostingGate(db, uid);
    }
    const place = await callerPlace(db, uid);
    const noun = PLACE_CATEGORIES[category].noun;
    // One live request per category: neighbors can still answer the one that's up.
    const mine = await db.collection('cityPosts').where('authorUid', '==', uid).get();
    if (mine.docs.some((d) => d.get('fromAsk') === true && d.get('category') === category
      && Number(d.get('expiresAtMs')) > Date.now() && !d.get('closedAtMs'))) {
      throw new HttpsError('failed-precondition', `You already have a request for a ${noun} up. Neighbors can still answer it.`);
    }
    const askRef = db.doc(`placeAsks/${uid}__${category}`);
    const owners = await db.collection('placeTags')
      .where('cityKey', '==', place.cityKey).where('category', '==', category).limit(MAX_ASK_RECIPIENTS).get();
    const recipients = [...new Set(owners.docs.map((d) => d.data().ownerId as string))].filter((o) => o !== uid);
    // Claimed before sending, in one transaction, so parallel calls can't all push.
    await db.runTransaction(async (tx) => {
      const last = (await tx.get(askRef)).data()?.createdAtMs;
      if (typeof last === 'number' && Date.now() - last < ASK_COOLDOWN_MS) {
        throw new HttpsError('resource-exhausted', 'You already asked about this today. Neighbors need a little time to answer.');
      }
      tx.set(askRef, { askerUid: uid, category, city: place.city, state: place.state, cityKey: place.cityKey, createdAtMs: Date.now() });
    });
    // The post first, so the push can open it.
    const now = Date.now();
    const postRef = db.collection('cityPosts').doc();
    const canned = `Looking for a good ${noun} in ${place.city} — anyone have a rec?`;
    await postRef.set({
      authorUid: uid,
      authorDogName: place.name || 'A dog',
      city: place.city,
      state: place.state,
      template: 'recommend',
      text: detail ? `${canned} ${detail}` : canned,
      place: '',
      category,
      fromAsk: true,
      claimed: false,
      createdAtMs: now,
      activityAtMs: now,
      expiresAtMs: postExpiresAtMs('recommend', now),
    });
    await Promise.all(recipients.map(async (to) => {
      if (await isBlockedEitherWay(uid, to)) return;
      await sendPushToUser(to, {
        title: 'A neighbor could use a rec',
        body: `Someone in ${place.city} is looking for a ${noun}. Tap to tell them where you go.`,
        data: { type: 'cityPost', postId: postRef.id, link: `https://godoggydate.com/app/pack/post/${postRef.id}` },
      }).catch(() => undefined);
    }));
    return { asked: true, postId: postRef.id };
  });

  return { tagPlace, onPlaceTagWritten, askPlaceRec };
}
