// mobile/lib/business.ts
// Client wiring for booking a business (see firebase/functions/src/bookings.ts):
// the listing is read from Firestore, everything else is a callable because
// clients can't read `bookings`. Name, phone and address are what the business typed.

import { doc, getDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebase } from './firebase';
import { sameClock } from '../../shared/business';
import type { Booking, BookingStatus, Business } from '../../shared/business';

function callable<Req, Res>(name: string) {
  return async (input: Req) =>
    (await httpsCallable<Req, Res>(getFunctions(getFirebase().app, 'us-central1'), name)(input)).data;
}

export type DogBooking = Booking & { businessListed: boolean };
export interface BookingSlots { date: string; firstDate: string; lastDate: string; times: string[] }
export interface BookingRequestInput {
  businessId: string; serviceId: string; teamMemberId: string | null; dogId: string;
  localDate: string; localTime: string; firstName: string; phone: string; note: string; consent: true;
}
type SlotsInput = { businessId: string; serviceId: string; teamMemberId: string | null; date: string | null };

/** One business; null when it is missing or this account can't read it (only live ones are public). */
export async function getBusiness(businessId: string): Promise<Business | null> {
  if (!businessId || businessId.includes('/')) return null; // ids arrive from links
  try {
    const snap = await getDoc(doc(getFirebase().db, 'businesses', businessId));
    return snap.exists() ? ({ ...snap.data(), id: snap.id } as Business) : null;
  } catch (error) {
    if ((error as { code?: string }).code === 'permission-denied') return null;
    throw error;
  }
}

export const bookingSlots = callable<SlotsInput, BookingSlots>('bookingSlots');
export const requestBooking = callable<BookingRequestInput, { bookingId: string }>('requestBooking');
export const dogBookings = (dogId: string, businessId?: string) =>
  callable<{ dogId: string; businessId: string | null }, { bookings: DogBooking[] }>('dogBookings')({ dogId, businessId: businessId ?? null });
export const ownerBookingAction = (bookingId: string, action: 'accept' | 'cancel') =>
  callable<{ bookingId: string; action: 'accept' | 'cancel' }, { status: BookingStatus }>('ownerBookingAction')({ bookingId, action });

/** Booking times are the business's own clock; screens say so when this phone is somewhere else. */
export const otherZone = (timeZone: string) => !sameClock(Intl.DateTimeFormat().resolvedOptions().timeZone, timeZone);
