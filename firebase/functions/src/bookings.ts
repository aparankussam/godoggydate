// Bookings: an owner asks a business for a time. Every write is a callable here
// or in ./businessStore; firestore.rules lets clients neither read nor write
// bookings.
//
//   bookings/{id}   a Booking (./businessRules) without its id
//
// Daily limits are counted in cityQuotas/{uid}_{day}, as in ./business.

import * as functions from 'firebase-functions';
import { asRecord, bestEffort, claimDaily, cleanLine, NOT_FOUND, quotaRef, requireUid, SITE, spendDaily } from './business';
import type { BusinessDeps } from './business';
import {
  BUSINESS_LIMITS, BUSINESS_TEXT, bookingWindow, expiryMs, formatBookingWhen, isHHMM, isLocalDate, isOpenStatus, slotTimes, startMs,
} from './businessRules';
import type { Booking, Business } from './businessRules';
import { managersOf } from './businessStore';
import { isCompleteDog } from './cityFeed';
import { isSafeDocId } from './moderation';
import { instantOf } from './reminderSchedule';
import type { SpotDeps } from './spots';

const HttpsError = functions.https.HttpsError;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const CLOSED = 'This business isn’t taking bookings right now.';

export interface BookingDeps {
  db: FirebaseFirestore.Firestore;
  sendPushToUser: BusinessDeps['sendPushToUser'];
  sendOpsAlert: (text: string) => Promise<void>;
  now?: () => number;                       // tests set the clock; defaults to Date.now
  opsSecrets?: SpotDeps['opsSecrets'];
}

const invalid = () => new HttpsError('invalid-argument', 'Invalid request.');

function requireId(value: unknown): string {
  if (!isSafeDocId(value)) throw invalid();
  return value;
}

/** The listing, if it can take a booking. An unapproved one gives nothing away. */
function openListing(snap: FirebaseFirestore.DocumentSnapshot): Business {
  const b = snap.data() as Business | undefined;
  if (!b) throw new HttpsError('not-found', NOT_FOUND);
  if (b.status !== 'live') throw new HttpsError('failed-precondition', CLOSED);
  return b;
}

/** The service and team member (or null, for anyone) asked for, both still on offer. */
function onOffer(b: Business, serviceId: string, teamMemberId: string | null) {
  const service = b.services.find((s) => s.id === serviceId && s.active && s.bookable);
  if (!service) throw new HttpsError('failed-precondition', `That one can’t be booked here. Call ${b.name} on ${b.phone}.`);
  const member = teamMemberId === null ? null : b.team.find((m) => m.id === teamMemberId && m.active);
  if (member === undefined) throw new HttpsError('failed-precondition', 'They aren’t taking bookings right now. Pick someone else.');
  return { service, member };
}

const activeIds = (b: Business) => b.team.filter((m) => m.active).map((m) => m.id);

/** The dog's owner, or someone in its household now. */
const isFamily = (dog: FirebaseFirestore.DocumentData | undefined, dogId: string, uid: string) =>
  dogId === uid || (Array.isArray(dog?.householdMemberIds) && dog.householdMemberIds.includes(uid));

export function makeBookingFunctions(deps: BookingDeps) {
  const { db, sendPushToUser } = deps;
  const now = deps.now ?? Date.now;

  /** A business's bookings that start close enough to overlap [fromMs, toMs). The one composite index; status is filtered in code. */
  const near = (businessId: string, fromMs: number, toMs: number) => db.collection('bookings')
    .where('businessId', '==', businessId)
    .where('startsAtMs', '>=', fromMs - BUSINESS_LIMITS.maxServiceMinutes * MINUTE_MS)
    .where('startsAtMs', '<', toMs);

  const confirmed = (snap: FirebaseFirestore.QuerySnapshot) =>
    snap.docs.filter((d) => d.get('status') === 'confirmed').map((d) => d.data() as Booking);

  /** The times that can be asked for on one of the business's days. */
  async function openTimes(businessId: string, b: Business, minutes: number, teamMemberId: string | null, date: string): Promise<string[]> {
    const [year, month, day] = date.split('-').map(Number);
    const midnight = instantOf({ year, month, day, hour: 0, minute: 0 }, b.timeZone);
    const busy = confirmed(await near(businessId, midnight, midnight + 25 * HOUR_MS).get());   // 25 h: the day the clocks go back
    return slotTimes({ hours: b.hours, timeZone: b.timeZone, date, minutes, teamIds: activeIds(b), teamMemberId, busy, nowMs: now() });
  }

  async function tellManagers(bookingId: string, b: Omit<Booking, 'id'>, title: string) {
    let managers: string[] = [];
    await bestEffort('booking: reading managers', async () => { managers = await managersOf(db, b.businessId); });
    await Promise.all(managers.map((uid) => bestEffort('booking push to the business', () => sendPushToUser(uid, {
      title, body: `${b.dog.name} · ${b.serviceName} · ${formatBookingWhen(b)}`,
      data: { type: 'businessBooking', businessId: b.businessId, bookingId, link: `${SITE}/business/manage?tab=bookings` },
    }))));
  }

  const bookingSlots = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const businessId = requireId(d.businessId);
    const serviceId = requireId(d.serviceId);
    const teamMemberId = d.teamMemberId == null ? null : requireId(d.teamMemberId);
    if (d.date != null && !isLocalDate(d.date)) throw invalid();
    await claimDaily(db, uid, 'slotLookups', BUSINESS_LIMITS.slotLookupsPerDay, now());
    const b = openListing(await db.doc(`businesses/${businessId}`).get());
    const { service } = onOffer(b, serviceId, teamMemberId);
    const { firstDate, lastDate } = bookingWindow(now(), b.timeZone);
    const date = isLocalDate(d.date) ? d.date : firstDate;
    return { date, firstDate, lastDate, times: await openTimes(businessId, b, service.minutes, teamMemberId, date) };
  });

  const requestBooking = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const businessId = requireId(d.businessId);
    const serviceId = requireId(d.serviceId);
    const teamMemberId = d.teamMemberId == null ? null : requireId(d.teamMemberId);
    const dogId = requireId(d.dogId);
    const { localDate, localTime } = d;
    if (!isLocalDate(localDate) || !isHHMM(localTime)) throw invalid();
    const dog = (await db.doc(`dogs/${dogId}`).get()).data();
    if (!dog || !isFamily(dog, dogId, uid)) throw new HttpsError('permission-denied', 'You can only book for your own dog.');
    if (!isCompleteDog(dog)) throw new HttpsError('failed-precondition', 'Finish your dog’s profile first.');
    if (d.consent !== true) throw new HttpsError('failed-precondition', 'Tick the box to share your details with the business.');
    const firstName = cleanLine(d.firstName, 'your first name', BUSINESS_TEXT.personName, true);
    const phone = cleanLine(d.phone, 'a phone number', BUSINESS_TEXT.phone, false);
    const note = cleanLine(d.note, 'your note', BUSINESS_TEXT.note, false);

    const businessRef = db.doc(`businesses/${businessId}`);
    const listing = openListing(await businessRef.get());
    const { service: asked } = onOffer(listing, serviceId, teamMemberId);
    const startsAtMs = startMs(localDate, localTime, listing.timeZone);
    if (startsAtMs === null || !(await openTimes(businessId, listing, asked.minutes, teamMemberId, localDate)).includes(localTime)) {
      throw new HttpsError('failed-precondition', 'That time isn’t open any more. Pick another.');
    }

    const ref = db.collection('bookings').doc();
    const booking = await db.runTransaction(async (tx) => {
      const at = now();
      // The query first, then the documents: read the other way round, two overlapping calls can hang the emulator
      // for 9 s and then fail with an error the SDK does not retry.
      const mine = await tx.get(db.collection('bookings').where('ownerUid', '==', uid));
      const [current, quota] = await Promise.all([tx.get(businessRef), tx.get(quotaRef(db, uid, at))]);
      // The status is read again here, so a suspension can't slip in between the checks above and this write.
      const b = openListing(current);
      const { service, member } = onOffer(b, serviceId, teamMemberId);
      const open = mine.docs.filter((x) => x.get('businessId') === businessId && isOpenStatus(x.get('status')));
      if (open.some((x) => x.get('dogId') === dogId && x.get('startsAtMs') === startsAtMs)) {
        throw new HttpsError('already-exists', 'You’ve already asked for that time.');
      }
      if (open.length >= BUSINESS_LIMITS.openRequestsPerBusiness) {
        throw new HttpsError('resource-exhausted',
          `You already have ${BUSINESS_LIMITS.openRequestsPerBusiness} requests waiting with ${b.name}. Call them on ${b.phone}.`);
      }
      spendDaily(tx, quota, uid, 'bookingRequests', BUSINESS_LIMITS.requestsPerDay, at,
        `You’ve sent ${BUSINESS_LIMITS.requestsPerDay} booking requests today. Try again tomorrow, or call ${b.name} on ${b.phone}.`);
      const made: Omit<Booking, 'id'> = {
        businessId, businessName: b.name, businessPhone: b.phone, serviceId, serviceName: service.name, minutes: service.minutes,
        teamMemberId: member?.id ?? null, teamMemberName: member?.name ?? null,
        ownerUid: uid, dogId, startsAtMs, localDate, localTime, timeZone: listing.timeZone,
        status: 'requested', ownerFirstName: firstName, ownerPhone: phone, note, businessMessage: '',
        dog: { name: dog.name, breed: dog.breed, size: dog.size, age: dog.age },
        consentAtMs: at, reminderId: null, cancelledBy: null, expiresAtMs: expiryMs(at, startsAtMs), nudgedAtMs: null,
        createdAtMs: at, updatedAtMs: at,
      };
      tx.create(ref, made);
      return made;
    });
    await tellManagers(ref.id, booking, 'New booking request');
    return { bookingId: ref.id };
  });

  const dogBookings = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const dogId = requireId(d.dogId);
    const businessId = d.businessId == null ? null : requireId(d.businessId);
    const [dog, all] = await Promise.all([db.doc(`dogs/${dogId}`).get(), db.collection('bookings').where('dogId', '==', dogId).get()]);
    const family = isFamily(dog.data(), dogId, uid);
    const since = now() - DAY_MS;
    const shown = all.docs.map((x) => ({ ...(x.data() as Omit<Booking, 'id'>), id: x.id }))
      .filter((b) => (family || b.ownerUid === uid) && (businessId === null || b.businessId === businessId)
        && (isOpenStatus(b.status) || b.startsAtMs >= since))
      .sort((a, b) => a.startsAtMs - b.startsAtMs);
    const ids = [...new Set(shown.map((b) => b.businessId))];
    const listings = ids.length ? await db.getAll(...ids.map((id) => db.doc(`businesses/${id}`))) : [];
    const listed = new Set(listings.filter((s) => s.get('status') === 'live').map((s) => s.id));
    return { bookings: shown.map((b) => ({ ...b, businessListed: listed.has(b.businessId) })) };
  });

  return { bookingSlots, requestBooking, dogBookings };
}
