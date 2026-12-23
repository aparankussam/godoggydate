// firebase/functions/src/accountCleanup.ts
// Everything that has to go when a person leaves GoDoggyDate, in one place so
// the deleteAccount callable and scripts/admin-delete-user.cjs cannot drift
// apart (the script used to skip photos, households, Pack Days and legacy
// matches, and said it mirrored the callable).
//
// It never imports firebase-admin: the caller hands in an already initialised
// Firestore and Storage bucket. That keeps it usable from the compiled
// lib/accountCleanup.js inside a script that loaded its own copy of
// firebase-admin, and means it uses no FieldValue sentinels (those break across
// two copies of the library). It does not touch Firebase Auth either: the
// callable and the script each remove or disable the Auth user themselves,
// after this runs.
//
// Kept on purpose (see deleteAccount): payments, matchUnlocks and stripeEvents
// (refund and dispute records), reports filed ABOUT the person, safetyEvidence
// and moderationLog.

import { cancelledNotices, managersOf, ownerLeftNotice, removeUserBookings, removeUserBusiness } from './businessStore';
import type { Notice } from './businessStore';
import { applyResponse } from './cityFeedRules';
import { deleteCityChat } from './cityChats';
import { deleteCityReply } from './cityReplies';
import { removeFromHowl, removeSpotVote } from './spotData';

/** The slice of a Storage bucket this needs. */
export interface BucketLike {
  deleteFiles(options: { prefix: string }): Promise<unknown>;
}

export interface AccountCleanupDeps {
  db: FirebaseFirestore.Firestore;
  bucket: BucketLike;
  /** Cancels Pack Days the person hosts (telling attendees) and removes them
   *  from ones they joined. The callable and the script have different ways to
   *  do this, so it is handed in. */
  cleanupPackDays: (uid: string) => Promise<void>;
  /** Tells the businesses and owners whose bookings the deletion ends. The admin script passes none. */
  notify?: (uid: string, payload: Notice) => Promise<void>;
  /** Tests set the clock that decides which bookings are still ahead; defaults to Date.now. */
  now?: () => number;
  /** Where best-effort failures are reported. Defaults to console.error. */
  logError?: (message: string, detail: Record<string, unknown>) => void;
}

export interface AccountCleanupOptions {
  /** Count what would go and change nothing. */
  dryRun?: boolean;
}

export interface AccountCleanupReport {
  uid: string;
  dryRun: boolean;
  matches: string[];
  /** Other people's swipe decisions that target this person. */
  targetingDecisions: number;
  ratings: number;
  reports: number;
  householdsLeft: number;
  invites: number;
  lostAlerts: number;
  /** Their messages in Pack Day chats. */
  packDayMessages: number;
  /** Their check-ins, "helping look" marks and Pack Day chat mutes/removals on others' things. */
  traces: number;
  /** Bookings they made or that are for their dog. */
  bookings: number;
  /** Live business listings they managed, taken off GoDoggyDate. */
  businessesSuspended: number;
  /** Steps that failed but did not stop the rest (missing index, etc.). */
  warnings: string[];
}

const DELETE_BATCH = 400;

async function deleteRefs(db: FirebaseFirestore.Firestore, refs: FirebaseFirestore.DocumentReference[]): Promise<void> {
  for (let i = 0; i < refs.length; i += DELETE_BATCH) {
    const batch = db.batch();
    refs.slice(i, i + DELETE_BATCH).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

/**
 * Deletes the person's data. Throws if a step that must succeed (matches,
 * ratings, reports, bookings and a managed business, and the swipes/blocks/users/dogs
 * documents) fails, so the caller does not delete the Auth user and strand half a deletion. Steps that
 * depend on an index or on third parties (decisions targeting them, other
 * dogs' households, invites, Pack Days, photos) are best effort: they are
 * logged and listed in `warnings`, and the rest carries on.
 */
export async function deleteUserData(
  deps: AccountCleanupDeps,
  uid: string,
  options: AccountCleanupOptions = {},
): Promise<AccountCleanupReport> {
  const { db, bucket, cleanupPackDays } = deps;
  // An empty or slashed uid would widen the document paths and Storage prefixes below.
  if (!uid || uid.includes('/')) throw new Error('deleteUserData: invalid uid');
  const dryRun = options.dryRun === true;
  const logError = deps.logError ?? ((message, detail) => console.error(message, detail));
  const report: AccountCleanupReport = {
    uid,
    dryRun,
    matches: [],
    targetingDecisions: 0,
    ratings: 0,
    reports: 0,
    householdsLeft: 0,
    invites: 0,
    lostAlerts: 0,
    packDayMessages: 0,
    traces: 0,
    bookings: 0,
    businessesSuspended: 0,
    warnings: [],
  };
  const warn = (step: string, error: unknown) => {
    report.warnings.push(step);
    logError(`accountCleanup: ${step}`, { uid, error });
  };
  const deletePrefix = async (prefix: string) => {
    try {
      await bucket.deleteFiles({ prefix });
    } catch (error) {
      warn(`could not delete storage prefix ${prefix}`, error);
    }
  };

  // Matches in every participant slot, including legacy userAId/userBId docs.
  // recursiveDelete also clears each match's messages subcollection, so the
  // other person doesn't see a ghost thread.
  const matchQueries = await Promise.all([
    db.collection('matches').where('dog1UserId', '==', uid).get(),
    db.collection('matches').where('dog2UserId', '==', uid).get(),
    db.collection('matches').where('userAId', '==', uid).get(),
    db.collection('matches').where('userBId', '==', uid).get(),
  ]);
  const matchRefs = new Map<string, FirebaseFirestore.DocumentReference>();
  for (const snap of matchQueries) {
    for (const d of snap.docs) matchRefs.set(d.id, d.ref);
  }
  report.matches = [...matchRefs.keys()];
  if (!dryRun) {
    for (const ref of matchRefs.values()) {
      await db.recursiveDelete(ref);
    }
  }

  // Other users' swipe decisions that target this person (collection group;
  // needs the decisions.targetUserId COLLECTION_GROUP index).
  try {
    const targeting = await db.collectionGroup('decisions').where('targetUserId', '==', uid).get();
    report.targetingDecisions = targeting.size;
    if (!dryRun) await deleteRefs(db, targeting.docs.map((d) => d.ref));
  } catch (error) {
    // A missing index must not strand the rest of the deletion.
    warn('could not delete decisions that target this user', error);
  }

  // Ratings they wrote and reports they filed.
  for (const [col, field] of [['ratings', 'raterId'], ['reports', 'reporterId']] as const) {
    const snap = await db.collection(col).where(field, '==', uid).get();
    if (col === 'ratings') report.ratings = snap.size;
    else report.reports = snap.size;
    if (!dryRun) await deleteRefs(db, snap.docs.map((d) => d.ref));
  }

  // Their lost dog alerts, with the sightings under each (finder contact and
  // pins) and the finders' photos. Photos go first: once the alert is deleted
  // nothing names its folder.
  const lost = await db.collection('lostAlerts').where('ownerId', '==', uid).get();
  report.lostAlerts = lost.size;
  if (!dryRun) {
    for (const d of lost.docs) {
      await deletePrefix(`lostSightings/${d.id}/`);
      await db.recursiveDelete(d.ref);
    }
    await db.doc(`lostActive/${uid}`).delete();
  }

  // Where we go: the user's place tags and ask records. Deleting a tag makes
  // onPlaceTagWritten recount (and withdraw) the public places/ count.
  for (const [col, field] of [['placeTags', 'ownerId'], ['placeAsks', 'askerUid']] as const) {
    const snap = await db.collection(col).where(field, '==', uid).get();
    if (!dryRun) await deleteRefs(db, snap.docs.map((d) => d.ref));
  }

  // Sniff Spots: replies and upvotes on others' howls (collection group; needs
  // the replies.uid and upvotes.uid COLLECTION_GROUP indexes), then their own
  // votes, with every total and count corrected, then disputes they filed.
  try {
    for (const thread of ['replies', 'upvotes'] as const) {
      const mine = await db.collectionGroup(thread).where('uid', '==', uid).get();
      if (dryRun) continue;
      for (const d of mine.docs) {
        const vote = d.ref.parent.parent;
        if (vote?.parent.id === 'spotVotes') await removeFromHowl(db, vote.id, thread, d.id);
      }
    }
  } catch (error) {
    warn('could not delete howl replies and upvotes', error);
  }
  const spotVotes = await db.collection('spotVotes').where('uid', '==', uid).get();
  const disputes = await db.collection('spotDisputes').where('uid', '==', uid).get();
  if (!dryRun) {
    for (const d of spotVotes.docs) await removeSpotVote(db, d.id);
    await deleteRefs(db, disputes.docs.map((d) => d.ref));
  }

  // Their city feed posts, past ones too, with the answers and replies under each.
  // Live first, so a move running meanwhile can't leave a past copy behind.
  for (const name of ['cityPosts', 'cityPastPosts']) {
    const posts = await db.collection(name).where('authorUid', '==', uid).get();
    if (dryRun) continue;
    for (const d of posts.docs) {
      // Expired first, so no answer lands mid-delete and is orphaned.
      await d.ref.update({ expiresAtMs: 0 }).catch(() => undefined);
      await db.recursiveDelete(d.ref);
    }
  }

  // Their answers on other people's posts, taken back out of each post's counts
  // (collection group; needs the cityResponses.uid COLLECTION_GROUP index).
  try {
    const answers = await db.collectionGroup('cityResponses').where('uid', '==', uid).get();
    if (!dryRun) {
      for (const d of answers.docs) {
        const postRef = d.ref.parent.parent!;
        await db.runTransaction(async (tx) => {
          const [post, answer] = await tx.getAll(postRef, d.ref);
          if (!answer.exists) return;
          tx.delete(d.ref);
          if (post.exists) {
            tx.update(postRef, { responseCounts: applyResponse(post.get('responseCounts') ?? {}, answer.get('kind'), null) });
          }
        });
      }
    }
  } catch (error) {
    warn('could not delete city post answers', error);
  }

  // Their replies on other people's posts, with each post's count and preview
  // fallen back (collection group; needs the cityReplies.uid COLLECTION_GROUP index).
  try {
    // Twice: a post moving to Past between the read and the delete takes its replies along.
    for (let pass = 0; pass < 2 && !dryRun; pass += 1) {
      const replies = await db.collectionGroup('cityReplies').where('uid', '==', uid).get();
      for (const d of replies.docs) await deleteCityReply(db, d.ref.parent.parent!, d.id);
    }
  } catch (error) {
    warn('could not delete city post replies', error);
  }

  // Their private chats from picks, either side; a pick on someone else's post is freed.
  try {
    const chats = await db.collection('cityChats').where('memberUids', 'array-contains', uid).get();
    if (!dryRun) {
      for (const d of chats.docs) await deleteCityChat(db, d.id);
    }
  } catch (error) {
    warn('could not delete private chats', error);
  }

  // "Gifted to {their dog}" on other people's closed posts. A whole-document
  // set drops giftedTo without a delete sentinel; the post then reads "Gifted".
  try {
    // Live before past, twice, for the same reason as the replies.
    for (const name of dryRun ? [] : ['cityPosts', 'cityPastPosts', 'cityPastPosts']) {
      const gifted = await db.collection(name).where('giftedTo.uid', '==', uid).get();
      for (const d of gifted.docs) {
        await db.runTransaction(async (tx) => {
          const post = await tx.get(d.ref);
          if (post.get('giftedTo.uid') !== uid) return;
          const { giftedTo: _, ...rest } = post.data()!;
          tx.set(d.ref, rest);
        });
      }
    }
  } catch (error) {
    warn('could not remove gifted names', error);
  }

  // Traces on other people's things that still carry this uid. Collection
  // group queries (need the checkins.uid and chatControl mutedUids/removedUids
  // COLLECTION_GROUP indexes).
  try {
    const checkins = await db.collectionGroup('checkins').where('uid', '==', uid).get();
    report.traces += checkins.size;
    if (!dryRun) await deleteRefs(db, checkins.docs.map((d) => d.ref));
    for (const field of ['mutedUids', 'removedUids']) {
      const controls = await db.collectionGroup('chatControl').where(field, 'array-contains', uid).get();
      report.traces += controls.size;
      if (dryRun) continue;
      for (const d of controls.docs) {
        await db.runTransaction(async (tx) => {
          const list = (await tx.get(d.ref)).data()?.[field];
          if (Array.isArray(list)) tx.update(d.ref, { [field]: list.filter((id: unknown) => id !== uid) });
        });
      }
    }
  } catch (error) {
    warn('could not clear Pack Day check-ins and chat lists', error);
  }
  // "I'm helping look" marks: lostAlerts/{id}/helpers/{uid} holds only a
  // timestamp, so there is no field to query by.
  // shortcut: reads one helper doc per lost alert ever posted; give helper docs a uid field and a collection-group index past ~10k alerts.
  try {
    const alerts = await db.collection('lostAlerts').select().get();
    const refs = alerts.docs.map((d) => d.ref.collection('helpers').doc(uid));
    for (let i = 0; i < refs.length; i += 300) {
      const found = (await db.getAll(...refs.slice(i, i + 300))).filter((h) => h.exists).map((h) => h.ref);
      report.traces += found.length;
      if (!dryRun) await deleteRefs(db, found);
    }
  } catch (error) {
    warn('could not clear lost-dog helping marks', error);
  }

  // Their bookings and the reminders those made, the business they manage (off the list) and their founder record.
  // A failure here stops the deletion: the account survives, and deleting it again finishes the job.
  const { notify } = deps;
  // A notification that fails is logged, not an error: the data change stands either way.
  const send = async (to: string, notice: Notice) => {
    try { await notify?.(to, notice); }
    catch (error) { logError('accountCleanup: could not send a booking notification', { uid, error }); }
  };
  const nowMs = (deps.now ?? Date.now)();
  const mine = await removeUserBookings(db, uid, nowMs, { dryRun });
  report.bookings = mine.bookings;
  if (notify && !dryRun) {
    // Told now: a retry after a later failure would find no bookings left to tell about.
    try {
      for (const lost of mine.lostBookings) {
        await Promise.all((await managersOf(db, lost.businessId)).map((to) => send(to, ownerLeftNotice(lost))));
      }
    } catch (error) {
      logError('accountCleanup: could not tell a business a booking went', { uid, error });
    }
  }
  const business = await removeUserBusiness(db, uid, nowMs, {
    dryRun,
    onCancelled: async (cancelled) => { await Promise.all(cancelledNotices(cancelled).map((n) => send(n.uid, n.notice))); },
  });
  report.businessesSuspended = business.suspended.length;

  if (!dryRun) {
    await db.recursiveDelete(db.doc(`swipes/${uid}`));
    // Only this person's own blocks. Other people's blocks of them, and the
    // blockedBy mirror, stay: the same uid can come back (an admin re-enables a
    // --keep-disabled account, or a deletion stops before deleteUser), and
    // every block must still hold then.
    await db.recursiveDelete(db.collection(`blocks/${uid}/blocked`));
    await db.recursiveDelete(db.doc(`users/${uid}`));
    // recursiveDelete, not delete(): a plain delete removed the dog document
    // but ORPHANED its subcollections. dogs/{uid}/reminders holds medication,
    // rabies and vet dates, and sendReminderNotifications would keep sweeping
    // those orphans daily forever.
    await db.recursiveDelete(db.doc(`dogs/${uid}`));
  }

  // Remove this user from every OTHER dog's household. Without this, a
  // deleted user's uid and display label stay embedded in a third party's
  // world-readable dog document indefinitely. A transaction per dog (rather
  // than FieldValue.arrayRemove) so no library-specific sentinel is needed.
  try {
    const households = await db.collection('dogs').where('householdMemberIds', 'array-contains', uid).get();
    report.householdsLeft = households.size;
    if (!dryRun) {
      for (const d of households.docs) {
        await db.runTransaction(async (tx) => {
          const fresh = await tx.get(d.ref);
          const ids = fresh.data()?.householdMemberIds;
          if (!Array.isArray(ids)) return;
          tx.update(d.ref, { householdMemberIds: ids.filter((id: unknown) => id !== uid) });
        });
        await d.ref.collection('householdNames').doc(uid).delete().catch(() => undefined);
      }
    }
  } catch (error) {
    warn('could not clear household memberships', error);
  }

  // Invites this user created (they carry dogId + createdBy).
  try {
    const invites = await db.collection('householdInvites').where('createdBy', '==', uid).get();
    report.invites = invites.size;
    if (!dryRun) await deleteRefs(db, invites.docs.map((d) => d.ref));
  } catch (error) {
    warn('could not delete household invites', error);
  }

  // Pack Day albums and chat. Listed before cleanupPackDays, which removes the
  // hosted events and the RSVPs that say which albums to look in. A hosted
  // event goes entirely, so its whole album goes with it; elsewhere only this
  // person's folder and messages.
  const hostedIds = new Set<string>();
  const otherIds = new Set<string>();
  try {
    const [hosted, joined] = await Promise.all([
      db.collection('packDays').where('hostUid', '==', uid).get(),
      db.collection('packDays').where('attendeeUids', 'array-contains', uid).get(),
    ]);
    for (const d of hosted.docs) hostedIds.add(d.id);
    for (const d of joined.docs) otherIds.add(d.id);
  } catch (error) {
    warn('could not list Pack Day albums', error);
  }
  try {
    // Collection group (needs the messages.fromUserId COLLECTION_GROUP index).
    // It also sees 1:1 match chats, so keep only packDays/{id}/messages.
    const sent = await db.collectionGroup('messages').where('fromUserId', '==', uid).get();
    const mine = sent.docs.filter((d) => d.ref.parent.parent?.parent.id === 'packDays');
    report.packDayMessages = mine.length;
    const eventIds = new Set(mine.map((d) => d.ref.parent.parent!.id));
    // Includes events they have since left.
    for (const id of eventIds) otherIds.add(id);
    if (!dryRun) {
      await deleteRefs(db, mine.map((d) => d.ref));
      // A pinned message is a copy of its text on chatControl/state.
      for (const id of eventIds) {
        const control = db.doc(`packDays/${id}/chatControl/state`);
        await db.runTransaction(async (tx) => {
          if ((await tx.get(control)).data()?.pinned?.fromUserId === uid) tx.update(control, { pinned: null });
        });
      }
    }
  } catch (error) {
    warn('could not delete Pack Day chat messages', error);
  }

  // Pack Days they hosted (cancelled, attendees told) or joined.
  if (!dryRun) {
    try {
      await cleanupPackDays(uid);
    } catch (error) {
      warn('could not clean up Pack Days', error);
    }
  }

  // Uploaded images. Firestore deletion alone left every photo permanently
  // fetchable: Storage download URLs carry their own ?alt=media&token=,
  // which bypasses storage.rules entirely, so "delete my account" was
  // leaving photographs public on the open internet.
  if (!dryRun) {
    for (const prefix of [
      `dogs/${uid}/`,
      `avatars/${uid}/`,
      `cityPosts/${uid}/`,
      ...[...hostedIds].map((id) => `packDays/${id}/`),
      ...[...otherIds].filter((id) => !hostedIds.has(id)).map((id) => `packDays/${id}/photos/${uid}/`),
    ]) {
      await deletePrefix(prefix);
    }
  }

  return report;
}
