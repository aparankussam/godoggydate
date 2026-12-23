// Database steps behind the founder's actions and account deletion, and the
// notifications both send. No firebase-admin or firebase-functions import and
// no FieldValue, so accountCleanup.ts, which the admin scripts also load, can
// import it.

import { isOpenStatus } from './businessRules';
import type { Booking } from './businessRules';

type Db = FirebaseFirestore.Firestore;
export interface Notice { title: string; body: string; data: Record<string, string> }
// Writes per transaction or batch, under Firestore's 500.
const CHUNK = 400;
const SITE = 'https://godoggydate.com';

/** For owners whose waiting requests went because the business left the list: one each, however many they had. */
export const cancelledNotices = (cancelled: Booking[]): Array<{ uid: string; notice: Notice }> =>
  [...new Map(cancelled.map((b) => [b.ownerUid, b])).values()].map((b) => ({
    uid: b.ownerUid,
    notice: {
      title: 'Your booking request was cancelled', body: `${b.businessName} isn’t taking bookings on GoDoggyDate right now.`,
      data: { type: 'booking', businessId: b.businessId, bookingId: b.id, dogId: b.dogId, link: `${SITE}/app/business/${b.businessId}?dog=${b.dogId}` },
    },
  }));

/** For the business, when the person who made a booking (or whose dog it was for) deletes their account. */
export const ownerLeftNotice = (b: Booking): Notice => ({
  title: `${b.dog.name}’s booking was cancelled`, body: 'The owner left GoDoggyDate.',
  data: { type: 'businessBooking', businessId: b.businessId, bookingId: b.id, link: `${SITE}/business/manage?tab=bookings` },
});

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

/** Every booking an account made or that is for its dog, with its calendar reminder. A dry run writes nothing.
 *  Returns how many there were, and those a business still expected. */
export async function removeUserBookings(db: Db, uid: string, nowMs: number, opts: { dryRun: boolean }):
  Promise<{ bookings: number; lostBookings: Booking[] }> {
  const found = await Promise.all(['ownerUid', 'dogId'].map((field) => db.collection('bookings').where(field, '==', uid).get()));
  const theirs = [...new Map(found.flatMap((s) => s.docs).map((d) => [d.id, { ...(d.data() as Booking), id: d.id }])).values()];
  const lostBookings = theirs.filter((b) => (isOpenStatus(b.status) || b.status === 'confirmed') && b.startsAtMs > nowMs);
  if (!opts.dryRun) {
    // Two writes each: the booking, and its appointment on the dog's calendar, which may be another household's dog.
    for (let i = 0; i < theirs.length; i += CHUNK / 2) {
      const batch = db.batch();
      for (const b of theirs.slice(i, i + CHUNK / 2)) {
        batch.delete(db.doc(`bookings/${b.id}`));
        batch.delete(db.doc(`dogs/${b.dogId}/reminders/booking_${b.id}`));
      }
      await batch.commit();
    }
  }
  return { bookings: theirs.length, lostBookings };
}

/** The founder record, and the business the account manages: off GoDoggyDate, with its private records, contact
 *  details and team names erased. `onCancelled` hears about each set of requests cancelled, and must not throw.
 *  A dry run counts and writes nothing. */
export async function removeUserBusiness(db: Db, uid: string, nowMs: number,
  opts: { dryRun: boolean; onCancelled?: (cancelled: Booking[]) => Promise<void> }): Promise<{ suspended: string[] }> {
  const suspended = new Set<string>();
  const pointer = db.doc(`businessManagers/${uid}`);
  const businessId: string | undefined = (await pointer.get()).get('businessId');
  if (businessId) {
    const ref = db.doc(`businesses/${businessId}`);
    if (opts.dryRun) {
      if ((await ref.get()).get('status') === 'live') suspended.add(businessId);
    } else {
      // Only a live listing is suspended. A pending one is sent back, so a listing nobody approved can't be published.
      const takeOff = async () => {
        const was = await db.runTransaction(async (tx) => {
          const status = (await tx.get(ref)).get('status');
          if (status === 'pending') tx.update(ref, { status: 'rejected', updatedAtMs: nowMs });
          return status;
        });
        const cancelled = was === 'live' ? await suspendBusiness(db, businessId, nowMs) : null;
        if (cancelled) suspended.add(businessId);
        // A listing already off the list can still have requests waiting.
        const mine = cancelled ?? await cancelOpenRequests(db, businessId, 'founder', nowMs);
        // Told at once: if a later step fails, the next run finds nothing left to cancel.
        if (mine.length) await opts.onCancelled?.(mine);
      };
      await takeOff();
      // The bookings keep their own copy of the business's name and phone, so owners lose nothing.
      await db.runTransaction(async (tx) => {
        if ((await tx.get(ref)).exists) tx.update(ref, { phone: '', addressLine: '', about: '', team: [], updatedAtMs: nowMs });
      });
      await Promise.all(['signup', 'diary'].map((name) => ref.collection('private').doc(name).delete()));
      await pointer.delete();      // after the rest, so a run that stops halfway is finished by the next one
      await takeOff();             // a restore or approve that landed meanwhile; with the pointer gone, none can now
    }
  }
  if (!opts.dryRun) await db.doc(`admins/${uid}`).delete();
  return { suspended: [...suspended] };
}
