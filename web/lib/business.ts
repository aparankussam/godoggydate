'use client';
// web/lib/business.ts
// Client wiring for business booking (see firebase/functions/src): reads come
// from Firestore, every write is a callable. Name, phone and address are what
// the business typed, never copied from an Apple lookup.

import { doc, onSnapshot } from 'firebase/firestore';
import type { DocumentData, Unsubscribe } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebase } from '../shared/utils/firebase';
import type { SpotPick } from './spots';
import type { Business } from '../../shared/business';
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
