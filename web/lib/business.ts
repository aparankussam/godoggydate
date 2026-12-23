'use client';
// web/lib/business.ts
// Client wiring for business booking (see firebase/functions/src): reads come
// from Firestore, every write is a callable. Name, phone and address are what
// the business typed, never copied from an Apple lookup.

import { doc, onSnapshot } from 'firebase/firestore';
import type { DocumentData, Unsubscribe } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebase } from '../shared/utils/firebase';
import { getUserDogProfile, isProfileComplete } from './auth';
import { getHouseholdDogsForUser } from './household';
import type { SpotPick } from './spots';
import { sameClock } from '../../shared/business';
import type { Booking, BookingStatus, Business, BusinessStatus } from '../../shared/business';
import type { PlaceCategory } from '../../shared/places';

function callable<Req, Res>(name: string) {
  return async (data: Req) => (await httpsCallable<Req, Res>(getFunctions(getFirebase().app, 'us-central1'), name)(data)).data;
}

export type CreateBusinessInput = SpotPick & {
  category: PlaceCategory; name: string; city: string; state: string; phone: string;
  yourName: string; role: string; timeZone: string; agree: true;
};
export type UpdateBusinessInput = { businessId: string } &
  Partial<Pick<Business, 'name' | 'about' | 'phone' | 'addressLine' | 'city' | 'state' | 'timeZone' | 'hours' | 'services' | 'team'>>;

export const createBusiness = (input: CreateBusinessInput) => callable<CreateBusinessInput, { businessId: string }>('createBusiness')(input);
export const updateBusiness = (input: UpdateBusinessInput) => callable<UpdateBusinessInput, { ok: true }>('updateBusiness')(input);
export const resubmitBusiness = (businessId: string) => callable<{ businessId: string }, { ok: true }>('resubmitBusiness')({ businessId });
export const sendBusinessTestPush = () => callable<Record<string, never>, { ok: true }>('sendBusinessTestPush')({});

// The founder's page; the server checks admins/{uid} on every call (firebase/functions/src/business.ts).
/** A coming booking. The owner's name, phone and note are for the business only, so they never come here. */
export type AdminBooking = Pick<Booking, 'id' | 'serviceName' | 'localDate' | 'localTime' | 'status' | 'createdAtMs'> & { dogName: string };
export interface AdminBusiness {
  business: Business; managerName: string; managerRole: string; managerEmail: string | null; notificationsOn: boolean; bookings: AdminBooking[];
}
export type AdminList = Record<BusinessStatus, AdminBusiness[]>;
export type AdminAction = 'approve' | 'reject' | 'suspend' | 'restore';
export const adminBusinesses = () => callable<Record<string, never>, AdminList>('adminBusinesses')({});
/** `updatedAtMs` is the listing the founder is looking at: the server refuses the save if it has changed since. */
export type AdminUpdateInput = UpdateBusinessInput & { updatedAtMs: number; category?: PlaceCategory };
export const adminUpdateBusiness = (input: AdminUpdateInput) => callable<AdminUpdateInput, { ok: true }>('adminUpdateBusiness')(input);
export const adminBusinessAction = (businessId: string, action: AdminAction, updatedAtMs: number, reason?: string) =>
  callable<{ businessId: string; action: AdminAction; updatedAtMs: number; reason?: string }, { status: BusinessStatus; spotId: string | null; spotRemoved: boolean }>('adminBusinessAction')({ businessId, action, updatedAtMs, reason });

const withId = (id: string, data: DocumentData) => ({ ...data, id }) as Business;

/** The business this account manages, or null; kept up to date. The pointer businessManagers/{uid} names it: a listing never holds its manager's account id. */
export function watchMyBusiness(uid: string, next: (b: Business | null) => void, fail: (e: unknown) => void): Unsubscribe {
  const { db } = getFirebase();
  let watching: string | null | undefined;          // the business id being listened to; undefined until the pointer is first read
  let stopBusiness: Unsubscribe = () => {};
  const stopPointer = onSnapshot(doc(db, 'businessManagers', uid), (snap) => {
    const businessId: string | null = snap.get('businessId') ?? null;     // no pointer, no business
    if (businessId === watching) return;
    watching = businessId;
    stopBusiness();
    if (!businessId) { stopBusiness = () => {}; next(null); return; }
    stopBusiness = onSnapshot(doc(db, 'businesses', businessId), (b) => next(b.exists() ? withId(b.id, b.data()) : null), fail);
  }, fail);
  return () => { stopPointer(); stopBusiness(); };
}

/** One business; null when it is missing or this account can't read it. */
export function watchBusiness(businessId: string, next: (b: Business | null) => void, fail: (e: unknown) => void): Unsubscribe {
  return onSnapshot(doc(getFirebase().db, 'businesses', businessId),
    (snap) => next(snap.exists() ? withId(snap.id, snap.data()) : null),
    (e) => { if ((e as { code?: string }).code === 'permission-denied') next(null); else fail(e); });
}

// Booking. `bookings` can't be read from a client, so everything goes through these (firebase/functions/src/bookings.ts).
export type DogBooking = Booking & { businessListed: boolean };
export interface BookingSlots { date: string; firstDate: string; lastDate: string; times: string[] }
export interface BookingRequestInput {
  businessId: string; serviceId: string; teamMemberId: string | null; dogId: string;
  localDate: string; localTime: string; firstName: string; phone: string; note: string; consent: true;
}
type SlotsInput = { businessId: string; serviceId: string; teamMemberId: string | null; date: string | null };
export const bookingSlots = (input: SlotsInput) => callable<SlotsInput, BookingSlots>('bookingSlots')(input);
export const requestBooking = (input: BookingRequestInput) => callable<BookingRequestInput, { bookingId: string }>('requestBooking')(input);
export const dogBookings = (dogId: string, businessId?: string) =>
  callable<{ dogId: string; businessId: string | null }, { bookings: DogBooking[] }>('dogBookings')({ dogId, businessId: businessId ?? null });
export const ownerBookingAction = (bookingId: string, action: 'accept' | 'cancel') =>
  callable<{ bookingId: string; action: 'accept' | 'cancel' }, { status: BookingStatus }>('ownerBookingAction')({ bookingId, action });

// The business's side. `teamMemberId` is only read when the booking names nobody who is still on the team.
export type BusinessBookingAction =
  | { action: 'confirm'; teamMemberId: string | null }
  | { action: 'propose'; teamMemberId: string | null; localDate: string; localTime: string; message: string }
  | { action: 'decline' | 'cancel'; message: string };
export const businessBookings = (businessId: string) => callable<{ businessId: string }, { bookings: Booking[] }>('businessBookings')({ businessId });
export const businessBookingAction = (bookingId: string, input: BusinessBookingAction) =>
  callable<{ bookingId: string } & BusinessBookingAction, { status: BookingStatus }>('businessBookingAction')({ bookingId, ...input });

/** The dog this account books for: its own finished one, else the first dog of a household it is in. */
export async function bookingDogFor(uid: string, wanted?: string | null): Promise<{ dogId: string; name: string } | 'not-shared' | null> {
  const own = await getUserDogProfile(uid);
  const mine = own && isProfileComplete(own) ? { dogId: uid, name: own.name } : null;
  if (mine && (!wanted || wanted === uid)) return mine;
  const household = (await getHouseholdDogsForUser(uid)).map((d) => ({ dogId: d.dogId, name: d.profile.name }));
  // A named dog is never swapped for another one.
  if (wanted && wanted !== uid) return household.find((d) => d.dogId === wanted) ?? 'not-shared';
  return household[0] ?? null;
}

/** Booking times are the business's own clock; screens say so when this device is somewhere else. */
export const otherZone = (timeZone: string) => !sameClock(Intl.DateTimeFormat().resolvedOptions().timeZone, timeZone);
