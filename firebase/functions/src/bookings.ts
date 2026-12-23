// Bookings: an owner asks a business for a time, the business answers, and either
// side can call it off. Every write is a callable here or in ./businessStore;
// firestore.rules lets clients neither read nor write bookings.
//
//   bookings/{id}                       a Booking (./businessRules) without its id
//   businesses/{id}/private/diary       { updatedAtMs }: written by every change that adds or moves a confirmed time
//   dogs/{dogId}/reminders/booking_{id} the appointment, while the booking is confirmed
//
// Daily limits are counted in cityQuotas/{uid}_{day}, as in ./business.

import * as functions from 'firebase-functions';
import { APP_REVIEW_TOWN, isAppReviewId } from './appReview';
import { adminUids, asRecord, bestEffort, claimDaily, cleanLine, cleanPhone, NOT_FOUND, quotaRef, requireUid, SITE, spendDaily } from './business';
import type { BusinessDeps } from './business';
import {
  BUSINESS_LIMITS, BUSINESS_TEXT, bookingWindow, expiryMs, formatBookingWhen, isFree, isHHMM, isLocalDate, isOpenStatus, nextBookingStatus,
  reminderTypeFor, slotTimes, startMs, sweepAction,
} from './businessRules';
import type { Booking, Business } from './businessRules';
import { managersOf } from './businessStore';
import { isCompleteDog } from './cityFeed';
import { isSafeDocId } from './moderation';
import { placeCityKey } from './placeKeys';
import { instantOf } from './reminderSchedule';
import type { SpotDeps } from './spots';

const HttpsError = functions.https.HttpsError;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const LOOK_AHEAD_DAYS = 14;

const CLOSED = 'This business isn’t taking bookings right now.';
const NO_BOOKING = 'We couldn’t find that booking.';
const changed = () => new HttpsError('failed-precondition', 'That booking has changed. Refresh and try again.');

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

  const confirmed = (snap: FirebaseFirestore.QuerySnapshot, except?: string) =>
    snap.docs.filter((d) => d.id !== except && d.get('status') === 'confirmed').map((d) => d.data() as Booking);

  /** The times that can be asked for on one of the business's days. */
  async function openTimes(businessId: string, b: Business, minutes: number, teamMemberId: string | null, date: string): Promise<string[]> {
    const [year, month, day] = date.split('-').map(Number);
    const midnight = instantOf({ year, month, day, hour: 0, minute: 0 }, b.timeZone);
    const busy = confirmed(await near(businessId, midnight, midnight + 25 * HOUR_MS).get());   // 25 h: the day the clocks go back
    return slotTimes({ hours: b.hours, timeZone: b.timeZone, date, minutes, teamIds: activeIds(b), teamMemberId, busy, nowMs: now() });
  }

  const diary = (businessId: string) => db.doc(`businesses/${businessId}/private/diary`);
  const reminder = (b: Booking) => db.doc(`dogs/${b.dogId}/reminders/booking_${b.id}`);

  async function bookingIn(tx: FirebaseFirestore.Transaction, bookingId: string): Promise<Booking | null> {
    const snap = await tx.get(db.doc(`bookings/${bookingId}`));
    return snap.exists ? { ...(snap.data() as Omit<Booking, 'id'>), id: snap.id } : null;
  }

  /** Every booking that could overlap a time on that local date, whatever the business's time zone. A transaction that
   *  confirms or moves a booking reads this BEFORE the booking itself: holding the booking while this query waits on
   *  another write of it hangs the emulator for 9 s (a double tap on Confirm), then fails with an error nothing retries. */
  const around = (businessId: string, localDate: string) => {
    const day = Date.parse(`${localDate}T00:00:00Z`);
    return near(businessId, day - DAY_MS, day + 2 * DAY_MS);
  };

  /** Whether a confirmed booking already has that time. Two overlapping confirms are kept apart by the read locks of the
   *  clash query `others`, which the caller runs first in the same transaction (the overlap test passes with the diary
   *  write taken out). Reading the diary here and writing it afterwards only adds one document both must touch. */
  async function taken(
    tx: FirebaseFirestore.Transaction, others: FirebaseFirestore.QuerySnapshot, b: Booking, listing: Business,
    teamMemberId: string | null, startsAtMs: number,
  ) {
    await tx.get(diary(b.businessId));
    return !isFree(confirmed(others, b.id), activeIds(listing), teamMemberId, startsAtMs, b.minutes);
  }

  /** Puts a confirmed booking on the dog's calendar, where the reminder push picks it up. Returns the reminder's id. */
  function addReminder(tx: FirebaseFirestore.Transaction, b: Booking, listing: Business): string {
    const ref = reminder(b);
    tx.set(ref, {
      label: `${b.serviceName} at ${listing.name}`, type: reminderTypeFor(listing.category), dueDate: new Date(b.startsAtMs),
      time: b.localTime, location: listing.addressLine || listing.name, timeZone: b.timeZone, createdAt: new Date(),
    });
    return ref.id;
  }

  /** Takes it off again when the booking stops being confirmed. Returns the new reminder id, which is none. */
  function dropReminder(tx: FirebaseFirestore.Transaction, b: Booking): null {
    if (b.reminderId) tx.delete(reminder(b));
    return null;
  }

  const tellOwner = (b: Booking, title: string, body: string) => bestEffort('booking push to the owner', () => sendPushToUser(b.ownerUid, {
    title, body, data: { type: 'booking', businessId: b.businessId, bookingId: b.id, dogId: b.dogId, link: `${SITE}/app/business/${b.businessId}?dog=${b.dogId}` },
  }));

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
    const on = (date: string) => openTimes(businessId, b, service.minutes, teamMemberId, date);
    if (isLocalDate(d.date)) return { date: d.date, firstDate, lastDate, times: await on(d.date) };
    // No day asked for: the first with a time open, up to two weeks ahead. A closed weekday isn't queried.
    for (let ahead = 0; ahead <= LOOK_AHEAD_DAYS; ahead++) {
      const day = new Date(Date.parse(`${firstDate}T00:00:00Z`) + ahead * DAY_MS);
      if (!b.hours[day.getUTCDay()]) continue;
      const date = day.toISOString().slice(0, 10);
      const times = await on(date);
      if (times.length) return { date, firstDate, lastDate, times };
    }
    return { date: firstDate, firstDate, lastDate, times: [] };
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
    const phone = cleanPhone(d.phone, false);
    const note = cleanLine(d.note, 'your note', BUSINESS_TEXT.note, false);

    const businessRef = db.doc(`businesses/${businessId}`);
    const listing = openListing(await businessRef.get());
    // The App Review demo account stays in the demo town: it never reaches a real business.
    if (isAppReviewId(uid) && placeCityKey(listing.city, listing.state) !== placeCityKey(APP_REVIEW_TOWN.city, APP_REVIEW_TOWN.state)) {
      throw new HttpsError('failed-precondition', 'The demo account can only book a business in the demo town.');
    }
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
    // What is still coming is listed first; declined, cancelled and finished ones after it.
    const over = (b: Booking) => b.startsAtMs <= now() || !(isOpenStatus(b.status) || b.status === 'confirmed');
    const shown = all.docs.map((x) => ({ ...(x.data() as Omit<Booking, 'id'>), id: x.id }))
      .filter((b) => (family || b.ownerUid === uid) && (businessId === null || b.businessId === businessId)
        && (isOpenStatus(b.status) || b.startsAtMs >= since))
      .sort((a, b) => Number(over(a)) - Number(over(b)) || a.startsAtMs - b.startsAtMs);
    const ids = [...new Set(shown.map((b) => b.businessId))];
    const listings = ids.length ? await db.getAll(...ids.map((id) => db.doc(`businesses/${id}`))) : [];
    const listed = new Set(listings.filter((s) => s.get('status') === 'live').map((s) => s.id));
    // The phone number and note were typed for the business: the household sees the booking, not those.
    return { bookings: shown.map((b) => ({ ...b, ...(b.ownerUid === uid ? {} : { ownerPhone: '', note: '' }), businessListed: listed.has(b.businessId) })) };
  });

  const businessBookings = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const businessId = requireId(asRecord(data).businessId);
    if ((await db.doc(`businessManagers/${uid}`).get()).get('businessId') !== businessId) throw new HttpsError('not-found', NOT_FOUND);
    // shortcut: 300 rows, declined and cancelled ones included, so the furthest ahead drop off first; page when a business nears that.
    const snap = await db.collection('bookings').where('businessId', '==', businessId)
      .where('startsAtMs', '>=', now() - 12 * HOUR_MS).orderBy('startsAtMs').limit(300).get();
    return { bookings: snap.docs.map((x) => ({ ...(x.data() as Omit<Booking, 'id'>), id: x.id })) };
  });

  const businessBookingAction = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const bookingId = requireId(d.bookingId);
    const action = d.action;
    if (action !== 'confirm' && action !== 'decline' && action !== 'propose' && action !== 'cancel') throw invalid();
    const picked = d.teamMemberId == null ? null : requireId(d.teamMemberId);
    const message = action === 'confirm' ? '' : cleanLine(d.message, 'your message', BUSINESS_TEXT.message, false);
    const { localDate, localTime } = d;
    // The new time, which only `propose` carries.
    const wanted = action === 'propose' && isLocalDate(localDate) && isHHMM(localTime) ? { localDate, localTime } : null;
    if (action === 'propose' && !wanted) throw invalid();
    // A look ahead, only to know which day to query first (see `around`); the booking is read again in the transaction.
    const ahead = (await db.doc(`bookings/${bookingId}`).get()).data() as Booking | undefined;

    const after = await db.runTransaction(async (tx) => {
      const at = now();
      const day = wanted?.localDate ?? (action === 'confirm' ? ahead?.localDate : undefined);
      const others = ahead && day ? await tx.get(around(ahead.businessId, day)) : null;
      const b = await bookingIn(tx, bookingId);
      const pointer = await tx.get(db.doc(`businessManagers/${uid}`));
      if (!b || pointer.get('businessId') !== b.businessId) throw new HttpsError('not-found', NO_BOOKING);
      const status = nextBookingStatus(b.status, action, 'business');
      if (!status) throw changed();
      // Past its start a confirmed booking is history: it can't be moved or called off.
      if (b.status === 'confirmed' && b.startsAtMs <= at) throw new HttpsError('failed-precondition', 'That time has already passed.');
      const patch: Partial<Booking> = { status, updatedAtMs: at };
      let listing: Business | undefined;

      if (action === 'confirm' || action === 'propose') {
        listing = (await tx.get(db.doc(`businesses/${b.businessId}`))).data() as Business | undefined;
        if (listing?.status !== 'live') {
          throw new HttpsError('failed-precondition', 'Your business isn’t listed right now, so it can’t take bookings. Contact GoDoggyDate.');
        }
        if (!others || (!wanted && b.localDate !== day)) throw changed();      // moved since the look ahead
        let { startsAtMs } = b;
        if (wanted) {
          const ms = startMs(wanted.localDate, wanted.localTime, listing.timeZone);
          if (ms === null) throw new HttpsError('invalid-argument', 'That time doesn’t exist that day, because the clocks change. Pick another.');
          if (ms === b.startsAtMs) throw new HttpsError('invalid-argument', 'That’s the same time. Pick a different day or time.');
          if (ms <= at || ms > at + BUSINESS_LIMITS.maxLeadDays * DAY_MS) {
            throw new HttpsError('invalid-argument', `Pick a time in the next ${BUSINESS_LIMITS.maxLeadDays} days.`);
          }
          startsAtMs = ms;
          Object.assign(patch, { ...wanted, startsAtMs, timeZone: listing.timeZone, expiresAtMs: expiryMs(at, ms), businessMessage: message });
        } else if (startsAtMs <= at) {
          throw new HttpsError('failed-precondition', 'That time has passed. Suggest another time.');
        } else if (sweepAction(b, at) === 'expire') {
          throw new HttpsError('failed-precondition', 'That request has expired. Suggest another time.');
        }
        // A team business always says who: the one asked for while they are still on it, else the manager's pick.
        const team = listing.team.filter((m) => m.active);
        const member = team.find((m) => m.id === b.teamMemberId) ?? team.find((m) => m.id === picked);
        if (team.length && !member) throw new HttpsError('invalid-argument', 'Pick who will take this booking.');
        if (member) Object.assign(patch, { teamMemberId: member.id, teamMemberName: member.name });
        if (await taken(tx, others, b, listing, member?.id ?? null, startsAtMs)) {
          throw new HttpsError('failed-precondition', `${member ? `${member.name} already has` : 'You already have'} a booking then. Suggest another time.`);
        }
        tx.set(diary(b.businessId), { updatedAtMs: at });
      } else {
        patch.businessMessage = message;
        if (action === 'cancel') patch.cancelledBy = 'business';
      }
      patch.reminderId = status === 'confirmed' && listing ? addReminder(tx, { ...b, ...patch }, listing) : dropReminder(tx, b);
      tx.update(db.doc(`bookings/${bookingId}`), patch);
      return { ...b, ...patch };
    });

    const when = formatBookingWhen(after);
    const what = `${after.dog.name}’s ${after.serviceName}`;
    const [title, body] = {
      confirm: ['Booking confirmed', `${after.businessName} confirmed ${what} on ${when}.`],
      decline: ['Booking declined', `${after.businessName} can’t take ${what} on ${when}.`],
      propose: ['New time suggested', `${after.businessName} suggested ${when} for ${what}. Accept it, or turn it down and the booking is cancelled.`],
      cancel: ['Booking cancelled', `${after.businessName} cancelled ${what} on ${when}.`],
    }[action];
    await tellOwner(after, title, body);
    return { status: after.status };
  });

  const ownerBookingAction = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const bookingId = requireId(d.bookingId);
    const action = d.action;
    if (action !== 'accept' && action !== 'cancel') throw invalid();

    const ahead = (await db.doc(`bookings/${bookingId}`).get()).data() as Booking | undefined;
    const { after, was } = await db.runTransaction(async (tx) => {
      const at = now();
      const others = ahead && action === 'accept' ? await tx.get(around(ahead.businessId, ahead.localDate)) : null;
      const b = await bookingIn(tx, bookingId);
      // Whoever made it, or looks after the dog now.
      if (!b || (b.ownerUid !== uid && !isFamily((await tx.get(db.doc(`dogs/${b.dogId}`))).data(), b.dogId, uid))) {
        throw new HttpsError('not-found', NO_BOOKING);
      }
      const status = nextBookingStatus(b.status, action, 'owner');
      if (!status) throw changed();
      if (b.startsAtMs <= at) throw new HttpsError('failed-precondition', 'That time has already passed.');
      const patch: Partial<Booking> = { status, updatedAtMs: at };
      if (action === 'accept') {
        if (sweepAction(b, at) === 'expire') {
          throw new HttpsError('failed-precondition',
            `That suggestion has expired. Cancel this one and pick another time, or call ${b.businessName} on ${b.businessPhone}.`);
        }
        const listing = openListing(await tx.get(db.doc(`businesses/${b.businessId}`)));
        if (!others || b.localDate !== ahead?.localDate) throw changed();       // moved since the look ahead
        if (await taken(tx, others, b, listing, b.teamMemberId, b.startsAtMs)) {
          throw new HttpsError('failed-precondition',
            `That time was just taken. Cancel this one and pick another, or call ${listing.name} on ${listing.phone}.`);
        }
        tx.set(diary(b.businessId), { updatedAtMs: at });
        patch.reminderId = addReminder(tx, b, listing);
      } else {
        patch.cancelledBy = 'owner';
        patch.reminderId = dropReminder(tx, b);
      }
      tx.update(db.doc(`bookings/${bookingId}`), patch);
      return { after: { ...b, ...patch }, was: b.status };
    });

    const title = action === 'accept' ? 'New time accepted' : was === 'proposed' ? 'New time turned down, booking cancelled' : 'Booking cancelled';
    await tellManagers(bookingId, after, title);
    return { status: after.status };
  });

  /** Requests nobody has answered: expired at their deadline, and flagged once after a day. Safe to run twice. */
  async function runSweep(nowMs: number): Promise<{ expired: number; nudged: number }> {
    // shortcut: reads every open request; add an index on status and expiresAtMs when there are thousands.
    const open = await db.collection('bookings').where('status', 'in', ['requested', 'proposed']).get();
    let expired = 0;
    let nudged = 0;
    for (const doc of open.docs) {
      if (!sweepAction(doc.data() as Booking, nowMs)) continue;
      // One booking that fails must not stop the rest; the next run tries it again.
      await bestEffort(`booking sweep of ${doc.id}`, async () => {
        // Read again in the transaction, so an answer that arrived since the query wins.
        const due = await db.runTransaction(async (tx) => {
          const b = await bookingIn(tx, doc.id);
          const action = b && sweepAction(b, nowMs);
          if (!b || !action) return null;
          tx.update(doc.ref, action === 'expire' ? { status: 'expired', updatedAtMs: nowMs } : { nudgedAtMs: nowMs });
          return { b, action };
        });
        if (!due) return;
        const { b, action } = due;
        if (action === 'expire') {
          expired += 1;
          // A suggestion that lapsed was waiting on the owner, so it doesn't say the business never answered.
          await tellOwner(b, b.status === 'proposed' ? `The new time from ${b.businessName} has expired` : `No answer from ${b.businessName}`,
            `Call them on ${b.businessPhone} to book.`);
          return;
        }
        nudged += 1;
        await tellManagers(b.id, b, 'A request is still waiting');
        await Promise.all((await adminUids(db)).map((uid) => bestEffort('booking nudge push to a founder', () => sendPushToUser(uid, {
          title: 'A booking request has waited a day', body: `${b.businessName} · ${formatBookingWhen(b)}`,
          data: { type: 'admin', link: `${SITE}/admin` },
        }))));
      });
    }
    // An appointment that has ended comes off the calendar, or it would read "overdue" until someone ticked it.
    const ended = (b: Booking) => b.status === 'confirmed' && !!b.reminderId && b.startsAtMs + b.minutes * MINUTE_MS <= nowMs;
    // shortcut: reads every booking that still has a reminder; index on start time when there are thousands.
    const dated = await db.collection('bookings').where('reminderId', '>', '').get();
    for (const doc of dated.docs) {
      if (!ended(doc.data() as Booking)) continue;
      await bestEffort(`clearing the reminder of ${doc.id}`, () => db.runTransaction(async (tx) => {
        const b = await bookingIn(tx, doc.id);
        if (!b || !ended(b)) return;
        // A reminder the owner moved or made repeat is theirs now: it stays on the calendar.
        const kept = (await tx.get(reminder(b))).data();
        const changed = !!kept && (!!kept.repeat || !!kept.recurrenceDays || kept.dueDate?.toMillis() !== b.startsAtMs);
        tx.update(doc.ref, { reminderId: changed ? null : dropReminder(tx, b) });
      }));
    }
    if (nudged) await bestEffort('booking sweep alert', () => deps.sendOpsAlert(`Booking requests waiting a day without an answer: ${nudged}. ${SITE}/admin`));
    return { expired, nudged };
  }

  const sweepBookings = functions.runWith({ secrets: (deps.opsSecrets ?? []).map((s) => s.name) })
    .pubsub.schedule('every 30 minutes').onRun(async () => { await runSweep(now()); });

  return { bookingSlots, requestBooking, dogBookings, businessBookings, businessBookingAction, ownerBookingAction, runSweep, sweepBookings };
}
