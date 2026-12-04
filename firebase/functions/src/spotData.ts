// Removing Sniff Spots content, shared by the callables, account deletion,
// scripts/spot-dispute.cjs and scripts/spot-remove.cjs. Like ./accountCleanup it never imports
// firebase-admin or uses FieldValue sentinels, so scripts can run it with their
// own copy of the library.

import { tally } from './spotRules';

type Db = FirebaseFirestore.Firestore;
// Per transaction; anything past it is swept right after.
const SWEEP = 200;

/** Deletes a vote's replies and upvotes with `write` to the vote itself, in one transaction. */
async function dropThread(
  db: Db, voteId: string,
  write: (tx: FirebaseFirestore.Transaction, vote: FirebaseFirestore.DocumentSnapshot, spot: FirebaseFirestore.DocumentSnapshot) => void,
): Promise<void> {
  const ref = db.doc(`spotVotes/${voteId}`);
  const threads = [ref.collection('replies'), ref.collection('upvotes')];
  const more = await db.runTransaction(async (tx) => {
    const vote = await tx.get(ref);
    if (!vote.exists) return false;
    const spot = await tx.get(db.doc(`spots/${vote.get('spotId')}`));
    const found = [];
    for (const thread of threads) found.push(await tx.get(thread.limit(SWEEP)));
    found.forEach((snap) => snap.docs.forEach((d) => tx.delete(d.ref)));
    write(tx, vote, spot);
    return found.some((snap) => snap.size === SWEEP);
  });
  if (more) for (const thread of threads) await db.recursiveDelete(thread);
}

/** The whole entry: vote, howl, edits, replies and upvotes. The spot's totals follow. */
export async function removeSpotVote(db: Db, voteId: string): Promise<void> {
  await dropThread(db, voteId, (tx, vote, spot) => {
    tx.delete(vote.ref);
    if (spot.exists) {
      tx.update(spot.ref, tally({ wags: Number(spot.get('wags') ?? 0), growls: Number(spot.get('growls') ?? 0) }, vote.get('vote'), null));
    }
  });
}

/** A takedown: the business and every vote on it go, and its ids stay marked so
 *  it can't be suggested again. Safe to run again if interrupted. */
export async function removeSpot(db: Db, spotId: string): Promise<void> {
  // The business first, so no vote lands while the others go.
  await db.runTransaction(async (tx) => {
    const aliases = await tx.get(db.collection('spotAliases').where('spotId', '==', spotId));
    aliases.docs.forEach((d) => tx.set(d.ref, { removed: true }));
    tx.delete(db.doc(`spots/${spotId}`));
  });
  const votes = await db.collection('spotVotes').where('spotId', '==', spotId).get();
  for (const vote of votes.docs) await removeSpotVote(db, vote.id);
}

/** Only the words: howl, edits, replies and their upvotes. The vote still counts. */
export async function clearSpotText(db: Db, voteId: string): Promise<void> {
  await dropThread(db, voteId, (tx, vote) => tx.update(vote.ref, { howl: '', edits: [], upvotes: 0, replyCount: 0 }));
}

/** Removes one reply or upvote and takes it off the vote's count. Returns the count left. */
export async function removeFromHowl(db: Db, voteId: string, thread: 'replies' | 'upvotes', docId: string): Promise<number> {
  const ref = db.doc(`spotVotes/${voteId}`);
  const field = thread === 'replies' ? 'replyCount' : 'upvotes';
  return db.runTransaction(async (tx) => {
    const [vote, child] = await tx.getAll(ref, ref.collection(thread).doc(docId));
    const count = Number(vote.get(field) ?? 0);
    if (!child.exists) return count;
    tx.delete(child.ref);
    if (!vote.exists) return 0;
    const left = Math.max(0, count - 1);
    tx.update(ref, { [field]: left });
    return left;
  });
}
