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
export async function cancelOpenRequests(db: Db, businessId: string, by: 'founder' | 'business', nowMs: number): Promise<Booking[]> {
  const theirs = await db.collection('bookings').where('businessId', '==', businessId).get();
  const refs = theirs.docs.filter((d) => isOpenStatus(d.get('status'))).map((d) => d.ref);
  const cancelled: Booking[] = [];
  for (let i = 0; i < refs.length; i += CHUNK) {
    cancelled.push(...await db.runTransaction(async (tx) => {
      // Read again in the transaction: one confirmed since the query stays confirmed.
      const open = (await tx.getAll(...refs.slice(i, i + CHUNK))).filter((d) => isOpenStatus(d.get('status')));
      const patch = { status: 'cancelled' as const, cancelledBy: by, updatedAtMs: nowMs };
      open.forEach((d) => tx.update(d.ref, patch));
      return open.map((d) => ({ ...(d.data() as Booking), ...patch, id: d.id }));
    }));
  }
  return cancelled;
}

/** Takes a listing off GoDoggyDate: suspended, no Book button on its Sniff Spot, waiting requests cancelled (returned). */
export async function suspendBusiness(db: Db, businessId: string, nowMs: number): Promise<Booking[]> {
  const ref = db.doc(`businesses/${businessId}`);
  // Suspended first, so no new request gets in behind the cancelling.
  await db.runTransaction(async (tx) => {
    const spotId = (await tx.get(ref)).get('spotId');
    const spot = spotId ? await tx.get(db.doc(`spots/${spotId}`)) : null;
    tx.update(ref, { status: 'suspended', updatedAtMs: nowMs });
    if (spot?.get('businessId') === businessId) tx.update(spot.ref, { businessId: null });
  });
  return cancelOpenRequests(db, businessId, 'founder', nowMs);
}
