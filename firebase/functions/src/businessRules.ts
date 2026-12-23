// firebase/functions/src/businessRules.ts
// MIRROR of shared/business.ts. Do not edit this copy by hand.
//
// The functions deploy uploads only firebase/functions, so this package can't
// import ../../shared. Everything from the first export line down is
// byte-identical to shared/business.ts; shared/serverMirrors.test.ts fails if
// the two drift.

import { instantOf, wallTimeIn } from './reminderSchedule';
import type { WallTime } from './reminderSchedule';
import type { PlaceCategory } from './placeKeys';

export const BUSINESS_LIMITS = {
  services: 50, team: 50, openRequestsPerBusiness: 5, requestsPerDay: 20,
  signupsPerDay: 3, slotLookupsPerDay: 200, testPushesPerDay: 10,
  minLeadMinutes: 120, maxLeadDays: 90, slotStepMinutes: 30,
  expireAfterHours: 48, nudgeAfterHours: 24, maxServiceMinutes: 480,
} as const;
// addressLine is 120 because a reminder's location is capped there in firestore.rules.
export const BUSINESS_TEXT = { name: 80, about: 600, phone: 20, addressLine: 120, city: 60, state: 30, personName: 60, role: 40, serviceName: 60, teamName: 40, note: 500, message: 300 } as const;
export const BUSINESS_CATEGORIES: PlaceCategory[] = ['vet', 'groomer', 'daycare', 'trainer', 'petstore', 'sitter', 'other'];
export function isBusinessCategory(v: unknown): v is PlaceCategory {
  return typeof v === 'string' && (BUSINESS_CATEGORIES as string[]).includes(v);
}

export type BusinessStatus = 'pending' | 'live' | 'rejected' | 'suspended';
export interface BusinessTeamMember { id: string; name: string; active: boolean }
export interface BusinessService { id: string; name: string; minutes: number; priceFromCents: number | null; bookable: boolean; active: boolean }
export type DayHours = { open: string; close: string } | null;   // 'HH:MM'; null is closed
export type WeekHours = DayHours[];                              // 7 entries, index 0 is Sunday
export interface Business {
  id: string; name: string; category: PlaceCategory; placeId: string; placeIds: string[]; spotId: string | null;
  about: string; phone: string; addressLine: string; city: string; state: string; timeZone: string;
  status: BusinessStatus; rejectReason: string | null;
  team: BusinessTeamMember[]; services: BusinessService[]; hours: WeekHours; createdAtMs: number; updatedAtMs: number;
}
export type BookingStatus = 'requested' | 'confirmed' | 'declined' | 'proposed' | 'cancelled' | 'expired';
export interface Booking {
  id: string; businessId: string; businessName: string; businessPhone: string;
  serviceId: string; serviceName: string; minutes: number; teamMemberId: string | null; teamMemberName: string | null;
  ownerUid: string; dogId: string; startsAtMs: number; localDate: string; localTime: string; timeZone: string;
  status: BookingStatus; ownerFirstName: string; ownerPhone: string; note: string; businessMessage: string;
  dog: { name: string; breed: string; size: string; age: string };
  consentAtMs: number; reminderId: string | null; cancelledBy: 'owner' | 'business' | 'founder' | null;
  expiresAtMs: number | null; nudgedAtMs: number | null; createdAtMs: number; updatedAtMs: number;
}
export interface BusySpan { startsAtMs: number; minutes: number; teamMemberId: string | null }
export type BookingAction = 'confirm' | 'decline' | 'propose' | 'accept' | 'cancel' | 'expire';
export type BookingActor = 'owner' | 'business' | 'system';
type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const MINUTE_MS = 60_000;

export function isHHMM(v: unknown): v is string {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

export function isLocalDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** A number someone could dial: 7 to 15 digits with only the usual punctuation between them. */
export function isPhone(v: unknown): v is string {
  if (typeof v !== 'string' || !/^[0-9+().\-\s]+$/.test(v)) return false;
  const digits = v.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15;
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function validateHours(v: unknown): Checked<WeekHours> {
  if (!Array.isArray(v) || v.length !== 7) return { ok: false, message: 'Opening hours need an entry for each day of the week.' };
  const value: WeekHours = [];
  for (const day of v) {
    if (day === null) { value.push(null); continue; }
    if (!isRecord(day) || !isHHMM(day.open) || !isHHMM(day.close)) return { ok: false, message: 'Opening and closing times need to look like 09:00.' };
    if (toMinutes(day.open) >= toMinutes(day.close)) return { ok: false, message: 'Each day needs to open before it closes.' };
    value.push({ open: day.open, close: day.close });
  }
  return { ok: true, value };
}

function checkId(v: unknown, seen: Set<string>): string | null {
  if (typeof v !== 'string' || v.length > 40 || (v !== '' && seen.has(v))) return null;
  if (v !== '') seen.add(v);
  return v;
}

export function validateServices(v: unknown): Checked<BusinessService[]> {
  if (!Array.isArray(v)) return { ok: false, message: 'Services need to be a list.' };
  if (v.length > BUSINESS_LIMITS.services) return { ok: false, message: `You can add up to ${BUSINESS_LIMITS.services} services.` };
  const seen = new Set<string>();
  const value: BusinessService[] = [];
  for (const s of v) {
    if (!isRecord(s)) return { ok: false, message: 'Each service needs details.' };
    const id = checkId(s.id, seen);
    if (id === null) return { ok: false, message: 'Each service needs its own id.' };
    const name = typeof s.name === 'string' ? s.name.trim() : '';
    if (!name) return { ok: false, message: 'Add a name for each service.' };
    if (name.length > BUSINESS_TEXT.serviceName) return { ok: false, message: `Service names can be up to ${BUSINESS_TEXT.serviceName} characters.` };
    const minutes = s.minutes;
    if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 5 || minutes > BUSINESS_LIMITS.maxServiceMinutes || minutes % 5 !== 0)
      return { ok: false, message: `A service takes 5 to ${BUSINESS_LIMITS.maxServiceMinutes} minutes, in steps of 5.` };
    const price = s.priceFromCents;
    if (price !== null && (typeof price !== 'number' || !Number.isInteger(price) || price < 0 || price > 1_000_000))
      return { ok: false, message: 'A price needs to be a whole number of cents, or left blank.' };
    if (typeof s.bookable !== 'boolean' || typeof s.active !== 'boolean') return { ok: false, message: 'Each service needs to be on or off.' };
    value.push({ id, name, minutes, priceFromCents: price as number | null, bookable: s.bookable, active: s.active });
  }
  return { ok: true, value };
}

export function validateTeam(v: unknown): Checked<BusinessTeamMember[]> {
  if (!Array.isArray(v)) return { ok: false, message: 'The team needs to be a list.' };
  if (v.length > BUSINESS_LIMITS.team) return { ok: false, message: `You can add up to ${BUSINESS_LIMITS.team} team members.` };
  const seen = new Set<string>();
  const value: BusinessTeamMember[] = [];
  for (const m of v) {
    if (!isRecord(m)) return { ok: false, message: 'Each team member needs details.' };
    const id = checkId(m.id, seen);
    if (id === null) return { ok: false, message: 'Each team member needs their own id.' };
    const name = typeof m.name === 'string' ? m.name.trim() : '';
    if (!name) return { ok: false, message: 'Add a name for each team member.' };
    if (name.length > BUSINESS_TEXT.teamName) return { ok: false, message: `Team names can be up to ${BUSINESS_TEXT.teamName} characters.` };
    if (typeof m.active !== 'boolean') return { ok: false, message: 'Each team member needs to be on or off.' };
    value.push({ id, name, active: m.active });
  }
  return { ok: true, value };
}

/** The instant of a local date and time, or null when that wall time is skipped by a clock change. */
export function startMs(localDate: string, localTime: string, timeZone: string): number | null {
  if (!isLocalDate(localDate) || !isHHMM(localTime)) return null;
  const wall: WallTime = {
    year: Number(localDate.slice(0, 4)), month: Number(localDate.slice(5, 7)), day: Number(localDate.slice(8)),
    hour: Number(localTime.slice(0, 2)), minute: Number(localTime.slice(3)),
  };
  const ms = instantOf(wall, timeZone);
  const back = wallTimeIn(ms, timeZone);
  const same = back.year === wall.year && back.month === wall.month && back.day === wall.day && back.hour === wall.hour && back.minute === wall.minute;
  return same ? ms : null;
}

const localDateOf = (ms: number, timeZone: string) => {
  const w = wallTimeIn(ms, timeZone);
  return `${String(w.year).padStart(4, '0')}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
};

export function bookingWindow(nowMs: number, timeZone: string): { firstDate: string; lastDate: string } {
  return { firstDate: localDateOf(nowMs, timeZone), lastDate: localDateOf(nowMs + BUSINESS_LIMITS.maxLeadDays * DAY_MS, timeZone) };
}

export function isFree(busy: BusySpan[], teamIds: string[], teamMemberId: string | null, startsAtMs: number, minutes: number): boolean {
  const end = startsAtMs + minutes * MINUTE_MS;
  const clash = (s: BusySpan) => s.startsAtMs < end && startsAtMs < s.startsAtMs + s.minutes * MINUTE_MS;
  if (teamIds.length === 0) return !busy.some(clash);
  // Nobody named on a booking (made before there was a team): it could be anyone's, so it holds the time for all of them.
  if (busy.some((s) => s.teamMemberId === null && clash(s))) return false;
  const free = teamIds.filter((id) => !busy.some((s) => s.teamMemberId === id && clash(s)));
  if (teamMemberId !== null && teamIds.includes(teamMemberId) && !free.includes(teamMemberId)) return false;
  // Someone who has left still has bookings to be done: each one takes one of the people who are free.
  return free.length > busy.filter((s) => s.teamMemberId !== null && !teamIds.includes(s.teamMemberId) && clash(s)).length;
}

export function slotTimes(o: { hours: WeekHours; timeZone: string; date: string; minutes: number; teamIds: string[]; teamMemberId: string | null; busy: BusySpan[]; nowMs: number }): string[] {
  if (!isLocalDate(o.date)) return [];
  const day = o.hours[new Date(`${o.date}T00:00:00Z`).getUTCDay()];
  if (!day) return [];
  const earliest = o.nowMs + BUSINESS_LIMITS.minLeadMinutes * MINUTE_MS;
  const latest = o.nowMs + BUSINESS_LIMITS.maxLeadDays * DAY_MS;
  const out: string[] = [];
  for (let m = toMinutes(day.open); m + o.minutes <= toMinutes(day.close); m += BUSINESS_LIMITS.slotStepMinutes) {
    const time = toHHMM(m);
    const ms = startMs(o.date, time, o.timeZone);
    if (ms === null || ms < earliest || ms > latest || !isFree(o.busy, o.teamIds, o.teamMemberId, ms, o.minutes)) continue;
    out.push(time);
  }
  return out;
}

const TRANSITIONS: Record<BookingActor, Partial<Record<BookingStatus, Partial<Record<BookingAction, BookingStatus>>>>> = {
  owner: {
    requested: { cancel: 'cancelled' },
    proposed: { accept: 'confirmed', cancel: 'cancelled' },
    confirmed: { cancel: 'cancelled' },
  },
  business: {
    requested: { confirm: 'confirmed', decline: 'declined', propose: 'proposed' },
    proposed: { cancel: 'cancelled' },
    confirmed: { propose: 'proposed', cancel: 'cancelled' },
  },
  system: {
    requested: { cancel: 'cancelled', expire: 'expired' },
    proposed: { cancel: 'cancelled', expire: 'expired' },
  },
};

export function nextBookingStatus(status: BookingStatus, action: BookingAction, actor: BookingActor): BookingStatus | null {
  const own = (o: object | undefined, k: string) => o !== undefined && Object.prototype.hasOwnProperty.call(o, k);
  if (!own(TRANSITIONS, actor)) return null;
  const byStatus = TRANSITIONS[actor];
  if (!own(byStatus, status)) return null;
  const byAction = byStatus[status];
  return own(byAction, action) ? byAction![action] ?? null : null;
}

export function isOpenStatus(status: BookingStatus): boolean {
  return status === 'requested' || status === 'proposed';
}

export function expiryMs(sinceMs: number, startsAtMs: number): number {
  return Math.min(sinceMs + BUSINESS_LIMITS.expireAfterHours * HOUR_MS, startsAtMs);
}

export function sweepAction(b: Pick<Booking, 'status' | 'createdAtMs' | 'expiresAtMs' | 'nudgedAtMs'>, nowMs: number): 'expire' | 'nudge' | null {
  if (isOpenStatus(b.status) && b.expiresAtMs !== null && b.expiresAtMs <= nowMs) return 'expire';
  if (b.status === 'requested' && b.nudgedAtMs === null && nowMs - b.createdAtMs >= BUSINESS_LIMITS.nudgeAfterHours * HOUR_MS) return 'nudge';
  return null;
}

/** Requests the business has left for a day or more: how many, and how many hours the oldest has waited. */
export function lateRequests(bookings: Pick<Booking, 'status' | 'createdAtMs'>[], nowMs: number): { count: number; hours: number } {
  const waits = bookings.filter((b) => b.status === 'requested').map((b) => Math.floor((nowMs - b.createdAtMs) / HOUR_MS))
    .filter((hours) => hours >= BUSINESS_LIMITS.nudgeAfterHours);
  return { count: waits.length, hours: Math.max(0, ...waits) };
}

export function reminderTypeFor(category: PlaceCategory): 'grooming' | 'vet_visit' | 'custom' {
  return category === 'groomer' ? 'grooming' : category === 'vet' ? 'vet_visit' : 'custom';
}

export function formatFromPrice(cents: number | null): string {
  if (cents === null) return '';
  return `from $${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'HH:MM' as people say it: '9:00 am'. */
export function formatClock(hhmm: string): string {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 === 0 ? 12 : h % 12}:${hhmm.slice(3, 5)} ${h < 12 ? 'am' : 'pm'}`;
}

const US_TIME_ZONES: Record<string, string> = {
  'America/New_York': 'Eastern time', 'America/Chicago': 'Central time', 'America/Denver': 'Mountain time', 'America/Phoenix': 'Arizona time',
  'America/Los_Angeles': 'Pacific time', 'America/Anchorage': 'Alaska time', 'Pacific/Honolulu': 'Hawaii time',
};

/** A zone id as people say it: 'Central time', or the city for one off the list, 'Detroit time'. */
export function timeZoneName(zone: string): string {
  return US_TIME_ZONES[zone] ?? `${zone.slice(zone.lastIndexOf('/') + 1).replace(/_/g, ' ')} time`;
}

/** Whether two zones show the same clock all year, as America/Detroit and America/New_York do. */
export function sameClock(a: string, b: string): boolean {
  const year = (zone: string) => [0, 6].map((month) => new Intl.DateTimeFormat('en-US', { timeZone: zone, day: 'numeric', hour: 'numeric', hourCycle: 'h23' })
    .format(Date.UTC(2027, month, 15, 12))).join();
  return a === b || year(a) === year(b);
}

/** A device's zone as a business would pick it: the US zone with the same clock, if there is one. */
export function usTimeZone(zone: string): string {
  return Object.keys(US_TIME_ZONES).find((us) => sameClock(us, zone)) ?? zone;
}

/** What a business picks from: the US zones, plus `zone` when it is none of them. */
export function timeZoneChoices(zone: string): string[] {
  return [...new Set([...Object.keys(US_TIME_ZONES), zone])];
}

// Built by hand so the text is the same on every machine and time zone.
export function formatBookingWhen(b: Pick<Booking, 'localDate' | 'localTime'>): string {
  const d = new Date(`${b.localDate}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} · ${formatClock(b.localTime)}`;
}
