// shared/packHostView.ts
// Pure text for the host's "Your Pack Day" screen, shared by web and iPhone.
// Wall-clock arithmetic only: no Intl, no time zones.

import { CHECKIN_OPENS_BEFORE_MS } from './packDay';
import { temperamentLabel } from './temperament';

function clock(totalMin: number): { text: string; pm: boolean } {
  const m = ((totalMin % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const min = m % 60;
  return { text: `${h % 12 || 12}${min ? `:${String(min).padStart(2, '0')}` : ''}`, pm: h >= 12 };
}

function parse(localTime: string): number | null {
  const [h, m] = localTime.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/** "9 to 10 AM", "11:30 AM to 12:30 PM". Empty string for a bad time. */
export function timeSpan(localTime: string, durationMinutes: number): string {
  const start = parse(localTime);
  if (start === null) return '';
  const a = clock(start);
  const b = clock(start + durationMinutes);
  const ap = a.pm ? 'PM' : 'AM';
  const bp = b.pm ? 'PM' : 'AM';
  return ap === bp ? `${a.text} to ${b.text} ${bp}` : `${a.text} ${ap} to ${b.text} ${bp}`;
}

/** When check-in opens ("8:30 AM"): the start time minus CHECKIN_OPENS_BEFORE_MS. */
export function checkinTime(localTime: string): string {
  const start = parse(localTime);
  if (start === null) return '';
  const c = clock(start - CHECKIN_OPENS_BEFORE_MS / 60_000);
  return `${c.text} ${c.pm ? 'PM' : 'AM'}`;
}

/** "45 min", "17 hours" (under 48 hours), "3 days", or "Now" once it has started. */
export function startsIn(startsAtMs: number, nowMs: number): string {
  const diff = startsAtMs - nowMs;
  if (diff <= 0) return 'Now';
  const hours = diff / 3_600_000;
  if (hours < 1) return `${Math.max(1, Math.round(diff / 60_000))} min`;
  if (hours < 48) {
    const h = Math.round(hours);
    return `${h} ${h === 1 ? 'hour' : 'hours'}`;
  }
  return `${Math.floor(hours / 24)} days`;
}

const CAUTION = /reactive|shy|nervous|anxious|fearful|careful|leash/i;

/** One short tag from the dog's own profile: a caution if it lists one, else its first temperament. */
export function attendeeTag(dog: { temperament?: unknown }): string | null {
  const raw = Array.isArray(dog.temperament) ? dog.temperament : [];
  const all = raw.filter((t): t is string => typeof t === 'string' && t.trim() !== '').map((t) => temperamentLabel(t).trim());
  const tag = all.find((t) => CAUTION.test(t)) ?? all[0];
  return tag ? (tag.length > 26 ? `${tag.slice(0, 25)}…` : tag) : null;
}

export type PackFilter = 'weekend' | 'next-week' | 'shy';

/** Pack tab filter chips. Weeks run Monday to Sunday in the device's local time. */
export function matchesPackFilter(
  event: { startsAtMs: number; format: string },
  filter: PackFilter,
  now: Date,
): boolean {
  if (filter === 'shy') return event.format === 'slow-walk';
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const day = (offset: number) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset).getTime();
  const [from, to] = filter === 'weekend' ? [day(5), day(7)] : [day(7), day(14)];
  return event.startsAtMs >= from && event.startsAtMs < to;
}
