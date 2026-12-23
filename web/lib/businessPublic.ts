// web/lib/businessPublic.ts
// Server-only loader for the public page /b/[id]. Uses the Admin SDK (bypassing
// firestore.rules, like /pack/[id]).
//
// STRICT ALLOWLIST: never spread the document. This crosses into HTML that any
// stranger or crawler can read, so it carries what a shopfront would. It leaves
// out the team, every id but the listing's own, and anything naming an account.

import { getAdminDb } from './firebaseAdmin';
import { isBusinessCategory, validateHours } from '../../shared/business';
import type { BusinessService, WeekHours } from '../../shared/business';
import type { PlaceCategory } from '../../shared/places';

export interface PublicBusiness {
  id: string; name: string; category: PlaceCategory; about: string; phone: string;
  addressLine: string; city: string; state: string; timeZone: string; hours: WeekHours;
  services: Array<Pick<BusinessService, 'name' | 'minutes' | 'priceFromCents' | 'bookable'>>;
}

/** Null unless the listing is live; only its services that are switched on. */
export async function loadPublicBusiness(id: string): Promise<PublicBusiness | null> {
  if (!/^[A-Za-z0-9]{1,64}$/.test(id)) return null;
  try {
    const snap = await getAdminDb().doc(`businesses/${id}`).get();
    const raw = snap.data();
    if (!raw || raw.status !== 'live' || typeof raw.name !== 'string') return null;
    const services: Array<Record<string, unknown>> = Array.isArray(raw.services) ? raw.services : [];
    return {
      id: snap.id,
      name: raw.name,
      category: isBusinessCategory(raw.category) ? raw.category : 'other',
      about: String(raw.about ?? ''),
      phone: String(raw.phone ?? ''),
      addressLine: String(raw.addressLine ?? ''),
      city: String(raw.city ?? ''),
      state: String(raw.state ?? ''),
      timeZone: String(raw.timeZone ?? ''),
      // A malformed week lists no hours. The cast is for the website's non-strict type check.
      hours: (validateHours(raw.hours) as { value?: WeekHours }).value ?? [],
      services: services.filter((s) => s?.active === true).map((s) => ({
        name: String(s.name ?? ''),
        minutes: Number(s.minutes ?? 0),
        priceFromCents: typeof s.priceFromCents === 'number' ? s.priceFromCents : null,
        bookable: s.bookable === true,
      })),
    };
  } catch (error) {
    console.error('public business: failed to load', id, error);
    throw error;   // a 404 here would tell search engines a live business is gone
  }
}
