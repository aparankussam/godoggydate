// firebase/functions/src/cityFeed.ts
// City feed: structured board posts (cityPosts/), their expiry cleanup and the
// once-a-day digest push. An ended post moves to cityPastPosts/, which only its
// author can read, for PAST_KEPT_MS. Clients read cityPosts/ directly (firestore.rules,
// live posts only) but never write it: posting goes through createCityPost so
// the content filter, template rules, per-member limit and the new-account
// check run on the server. One-tap answers (cityPosts/{id}/cityResponses/{uid})
// go through respondCityPost, which keeps the post's counts; text replies
// (cityPosts/{id}/cityReplies/) through replyCityPost and removeCityReply.
// Daily limits on both are counted in cityQuotas/{uid}_{day}. Pure rules live
// in ./cityFeedRules.ts (a copy of shared/cityFeed.ts). Pushes go through the global cap in ./notifyLimit.ts.
// Picks (pickCityPost) open a members-only cityChats/{chatId}; its messages go
// only through sendCityChat. The post keeps pickedAtMs and chatId, never who.

import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { checkContent, CONTENT_FILTER_MESSAGE } from './contentFilter';
import { isAppReviewId } from './appReview';
import { storagePhotoObjectPath, type PhotoUrlPolicy } from './photoUrl';
import {
  applyResponse,
  chatGate,
  chatOther,
  CITY_FEED_LIMITS,
  clockLabel,
  closeOutcome,
  countsTowardLimit,
  hasContactDetails,
  isPostShown,
  PAST_KEPT_MS,
  pastPostData,
  pickEnding,
  PHOTO_TEMPLATES,
  PICK_KINDS,
  POST_RESPONSES,
  POST_TEMPLATES,
  postEligibility,
  postExpiresAtMs,
  replyGate,
  responseGate,
  responseLine,
  shorten,
  toCityChat,
  validateChatMessage,
  validatePostFields,
  validateReply,
  walkDayTime,
  walkStartProblem,
  type CloseAction,
  type PostTemplate,
  type ResponseCounts,
  type ResponseKind,
} from './cityFeedRules';
import { deleteCityChat } from './cityChats';
import { deleteCityReply } from './cityReplies';
import type { PushKind } from './notifyLimit';
import { claimPushSlot, pushDayKey } from './notifyLimit';

const HttpsError = functions.https.HttpsError;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// 'cheer' is for closed posts, so POST_RESPONSES doesn't list it.
const RESPONSE_KINDS: ReadonlySet<unknown> = new Set(['cheer', ...Object.values(POST_RESPONSES).flat().map((r) => r.kind)]);
const MAX_FOLLOWERS_PUSHED = 50;
const UPDATE_ACTIONS: ReadonlySet<unknown> = new Set(['close', 'answered', 'all_clear', 'cancel', 'claim', 'gifted', 'sorted', 'reunited', 'delete']);
const isPostId = (id: string) => !!id && id.length <= 64 && !id.includes('/');
// Place ids are '<cityKey>__<category>__<slug>', built from [a-z0-9-_] only.
const isPlaceId = (id: string) => /^[a-z0-9_-]{1,300}$/.test(id);
const CONTACT_MESSAGE = 'Leave links and contact details out. Neighbors can reach you through a Pack Day or a match.';

export interface CityFeedDeps {
  db: FirebaseFirestore.Firestore;
  sendLimitedPush: (
    uid: string,
    payload: { title: string; body: string; data: Record<string, string> },
    kind: PushKind,
  ) => Promise<boolean>;
  /** Which Storage URLs count as this project's (post photos). */
  photoUrlPolicy: () => PhotoUrlPolicy;
  /** Where post photos live, so they go with their post. */
  bucket: PhotoBucket;
}

export type PhotoBucket = {
  file(path: string): {
    delete(opts?: { ignoreNotFound?: boolean }): Promise<unknown>;
    copy(destination: string): Promise<unknown>;
    exists(): Promise<[boolean]>;
    setMetadata(metadata: { metadata: Record<string, null> }): Promise<unknown>;
  };
};

/** Copies a reported post's photo to reportEvidence/{postId}/ (no client may
 *  read it: storage.rules has no rule there), so deleting the post doesn't
 *  destroy the evidence. One copy per post photo, without the download token that
 *  would let its old link work. Returns the copy's path, or null when there is no photo. */
export async function keepPostPhotoEvidence(
  bucket: PhotoBucket, post: FirebaseFirestore.DocumentData | undefined, postId: string,
): Promise<string | null> {
  const path = post?.photoPath;
  if (typeof path !== 'string' || !path.startsWith('cityPosts/') || !postId || postId.includes('/')) return null;
  // Keyed by post, not path: a path freed by a deleted post can be uploaded to again.
  const evidencePath = `reportEvidence/${postId}/${path.split('/').pop()}`;
  const copy = bucket.file(evidencePath);
  if (!(await copy.exists())[0]) await bucket.file(path).copy(evidencePath);
  // Outside the check, so a later report finishes a copy whose token removal failed.
  await copy.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
  return evidencePath;
}

export function isCompleteDog(dog: FirebaseFirestore.DocumentData | undefined): boolean {
  if (!dog) return false;
  const filled = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
  const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const hasCoords = typeof dog.lat === 'number' && typeof dog.lng === 'number';
  return (
    count(dog.photos) >= 3 && filled(dog.name) && filled(dog.breed) && filled(dog.age) && filled(dog.sex) &&
    filled(dog.size) && typeof dog.energyLevel === 'number' &&
    (count(dog.temperament) >= 1 || count(dog.playStyles) >= 1) &&
    (hasCoords || (filled(dog.city) && filled(dog.state)) || filled(dog.location))
  );
}

function dogName(dog: FirebaseFirestore.DocumentData | undefined): string {
  return ((dog?.name as string | undefined) ?? 'A dog').trim() || 'A dog';
}

function assertCleanText(value: string): void {
  if (hasContactDetails(value)) throw new HttpsError('invalid-argument', CONTACT_MESSAGE);
  if (!checkContent(value).ok) throw new HttpsError('invalid-argument', CONTENT_FILTER_MESSAGE);
}

/** True if this member checked in at any Pack Day. Check-ins live at
 *  packDays/{eventId}/checkins/{uid}; if that feature isn't deployed the
 *  lookup finds nothing and the account-age rule alone applies. */
async function attendedPackDay(db: FirebaseFirestore.Firestore, uid: string): Promise<boolean> {
  try {
    const mine = await db.collection('packDays').where('attendeeUids', 'array-contains', uid).limit(20).get();
    for (const d of mine.docs) {
      if ((await d.ref.collection('checkins').doc(uid).get()).exists) return true;
    }
  } catch (error) {
    console.warn('cityFeed: check-in lookup failed', { uid, error });
  }
  return false;
}

/** The posting rule (complete profile with a city, and account age or a Pack Day
 *  check-in). Throws failed-precondition with the postEligibility message. */
export async function checkPostingGate(
  db: FirebaseFirestore.Firestore, uid: string,
): Promise<{ dog: FirebaseFirestore.DocumentData; city: string }> {
  const dog = (await db.doc(`dogs/${uid}`).get()).data();
  const city = ((dog?.city as string | undefined) ?? '').trim();
  const authUser = await admin.auth().getUser(uid);
  const accountAgeMs = Date.now() - new Date(authUser.metadata.creationTime).getTime();
  const complete = isCompleteDog(dog) && !!city;
  // Only look up check-ins when they could change the answer.
  const needsCheckin = complete && accountAgeMs < CITY_FEED_LIMITS.minAccountAgeDays * DAY_MS;
  const gate = postEligibility({
    profileComplete: complete,
    // The App Review account is new on every review but can only post in its own demo town (./appReview.ts).
    accountAgeMs: isAppReviewId(uid) ? Number.MAX_SAFE_INTEGER : accountAgeMs,
    attendedPackDay: needsCheckin ? await attendedPackDay(db, uid) : false,
  });
  if (!gate.ok) throw new HttpsError('failed-precondition', gate.message);
  return { dog: dog ?? {}, city };
}

/** True when the post's last push of this sort is old enough to send another. */
const pushDue = (lastMs: unknown, nowMs: number) => nowMs - Number(lastMs ?? 0) >= CITY_FEED_LIMITS.postPushGapMs;

export function makeCityFeedFunctions({ db, sendLimitedPush, photoUrlPolicy, bucket }: CityFeedDeps) {
  /** Removes a post's photo from Storage; a failure is only logged. */
  async function deletePostPhoto(post: FirebaseFirestore.DocumentData | undefined) {
    const path = post?.photoPath;
    if (typeof path !== 'string' || !path.startsWith('cityPosts/')) return;
    await bucket.file(path).delete({ ignoreNotFound: true })
      .catch((error) => console.warn('cityFeed: photo delete failed', { path, error }));
  }

  const createCityPost = functions.https.onCall(async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to post.');
    const fields = validatePostFields(data ?? {});
    if (!fields.ok) throw new HttpsError('invalid-argument', fields.message);
    const { template, text, place, category, startsAtMs, localDate, localTime, swap } = fields.value;
    if (startsAtMs) {
      const problem = walkStartProblem(startsAtMs, Date.now());
      if (problem) throw new HttpsError('invalid-argument', problem);
    }
    for (const value of [text, place]) if (value) assertCleanText(value);
    // A photo must be this project's Storage object in the caller's own folder.
    const photoUrl = typeof data?.photoUrl === 'string' && data.photoUrl ? data.photoUrl : '';
    let photoPath = '';
    if (photoUrl) {
      if (!PHOTO_TEMPLATES.includes(template)) {
        throw new HttpsError('invalid-argument', 'Photos go on Up for Grabs and Found a Dog only.');
      }
      photoPath = storagePhotoObjectPath(photoUrl, photoUrlPolicy()) ?? '';
      if (!photoPath.startsWith(`cityPosts/${uid}/`) || photoPath.includes('..')) {
        throw new HttpsError('invalid-argument', 'That photo didn’t upload properly. Try adding it again.');
      }
    }

    const { dog, city } = await checkPostingGate(db, uid);
    // One post per photo: deleting either post would delete the other's photo.
    const photoTaken = async (name: string) => !(await db.collection(name).where('photoPath', '==', photoPath).limit(1).get()).empty;
    if (photoPath && (await photoTaken('cityPosts') || await photoTaken('cityPastPosts'))) {
      throw new HttpsError('invalid-argument', 'That photo is already on another post. Add it again to use it here.');
    }

    const now = Date.now();
    const live = await db.collection('cityPosts').where('authorUid', '==', uid).get();
    if (live.docs.filter((d) => (d.data().expiresAtMs as number) > now && countsTowardLimit(d.data())).length
      >= CITY_FEED_LIMITS.maxLivePerAuthor) {
      throw new HttpsError('resource-exhausted', `You have ${CITY_FEED_LIMITS.maxLivePerAuthor} live posts. Close one to post again.`);
    }

    const ref = db.collection('cityPosts').doc();
    await ref.set({
      authorUid: uid,
      authorDogName: dogName(dog),
      city,
      state: ((dog?.state as string | undefined) ?? '').trim(),
      template,
      // A walk without a note gets its day and time as text, which older builds show.
      text: text || (localDate && localTime ? walkDayTime(localDate, localTime) : ''),
      place,
      ...(category ? { category } : {}),
      ...(startsAtMs ? { startsAtMs, localDate, localTime } : {}),
      ...(swap ? { swap } : {}),
      ...(photoPath ? { photoUrl, photoPath } : {}),
      claimed: false,
      createdAtMs: now,
      activityAtMs: now,
      expiresAtMs: postExpiresAtMs(template, now, startsAtMs),
    });
    // "Found a Dog" meets "Lost dog": every owner with an open alert in this city
    // hears about it straight away, so the two sides of a reunion find each other.
    if (template === 'found_dog' && city) {
      try {
        const open = await db.collection('lostAlerts').where('city', '==', city).where('status', '==', 'active').limit(20).get();
        const blocked = await blockedSet(uid);
        const owners = [...new Set(open.docs.map((d) => d.get('ownerId'))
          .filter((o): o is string => typeof o === 'string' && o !== uid && !blocked.has(o)))];
        // These pushes skip the daily cap, so each author gets only DAILY_PUSH_CAP
        // alerting posts a day, counted apart from the posts: deleting one gives
        // nothing back.
        if (owners.length === 0 || !(await claimPushSlot(db, `foundDog_${uid}`, 'social', now))) return { postId: ref.id };
        await Promise.all(owners.map((owner) => sendLimitedPush(owner, {
          title: `🔎 A neighbor found a dog near ${place || city}`,
          body: 'Could it be yours? Open Neighbarkhood to see the post.',
          data: { type: 'cityPost', postId: ref.id, link: `https://godoggydate.com/app/pack/post/${ref.id}` },
        }, 'urgent').catch(() => false)));
      } catch (err) {
        console.warn('found dog: could not notify lost-dog owners', err); // the post itself stands
      }
    }
    return { postId: ref.id };
  });

  /** The author ends their own post. 'delete' removes it; every other action
   *  closes it with an outcome and expires it, so older builds hide it. 'claim'
   *  is what those builds send. */
  const updateCityPost = functions.https.onCall(async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const postId = typeof data?.postId === 'string' ? data.postId : '';
    if (!isPostId(postId) || !UPDATE_ACTIONS.has(data?.action)) {
      throw new HttpsError('invalid-argument', 'Invalid request.');
    }
    const action = data.action as CloseAction | 'delete';
    // The pick the caller's screen shows. Older builds send none.
    const expectedChatId = typeof data.chatId === 'string' ? data.chatId : '';
    const ref = db.doc(`cityPosts/${postId}`);
    const pastRef = db.doc(`cityPastPosts/${postId}`);
    const [snap, past] = await Promise.all([ref.get(), pastRef.get()]);
    const author = (snap.data() ?? past.data())?.authorUid;
    if (author !== undefined && author !== uid) throw new HttpsError('permission-denied', 'Only the author can change this post.');
    if (action === 'delete') {
      // Closing first stops an answer, reply or pick landing mid-delete and being orphaned.
      if (snap.exists) {
        await ref.update({ claimed: true, expiresAtMs: Date.now() })
          .catch(() => undefined); // already deleted: carry on
      }
      // Chats before the post, and even when the post is already gone, so a
      // retry after a partial delete still cleans up. Only the poster's own chats.
      const chats = await db.collection('cityChats').where('postId', '==', postId).get();
      await Promise.all(chats.docs.filter((d) => d.get('posterUid') === uid).map((d) => deleteCityChat(db, d.id)));
      if (snap.exists) {
        await deletePostPhoto(snap.data());
        await db.recursiveDelete(ref);
      }
      // After the source, so a move running meanwhile finds nothing left to keep.
      await deletePostPhoto(past.data());
      await db.recursiveDelete(pastRef);
      return { ok: true };
    }
    if (!snap.exists) return { ok: true };
    const outcome = closeOutcome(snap.data()?.template, action);
    if (!outcome) throw new HttpsError('invalid-argument', 'That doesn’t fit this post.');
    const closed = await db.runTransaction(async (tx) => {
      const post = (await tx.get(ref)).data();
      const chat = typeof post?.chatId === 'string' && post.chatId ? await tx.get(db.doc(`cityChats/${post.chatId}`)) : null;
      if (!post || post.closedAtMs) return null; // the first ending stands
      const now = Date.now();
      if (post.expiresAtMs <= now) throw new HttpsError('failed-precondition', 'This post has already ended.');
      const liveChat = chat?.exists && !chat.get('endedAtMs') ? chat : null;
      if (outcome === pickEnding(post.template)) {
        // A stale screen must not gift to whoever was picked since.
        if (expectedChatId && expectedChatId !== post.chatId) {
          throw new HttpsError('failed-precondition', 'Your pick has changed. Open the post to see who’s picked now.');
        }
        if (!liveChat) throw new HttpsError('failed-precondition', 'Pick someone first.');
      }
      // Every ending turns the chat read-only, 'claim' from older builds too.
      if (liveChat) tx.update(liveChat.ref, { endedAtMs: now, endedReason: 'closed' });
      tx.update(ref, {
        claimed: true, closedAtMs: now, outcome, expiresAtMs: now, activityAtMs: now,
        ...(outcome === 'gifted' && liveChat
          ? { giftedTo: { uid: liveChat.get('pickedUid'), dogName: liveChat.get('pickedDogName') } } : {}),
      });
      return post;
    });
    if (closed && outcome === 'cancelled') {
      await tellWalkCancelled(postId, closed)
        .catch((error) => console.warn('cityFeed: cancel push failed', { postId, error })); // the walk is cancelled
    }
    return { ok: true };
  });

  /** A member's one answer to a post: a kind sets or replaces it, null removes
   *  it (always allowed, so no gate). */
  const respondCityPost = functions.https.onCall(async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const postId = typeof data?.postId === 'string' ? data.postId : '';
    if (!isPostId(postId) || (data?.kind !== null && !RESPONSE_KINDS.has(data?.kind))) {
      throw new HttpsError('invalid-argument', 'Invalid request.');
    }
    const kind = data.kind as ResponseKind | null;
    const [dog, blocked] = kind
      ? await Promise.all([db.doc(`dogs/${uid}`).get(), blockedSet(uid)])
      : [undefined, new Set<string>()];
    const postRef = db.doc(`cityPosts/${postId}`);
    const answerRef = postRef.collection('cityResponses').doc(uid);
    const now = Date.now();
    const quota = quotaFor(uid, now);
    const done = await db.runTransaction(async (tx) => {
      const [postSnap, answerSnap, quotaSnap] = await tx.getAll(postRef, answerRef, quota.ref);
      const post = postSnap.data();
      if (!post) throw new HttpsError('not-found', 'That post is gone.');
      const counts = (post.responseCounts ?? {}) as ResponseCounts;
      const previous = (answerSnap.get('kind') ?? null) as ResponseKind | null;
      let visibility;
      if (kind) {
        const gate = responseGate({
          template: post.template,
          kind,
          authorUid: post.authorUid,
          uid,
          expiresAtMs: post.expiresAtMs,
          closedAtMs: Number(post.closedAtMs ?? 0),
          claimed: post.claimed === true,
          pickedAtMs: Number(post.pickedAtMs ?? 0),
          nowMs: now,
          profileComplete: isCompleteDog(dog?.data()),
          blocked: blocked.has(post.authorUid),
        });
        if (!gate.ok) throw new HttpsError('failed-precondition', gate.message);
        visibility = gate.visibility;
      }
      if (previous === kind) return { counts };
      const next = applyResponse(counts, previous, kind);
      if (!kind) {
        tx.delete(answerRef);
        tx.update(postRef, { responseCounts: next });
        return { counts: next };
      }
      const used = Number(quotaSnap.get('answers') ?? 0);
      if (used >= CITY_FEED_LIMITS.maxAnswersPerDay) {
        throw new HttpsError('resource-exhausted', 'You’ve answered a lot today. Try again tomorrow.');
      }
      // 'mine' has its own, more urgent push; a cheer sends none.
      const pushPoster = kind !== 'cheer' && kind !== 'mine' && pushDue(post.pushedAtMs, now);
      tx.set(answerRef, { uid, kind, visibility, postId, postAuthorUid: post.authorUid, createdAtMs: now });
      tx.set(quota.ref, { uid, day: quota.day, answers: used + 1 }, { merge: true });
      tx.update(postRef, { responseCounts: next, answeredAtMs: now, ...(pushPoster ? { pushedAtMs: now } : {}) });
      const label = POST_RESPONSES[post.template as PostTemplate]?.find((r) => r.kind === kind)?.label;
      return { counts: next, notify: { authorUid: post.authorUid as string, pushPoster, label, visibility } };
    });
    if (done.notify) {
      const { authorUid, pushPoster, label, visibility } = done.notify;
      // An answer nobody may see stays nameless in the push too.
      const name = visibility === 'none' ? 'A neighbor' : dogName(dog?.data());
      try {
        if (pushPoster) {
          await pushPost(authorUid, postId, 'New answer on your post', `${name}: ${label}`, 'direct');
        } else if (kind === 'mine' && await claimPushSlot(db, `mine_${postId}_${uid}`, 'social', now)) {
          await pushPost(authorUid, postId, 'Someone may know this dog', `${name} says the dog you found might be theirs.`, 'direct');
        }
      } catch (error) {
        console.warn('cityFeed: answer push failed', { postId, error }); // the answer stands
      }
    }
    return { counts: done.counts };
  });

  /** A text reply, public to the city. Bumps the post and tells its poster and
   *  followers, each at most once per postPushGapMs. */
  const replyCityPost = functions.https.onCall(async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const postId = typeof data?.postId === 'string' ? data.postId : '';
    if (!isPostId(postId)) throw new HttpsError('invalid-argument', 'Invalid request.');
    const postRef = db.doc(`cityPosts/${postId}`);
    // "We go to [place]": one of the member's own tags, named publicly on a
    // Sniff Spots request. The name passed the filters when it was tagged.
    const placeId = data?.placeId === undefined || data?.placeId === null ? '' : data.placeId;
    let text: string;
    if (placeId !== '') {
      if (typeof placeId !== 'string' || !isPlaceId(placeId)) throw new HttpsError('invalid-argument', 'Invalid request.');
      const [postSnap, tagSnap] = await Promise.all([postRef.get(), db.doc(`placeTags/${uid}__${placeId}`).get()]);
      const post = postSnap.data();
      if (!post) throw new HttpsError('not-found', 'That post is gone.');
      if (post.template !== 'recommend') throw new HttpsError('invalid-argument', 'That answer doesn’t fit this post.');
      const tag = tagSnap.data();
      if (!tag || tag.ownerId !== uid) throw new HttpsError('failed-precondition', 'Add that spot first, then answer.');
      if (post.category && tag.category !== post.category) {
        throw new HttpsError('invalid-argument', 'That spot isn’t the kind they asked for.');
      }
      text = `We go to ${String(tag.name ?? '').trim()}`;
    } else {
      const checked = validateReply(data?.text);
      if (!checked.ok) throw new HttpsError('invalid-argument', checked.message);
      text = checked.value;
      assertCleanText(text);
    }

    // One round trip for all three: the post is read here only for its followers.
    const [dog, blocked, followSnap] = await Promise.all([
      db.doc(`dogs/${uid}`).get(),
      blockedSet(uid),
      postRef.get().catch((error) => { console.warn('cityFeed: follower lookup failed', { postId, error }); return null; }),
    ]);
    const name = dogName(dog.data());
    const replyRef = postRef.collection('cityReplies').doc();
    const now = Date.now();
    const quota = quotaFor(uid, now);
    // Known before the transaction, so an empty audience doesn't use up the hour's follower push.
    let followers: string[] = [];
    try {
      if (followSnap && pushDue(followSnap.get('followersPushedAtMs'), now)) followers = await followersOf(followSnap, uid, blocked);
    } catch (error) {
      console.warn('cityFeed: follower lookup failed', { postId, error });
    }
    const claimed = await db.runTransaction(async (tx) => {
      const [postSnap, quotaSnap] = await tx.getAll(postRef, quota.ref);
      const post = postSnap.data();
      if (!post) throw new HttpsError('not-found', 'That post is gone.');
      const gate = replyGate({
        expiresAtMs: post.expiresAtMs,
        closedAtMs: Number(post.closedAtMs ?? 0),
        claimed: post.claimed === true,
        nowMs: now,
        profileComplete: isCompleteDog(dog.data()),
        blocked: blocked.has(post.authorUid),
      });
      if (!gate.ok) throw new HttpsError('failed-precondition', gate.message);
      const used = Number(quotaSnap.get('replies') ?? 0);
      if (used >= CITY_FEED_LIMITS.maxRepliesPerDay) {
        throw new HttpsError('resource-exhausted', `You’ve sent ${CITY_FEED_LIMITS.maxRepliesPerDay} replies today. Try again tomorrow.`);
      }
      const pushPoster = uid !== post.authorUid && pushDue(post.pushedAtMs, now);
      // The poster's own replies reach followers too ("running late").
      const pushFollowers = followers.length > 0 && pushDue(post.followersPushedAtMs, now);
      const reply = { uid, dogName: name, text, createdAtMs: now };
      tx.set(replyRef, { ...reply, postId, ...(placeId ? { placeId } : {}) });
      tx.set(quota.ref, { uid, day: quota.day, replies: used + 1 }, { merge: true });
      tx.update(postRef, {
        replyCount: FieldValue.increment(1),
        lastReply: { id: replyRef.id, ...reply },
        activityAtMs: now,
        ...(pushPoster ? { pushedAtMs: now } : {}),
        ...(pushFollowers ? { followersPushedAtMs: now } : {}),
      });
      return { authorUid: post.authorUid as string, pushPoster, pushFollowers };
    });

    const body = `${name}: ${shorten(text, 100)}`;
    const failed = (to: string) => (error: unknown) => console.warn('cityFeed: reply push failed', { postId, uid: to, error }); // the reply stands
    if (claimed.pushPoster) {
      await pushPost(claimed.authorUid, postId, 'New reply on your post', body, 'direct').catch(failed(claimed.authorUid));
    }
    if (claimed.pushFollowers) {
      await Promise.all(followers.map((f) => pushPost(f, postId, 'New reply on a post you follow', body, 'social').catch(failed(f))));
    }
    return { replyId: replyRef.id };
  });

  /** The poster picks one member who asked. Opens a private chat (or returns
   *  the open one with that member) and ends any earlier chat on the post. */
  const pickCityPost = functions.https.onCall(async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const postId = typeof data?.postId === 'string' ? data.postId : '';
    const target = typeof data?.uid === 'string' ? data.uid : '';
    if (!isPostId(postId) || !isPostId(target)) throw new HttpsError('invalid-argument', 'Invalid request.');
    if (target === uid) throw new HttpsError('invalid-argument', 'Pick someone else.');
    const [targetDog, blocked] = await Promise.all([db.doc(`dogs/${target}`).get(), blockedPair(uid, target)]);
    const postRef = db.doc(`cityPosts/${postId}`);
    const answerRef = postRef.collection('cityResponses').doc(target);
    const quota = quotaFor(uid, Date.now());
    const picked = await db.runTransaction(async (tx) => {
      const [postSnap, answerSnap, quotaSnap] = await tx.getAll(postRef, answerRef, quota.ref);
      const post = postSnap.data();
      if (!post) throw new HttpsError('not-found', 'That post is gone.');
      const current = typeof post.chatId === 'string' && post.chatId ? await tx.get(db.doc(`cityChats/${post.chatId}`)) : null;
      const earlier = await tx.get(db.collection('cityChats').where('postId', '==', postId));
      if (post.authorUid !== uid) throw new HttpsError('permission-denied', 'Only the poster can pick.');
      const kind = PICK_KINDS[post.template as PostTemplate];
      if (!kind) throw new HttpsError('invalid-argument', 'This post doesn’t take a pick.');
      const now = Date.now();
      if (post.closedAtMs || post.claimed === true || post.expiresAtMs <= now) {
        throw new HttpsError('failed-precondition', 'This post has ended.');
      }
      if (blocked) throw new HttpsError('failed-precondition', 'You can’t pick this member.');
      if (answerSnap.get('kind') !== kind) throw new HttpsError('failed-precondition', 'That neighbor isn’t asking anymore.');
      if (current?.exists && current.get('pickedUid') === target && !current.get('endedAtMs')) {
        return { chatId: current.id, post: null }; // a double tap: same chat, no second push
      }
      const used = Number(quotaSnap.get('picks') ?? 0);
      if (used >= CITY_FEED_LIMITS.maxPicksPerDay) {
        throw new HttpsError('resource-exhausted', 'You’ve picked a lot today. Try again tomorrow.');
      }
      // Picking someone back gets them a new chat but no second push.
      const pickedBefore = earlier.docs.some((d) => d.get('pickedUid') === target);
      const chatRef = db.collection('cityChats').doc();
      tx.set(chatRef, {
        postId,
        template: post.template,
        postText: shorten(String(post.text ?? ''), 120),
        posterUid: uid,
        posterDogName: String(post.authorDogName || 'A dog'),
        pickedUid: target,
        pickedDogName: dogName(targetDog.data()),
        memberUids: [uid, target],
        pickedAtMs: now,
        expiresAtMs: now + CITY_FEED_LIMITS.chatLifeMs,
        postExpiresAtMs: post.expiresAtMs,
        endedAtMs: 0,
        pushedAtMs: {},
      });
      if (current?.exists && !current.get('endedAtMs')) tx.update(current.ref, { endedAtMs: now, endedReason: 'repicked' });
      tx.update(postRef, { pickedAtMs: now, chatId: chatRef.id });
      tx.set(quota.ref, { uid, day: quota.day, picks: used + 1 }, { merge: true });
      return { chatId: chatRef.id, post: pickedBefore ? null : post };
    });
    if (picked.post) {
      const label = POST_TEMPLATES[picked.post.template as PostTemplate].label;
      await pushChat(target, picked.chatId, 'You’ve been picked',
        `${picked.post.authorDogName}’s human picked you for their ${label} post. Say hi in your private chat. You can also open godoggydate.com.`)
        .catch((error) => console.warn('cityFeed: pick push failed', { postId, error })); // the pick stands
    }
    return { chatId: picked.chatId };
  });

  /** A message in a private chat, filtered like posts. Pushes the other member
   *  at most once per chatPushGapMs. */
  const sendCityChat = functions.https.onCall(async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const chatId = typeof data?.chatId === 'string' ? data.chatId : '';
    if (!isPostId(chatId)) throw new HttpsError('invalid-argument', 'Invalid request.');
    const checked = validateChatMessage(data?.text);
    if (!checked.ok) throw new HttpsError('invalid-argument', checked.message);
    const text = checked.value;
    assertCleanText(text);

    const chatRef = db.doc(`cityChats/${chatId}`);
    const first = await chatRef.get();
    if (!first.exists) throw new HttpsError('not-found', 'That chat is gone.');
    // Members never change, so the other member is known before the transaction.
    const other = chatOther(toCityChat(chatId, first.data() ?? {}), uid).uid;
    const [dog, blocked] = await Promise.all([db.doc(`dogs/${uid}`).get(), blockedPair(uid, other)]);
    const name = dogName(dog.data());
    const messageRef = chatRef.collection('messages').doc();
    const now = Date.now();
    const quota = quotaFor(uid, now);
    const push = await db.runTransaction(async (tx) => {
      const [chatSnap, quotaSnap] = await tx.getAll(chatRef, quota.ref);
      const raw = chatSnap.data();
      if (!raw) throw new HttpsError('not-found', 'That chat is gone.');
      const chat = toCityChat(chatId, raw);
      const gate = chatGate({ chat, uid, nowMs: now, blocked });
      if (!gate.ok) {
        throw new HttpsError(chat.memberUids.includes(uid) ? 'failed-precondition' : 'permission-denied', gate.message);
      }
      const used = Number(quotaSnap.get('chats') ?? 0);
      if (used >= CITY_FEED_LIMITS.maxChatMessagesPerDay) {
        throw new HttpsError('resource-exhausted', 'You’ve sent a lot of messages today. Try again tomorrow.');
      }
      const pushedAt = Number((raw.pushedAtMs as Record<string, unknown> | undefined)?.[other] ?? 0);
      const due = now - pushedAt >= CITY_FEED_LIMITS.chatPushGapMs;
      const message = { uid, dogName: name, text, createdAtMs: now };
      tx.set(messageRef, message);
      tx.set(quota.ref, { uid, day: quota.day, chats: used + 1 }, { merge: true });
      tx.update(chatRef, { lastMessage: { id: messageRef.id, ...message }, ...(due ? { [`pushedAtMs.${other}`]: now } : {}) });
      return due;
    });
    if (push) {
      await pushChat(other, chatId, 'New message', `${name}: ${shorten(text, 100)}`)
        .catch((error) => console.warn('cityFeed: chat push failed', { chatId, error })); // the message stands
    }
    return { messageId: messageRef.id };
  });

  /** The poster takes a reply off their post. */
  const removeCityReply = functions.https.onCall(async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const postId = typeof data?.postId === 'string' ? data.postId : '';
    const replyId = typeof data?.replyId === 'string' ? data.replyId : '';
    if (!isPostId(postId) || !isPostId(replyId)) throw new HttpsError('invalid-argument', 'Invalid request.');
    const snap = await db.doc(`cityPosts/${postId}`).get();
    if (!snap.exists) return { ok: true };
    if (snap.data()?.authorUid !== uid) throw new HttpsError('permission-denied', 'Only the poster can remove replies.');
    await deleteCityReply(db, snap.ref, replyId);
    return { ok: true };
  });

  /** Keeps an ended post and its replies where only its author can read them,
   *  without the meeting place or walk time. The answers are not kept (the post's
   *  counts are). The move is one transaction, so a delete running meanwhile
   *  finds each document in one place or the other, never copied behind it. */
  async function moveToPast(ref: FirebaseFirestore.DocumentReference) {
    const pastRef = db.doc(`cityPastPosts/${ref.id}`);
    // First, so stopping here can't orphan them under a post that has moved.
    await db.recursiveDelete(ref.collection('cityResponses'));
    await db.runTransaction(async (tx) => {
      const post = (await tx.get(ref)).data();
      if (!post) return; // its author deleted it
      // shortcut: keeps the newest 240 replies, to stay within a transaction's writes; batch the move if a post ever gets that busy.
      const replies = await tx.get(ref.collection('cityReplies').orderBy('createdAtMs', 'desc').limit(240));
      tx.set(pastRef, pastPostData(post));
      replies.docs.forEach((r) => {
        tx.set(pastRef.collection('cityReplies').doc(r.id), r.data());
        tx.delete(r.ref);
      });
      tx.delete(ref);
    });
    await db.recursiveDelete(ref); // anything past the cap
  }

  // Hourly: move posts neighbors no longer see to the author's Past (queries
  // already hide them from the moment they expire), delete Past posts after 30
  // days and push counters and reply quotas older than two days, and remind
  // authors of Up for Grabs and Sitter Swap posts ending in a day.
  const cleanupCityFeed = functions.pubsub.schedule('every 60 minutes').onRun(async () => {
    const now = Date.now();
    for (const name of ['pushCounters', 'cityQuotas']) {
      const stale = await db.collection(name).where('day', '<', pushDayKey(now - 2 * DAY_MS)).limit(400).get();
      const batch = db.batch();
      stale.docs.forEach((d) => batch.delete(d.ref));
      if (stale.size > 0) await batch.commit();
    }
    const keptSince = now - PAST_KEPT_MS;
    const remove = async (d: FirebaseFirestore.QueryDocumentSnapshot) => {
      await deletePostPhoto(d.data());
      await db.recursiveDelete(d.ref); // takes the answers and replies too
    };
    // Oldest first, so closed posts still on show can't crowd out the rest.
    const ended = await db.collection('cityPosts').where('expiresAtMs', '<', now).limit(400).get();
    await Promise.all(ended.docs.map(async (d) => {
      const post = d.data() as { expiresAtMs: number; closedAtMs?: number };
      if (isPostShown(post, now)) return;
      await (post.expiresAtMs < keptSince ? remove(d) : moveToPast(d.ref))
        .catch((error) => console.warn('cityFeed: post cleanup failed', { postId: d.id, error }));
    }));
    const forgotten = await db.collection('cityPastPosts').where('expiresAtMs', '<', keptSince).limit(400).get();
    await Promise.all(forgotten.docs.map((d) => remove(d)
      .catch((error) => console.warn('cityFeed: past post delete failed', { postId: d.id, error }))));
    // Private chats go 7 days after the pick, read-only or not.
    const oldChats = await db.collection('cityChats').where('expiresAtMs', '<', now).limit(400).get();
    await Promise.all(oldChats.docs.map((d) => deleteCityChat(db, d.id)
      .catch((error) => console.warn('cityFeed: chat cleanup failed', { chatId: d.id, error }))));

    const ending = await db.collection('cityPosts')
      .where('expiresAtMs', '>', now + 22 * HOUR_MS).where('expiresAtMs', '<=', now + 24 * HOUR_MS).get();
    for (const d of ending.docs) {
      const post = d.data();
      if ((post.template !== 'free_lend' && post.template !== 'sitter_swap') || post.closedAtMs || post.endingPushedAtMs) continue;
      try {
        await d.ref.update({ endingPushedAtMs: now });
        const label = POST_TEMPLATES[post.template as PostTemplate].label;
        await pushPost(post.authorUid, d.id, 'Your post ends tomorrow',
          `Is your ${label} post sorted? Close it, or let it run.`, 'social');
      } catch (error) {
        console.warn('cityFeed: ending push failed', { postId: d.id, error });
      }
    }

    // shortcut: fills posts made before stage 3; delete 14 days after release.
    const live = await db.collection('cityPosts').where('expiresAtMs', '>', now).get();
    const unfilled = live.docs.filter((d) => d.get('activityAtMs') === undefined && d.get('createdAtMs') !== undefined);
    await Promise.all(unfilled.map((d) =>
      d.ref.update({ activityAtMs: d.get('createdAtMs') })
        .catch((error) => console.warn('cityFeed: activity backfill failed', { postId: d.id, error }))));
  });

  // Every 10 minutes: an hour before a walk starts, remind the poster and
  // everyone in, once. Walks posted within the hour of their start get none.
  const remindCityWalks = functions.pubsub.schedule('every 10 minutes').onRun(async () => {
    const now = Date.now();
    const soon = await db.collection('cityPosts')
      .where('startsAtMs', '>', now).where('startsAtMs', '<=', now + HOUR_MS).get();
    for (const d of soon.docs) {
      const first = d.data();
      if (first.closedAtMs || first.walkRemindedAtMs || first.startsAtMs - first.createdAtMs <= HOUR_MS) continue;
      try {
        // Claimed in a transaction, so an overlapping run can't send it twice.
        const post = await db.runTransaction(async (tx) => {
          const fresh = (await tx.get(d.ref)).data();
          if (!fresh || fresh.closedAtMs || fresh.walkRemindedAtMs) return null;
          tx.update(d.ref, { walkRemindedAtMs: now });
          return fresh;
        });
        if (post) await remindWalk(d.id, post);
      } catch (error) {
        console.warn('cityFeed: walk reminder failed', { postId: d.id, error });
      }
    }
  });

  // Daily: ONE push per user summarising what's new in their city in the last
  // day, instead of a push per post. Counts against the 2-a-day cap.
  // shortcut: cities are matched by the exact text on dog profiles, and each
  // city's dogs are read in one query; fine for a launch-sized community, move
  // to a normalised city key plus paging when a city passes a few thousand dogs.
  const sendCityFeedDigest = functions
    .runWith({ timeoutSeconds: 300, memory: '512MB' })
    .pubsub.schedule('0 17 * * *')
    .timeZone('America/Chicago')
    .onRun(async () => {
      const now = Date.now();
      const since = now - DAY_MS;
      const [posts, days] = await Promise.all([
        db.collection('cityPosts').where('createdAtMs', '>', since).get(),
        db.collection('packDays').where('createdAtMs', '>', since).get(),
      ]);
      const byCity = new Map<string, { posts: Array<{ authorUid: string }>; packDays: Array<{ authorUid: string }> }>();
      const bucket = (city: string) => {
        if (!byCity.has(city)) byCity.set(city, { posts: [], packDays: [] });
        return byCity.get(city)!;
      };
      posts.docs.forEach((d) => {
        const p = d.data();
        if ((p.expiresAtMs as number) > now && p.city) bucket(p.city as string).posts.push({ authorUid: p.authorUid as string });
      });
      days.docs.forEach((d) => {
        const e = d.data();
        if (e.status === 'open' && (e.startsAtMs as number) > now && e.city) {
          bucket(e.city as string).packDays.push({ authorUid: e.hostUid as string });
        }
      });

      for (const [city, found] of byCity) {
        // One digest per city per day, even if the schedule is delivered twice.
        const marker = db.doc(`cityFeedDigests/${encodeURIComponent(city.toLowerCase())}_${pushDayKey(now)}`);
        try {
          await marker.create({ city, sentAtMs: now });
        } catch {
          continue;
        }
        const dogs = await db.collection('dogs').where('city', '==', city).get();
        for (const dog of dogs.docs) {
          const uid = dog.id;
          const blocked = await blockedSet(uid);
          const theirs = (list: Array<{ authorUid: string }>) =>
            list.filter((i) => i.authorUid !== uid && !blocked.has(i.authorUid)).length;
          const nPosts = theirs(found.posts);
          const nDays = theirs(found.packDays);
          if (nPosts + nDays === 0) continue;
          const parts = [
            nDays > 0 ? `${nDays} new Pack Day${nDays > 1 ? 's' : ''}` : '',
            nPosts > 0 ? `${nPosts} new post${nPosts > 1 ? 's' : ''}` : '',
          ].filter(Boolean);
          await sendLimitedPush(uid, {
            title: `New in ${city} 🐾`,
            body: `${parts.join(' and ')} from your neighbors.`,
            data: { type: 'cityfeed', link: 'https://godoggydate.com/app/pack' },
          }, 'social').catch((error) => console.warn('cityFeed: digest push failed', { uid, error }));
        }
      }
    });

  /** Who else answered or replied to a post: not the replier, the author or
   *  anyone blocked either way with the replier. */
  async function followersOf(post: FirebaseFirestore.DocumentSnapshot, uid: string, blocked: ReadonlySet<string>) {
    // shortcut: reads the first 50 answers and newest 200 replies; page them if a post ever gets that busy.
    const [answers, replies] = await Promise.all([
      post.ref.collection('cityResponses').limit(MAX_FOLLOWERS_PUSHED).get(),
      post.ref.collection('cityReplies').orderBy('createdAtMs', 'desc').limit(200).get(),
    ]);
    return [...new Set([...replies.docs, ...answers.docs].map((d) => d.get('uid') as string))]
      .filter((f) => f !== uid && f !== post.get('authorUid') && !blocked.has(f))
      .slice(0, MAX_FOLLOWERS_PUSHED);
  }

  /** Tells everyone who said they're in, except anyone blocked either way with the poster. */
  async function tellWalkCancelled(postId: string, post: FirebaseFirestore.DocumentData) {
    const [going, blocked] = await Promise.all([
      db.collection(`cityPosts/${postId}/cityResponses`).where('kind', '==', 'in').get(),
      blockedSet(post.authorUid),
    ]);
    const body = `${post.authorDogName}’s walk${post.place ? ` at ${post.place}` : ''} is off.`;
    await Promise.all(going.docs.map((d) => d.id).filter((uid) => !blocked.has(uid)).map((uid) =>
      pushPost(uid, postId, 'Walk cancelled', body, 'reminder')
        .catch((error) => console.warn('cityFeed: cancel push failed', { postId, uid, error }))));
  }

  /** "Zilker at 5:30 PM. Mochi and Rex are in" to the poster and everyone in,
   *  each without their own dog or dogs they've blocked. */
  async function remindWalk(postId: string, post: FirebaseFirestore.DocumentData) {
    const author = post.authorUid as string;
    const [going, authorBlocked] = await Promise.all([
      db.collection(`cityPosts/${postId}/cityResponses`).where('kind', '==', 'in').get(),
      blockedSet(author),
    ]);
    const inUids = going.docs.map((d) => d.id).filter((uid) => uid !== author && !authorBlocked.has(uid)).slice(0, 20);
    const dogs = await Promise.all(inUids.map((uid) => db.doc(`dogs/${uid}`).get()));
    const names = new Map(inUids.map((uid, i) => [uid, dogName(dogs[i].data())]));
    const time = clockLabel(String(post.localTime ?? ''));
    const head = `${post.place}${time ? ` at ${time}` : ''}.`;
    await Promise.all([author, ...inUids].map(async (to) => {
      try {
        const blocked = to === author ? authorBlocked : await blockedSet(to);
        const shown = inUids.filter((uid) => uid !== to && !blocked.has(uid)).map((uid) => names.get(uid) as string);
        const line = responseLine('in', shown.length, shown) ?? 'Nobody’s in yet.';
        await pushPost(to, postId, 'Walk in an hour', `${head} ${line}`, 'reminder');
      } catch (error) {
        console.warn('cityFeed: walk reminder push failed', { postId, uid: to, error });
      }
    }));
  }

  function quotaFor(uid: string, nowMs: number) {
    const day = pushDayKey(nowMs);
    return { day, ref: db.doc(`cityQuotas/${uid}_${day}`) };
  }

  function pushPost(uid: string, postId: string, title: string, body: string, kind: PushKind) {
    const data = { type: 'cityPost', postId, link: `https://godoggydate.com/app/pack/post/${postId}` };
    return sendLimitedPush(uid, { title, body, data }, kind);
  }

  function pushChat(uid: string, chatId: string, title: string, body: string) {
    const data = { type: 'cityChat', chatId, link: `https://godoggydate.com/app/pack/chats/${chatId}` };
    return sendLimitedPush(uid, { title, body, data }, 'direct');
  }

  /** Blocked either way, read from both members' own block lists (blockedBy is a mirror written later). */
  async function blockedPair(a: string, b: string): Promise<boolean> {
    const [ab, ba] = await Promise.all([db.doc(`blocks/${a}/blocked/${b}`).get(), db.doc(`blocks/${b}/blocked/${a}`).get()]);
    return ab.exists || ba.exists;
  }

  async function blockedSet(uid: string): Promise<Set<string>> {
    const [a, b] = await Promise.all([
      db.collection(`blocks/${uid}/blocked`).get(),
      db.collection(`blocks/${uid}/blockedBy`).get(),
    ]);
    return new Set([...a.docs, ...b.docs].map((d) => d.id));
  }

  return {
    createCityPost, updateCityPost, respondCityPost, replyCityPost, removeCityReply, pickCityPost, sendCityChat,
    cleanupCityFeed, sendCityFeedDigest, remindCityWalks,
  };
}
