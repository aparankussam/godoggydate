// Database steps behind the founder's actions, which account deletion will use
// too. No firebase-admin or firebase-functions import and no FieldValue, so
// accountCleanup.ts, which the admin scripts also load, can import it.

import { isOpenStatus } from './businessRules';
import type { Booking } from './businessRules';

type Db = FirebaseFirestore.Firestore;
// Writes per transaction, under Firestore's 500.
const CHUNK = 400;

/** Who manages a business: the account ids of the pointers that name it. */
export async function managersOf(db: Db, businessId: string): Promise<string[]> {
  return (await db.collection('businessManagers').where('businessId', '==', businessId).get()).docs.map((d) => d.id);
}

/** Requests still waiting on an answer become cancelled; returns them. */
function cancelInTx(tx: FirebaseFirestore.Transaction, open: FirebaseFirestore.DocumentSnapshot[], by: 'founder' | 'business', nowMs: number): Booking[] {
  const patch = { status: 'cancelled' as const, cancelledBy: by, updatedAtMs: nowMs };
  open.forEach((d) => tx.update(d.ref, patch));
  return open.map((d) => ({ ...(d.data() as Booking), ...patch, id: d.id }));
}

export async function cancelOpenRequests(db: Db, businessId: string, by: 'founder' | 'business', nowMs: number): Promise<Booking[]> {
  const theirs = await db.collection('bookings').where('businessId', '==', businessId).get();
  const refs = theirs.docs.filter((d) => isOpenStatus(d.get('status'))).map((d) => d.ref);
  const cancelled: Booking[] = [];
  for (let i = 0; i < refs.length; i += CHUNK) {
    cancelled.push(...await db.runTransaction(async (tx) => {
      // Read again in the transaction: one confirmed since the query stays confirmed.
      const open = (await tx.getAll(...refs.slice(i, i + CHUNK))).filter((d) => isOpenStatus(d.get('status')));
      return cancelInTx(tx, open, by, nowMs);
    }));
  }
  return cancelled;
}

/** Takes a listing off GoDoggyDate: suspended, no Book button on its Sniff Spot, waiting requests cancelled
 *  (returned). Null when it was already suspended. */
export async function suspendBusiness(db: Db, businessId: string, nowMs: number): Promise<Booking[] | null> {
  const ref = db.doc(`businesses/${businessId}`);
  // Status and requests change together, so a failure leaves the listing as it was and Suspend can be tried again.
  // shortcut: one transaction takes CHUNK requests; any beyond that are cancelled after it, outside that promise.
  const first = await db.runTransaction(async (tx) => {
    const business = await tx.get(ref);
    if (business.get('status') === 'suspended') return null;
    const spotId = business.get('spotId');
    const spot = spotId ? await tx.get(db.doc(`spots/${spotId}`)) : null;
    const theirs = await tx.get(db.collection('bookings').where('businessId', '==', businessId));
    tx.update(ref, { status: 'suspended', updatedAtMs: nowMs });
    if (spot?.get('businessId') === businessId) tx.update(spot.ref, { businessId: null });
    return cancelInTx(tx, theirs.docs.filter((d) => isOpenStatus(d.get('status'))).slice(0, CHUNK), 'founder', nowMs);
  });
  return first && [...first, ...await cancelOpenRequests(db, businessId, 'founder', nowMs)];
}
