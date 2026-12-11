// shared/packDayPlans.ts
// Pure logic behind the "Host a Pack Day" plan cards, quick pickers and invite
// text. Dates are wall-clock 'YYYY-MM-DD' / 'HH:MM' strings in the device's time
// zone, like the existing forms. No Intl: output must match on web and Hermes.

import { PACK_DAY_LIMITS, packDayStartTimeProblem, type PackDayFormat } from './packDay';
import type { DogSize } from './types/breeds';

export type PlanId = 'saturday-stroll' | 'little-legs' | 'calm-after-work';

export interface PackDayPlan {
  id: PlanId;
  name: string;
  format: PackDayFormat;
  localDate: string;
  localTime: string;
  durationMinutes: number;
  capacity: number;
}

export const QUICK_START_TIMES: readonly string[] = ['08:00', '09:00', '10:00', '17:00', '18:00'];

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Local midnight of `now`'s day plus `days` calendar days (DST-safe). */
const addDays = (now: Date, days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
const parseDate = (localDate: string) => {
  const [y, m, d] = localDate.split('-').map(Number);
  return new Date(y, m - 1, d);
};

function timeLabel(localTime: string): string {
  const h = Number(localTime.slice(0, 2));
  const m = localTime.slice(3, 5);
  return `${h % 12 === 0 ? 12 : h % 12}${m === '00' ? '' : `:${m}`} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The instant of a wall-clock date and time in the device's zone, or null if malformed.
 *  Built from parts, not a date string, so Hermes and V8 agree. */
export function localStartMs(localDate: string, localTime: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  const t = /^(\d{2}):(\d{2})/.exec(localTime);
  if (!d || !t) return null;
  const at = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  // A date like 2026-02-31 rolls into March; treat it as malformed, as a date string would be.
  if (Number.isNaN(at.getTime()) || at.getMonth() !== Number(d[2]) - 1 || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
  return at.getTime();
}

/** Why this start can't be saved, or null. Same checks and messages as the two Pack Day forms. */
export function packDayScheduleProblem(localDate: string, localTime: string, nowMs: number): string | null {
  const startsAtMs = localStartMs(localDate, localTime);
  if (startsAtMs === null) return 'Pick a date and time.';
  const startsAt = new Date(startsAtMs);
  const timeProblem = packDayStartTimeProblem(localTime);
  if (timeProblem) return timeProblem;
  // A wall-clock time a daylight-saving jump skips silently becomes an hour later.
  if (`${pad(startsAt.getHours())}:${pad(startsAt.getMinutes())}` !== localTime.slice(0, 5)) {
    return "That time doesn't exist on that date because the clocks change. Pick another start time.";
  }
  if (startsAt.getTime() < nowMs + PACK_DAY_LIMITS.minLeadMinutes * 60_000) {
    return 'Start time must be at least an hour from now, so people have notice.';
  }
  if (startsAt.getTime() > nowMs + PACK_DAY_LIMITS.maxLeadDays * DAY_MS) {
    return `You can schedule up to ${PACK_DAY_LIMITS.maxLeadDays} days ahead.`;
  }
  return null;
}

export function packDayTitle(input: { dogName: string; format: PackDayFormat; localDate: string; localTime: string }): string {
  const hour = Number(input.localTime.slice(0, 2));
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const what = { 'pack-walk': 'pack walk', 'small-dog': 'small-dog social', 'slow-walk': 'calm walk' }[input.format];
  const weekday = WEEKDAYS[parseDate(input.localDate).getDay()];
  // Drop a lone high surrogate the cut may leave (half an emoji).
  return `${input.dogName}'s ${weekday} ${part} ${what}`.slice(0, PACK_DAY_LIMITS.maxTitleLength).replace(/[\uD800-\uDBFF]$/, '');
}

export function buildPackDayPlans(input: { dogName: string; dogSize: DogSize | undefined; now: Date }): PackDayPlan[] {
  const { dogName, dogSize, now } = input;
  const nowMs = now.getTime();
  // First day in the next two weeks that matches `days` (weekdays, 0 = Sunday) and, from `minOffset`, passes the schedule check.
  const find = (days: number[], localTime: string, minOffset = 0): string => {
    for (let i = minOffset; i < 15; i++) {
      const d = addDays(now, i);
      if (days.includes(d.getDay()) && packDayScheduleProblem(dateKey(d), localTime, nowMs) === null) return dateKey(d);
    }
    throw new Error('No Pack Day slot found in the next two weeks.');
  };
  const base = { durationMinutes: PACK_DAY_LIMITS.defaultDurationMinutes, capacity: PACK_DAY_LIMITS.defaultCapacity };
  const plans: PackDayPlan[] = [
    { id: 'saturday-stroll', name: `${dogName}'s Saturday stroll`, format: 'pack-walk', localDate: find([6], '09:00'), localTime: '09:00', ...base },
  ];
  if (dogSize === 'XS' || dogSize === 'S') {
    plans.push({ id: 'little-legs', name: 'Little legs club', format: 'small-dog', localDate: find([0], '10:00'), localTime: '10:00', ...base });
  }
  plans.push({ id: 'calm-after-work', name: 'Calm walk after work', format: 'slow-walk', localDate: find([1, 2, 3, 4, 5], '17:30', 2), localTime: '17:30', ...base });
  return plans;
}

export function relativeWhenLabel(localDate: string, localTime: string, now: Date): string {
  const day = parseDate(localDate);
  const diff = Math.round((day.getTime() - addDays(now, 0).getTime()) / DAY_MS);
  const short = `${WEEKDAYS[day.getDay()].slice(0, 3)} ${MONTHS[day.getMonth()]} ${day.getDate()}`;
  const when = timeLabel(localTime);
  if (diff === 0) return `Today · ${when}`;
  if (diff === 1) return `Tomorrow · ${short} · ${when}`;
  return `${short} · ${when}`;
}

export function quickDays(now: Date): Array<{ localDate: string; top: string; num: string; sub: string }> {
  const days = [addDays(now, 1)];
  for (let i = 2; days.length < 3; i++) {
    const d = addDays(now, i);
    if (d.getDay() === 0 || d.getDay() === 6) days.push(d);
  }
  return days.map((d, idx) => {
    const offset = Math.round((d.getTime() - addDays(now, 0).getTime()) / DAY_MS);
    const sub = idx === 0 ? 'Tomorrow' : offset <= 7 ? WEEKDAYS[d.getDay()] : `Next ${WEEKDAYS[d.getDay()].slice(0, 3)}`;
    return { localDate: dateKey(d), top: WEEKDAYS[d.getDay()].slice(0, 3), num: String(d.getDate()), sub };
  });
}

/** Distinct past meeting places, case-insensitive, first spelling and order kept. */
export function suggestedSpots(pastPlaceNames: readonly string[], max = 2): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of pastPlaceNames) {
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.slice(0, max);
}

export function packDayInviteText(input: { dogName: string; title: string; whenLabel: string; url: string }): string {
  return `${input.dogName} is hosting a Pack Day: ${input.title}, ${input.whenLabel}. Come along! ${input.url}`;
}

/** Absolute "Sat Dec 12 · 9 AM", safe to keep in a lasting chat message. */
export function absoluteWhenLabel(localDate: string, localTime: string): string {
  const day = parseDate(localDate);
  return `${WEEKDAYS[day.getDay()].slice(0, 3)} ${MONTHS[day.getMonth()]} ${day.getDate()} · ${timeLabel(localTime)}`;
}

/** "Saturday, December 12" for screen readers. */
export function longDayLabel(localDate: string): string {
  const day = parseDate(localDate);
  return `${WEEKDAYS[day.getDay()]}, ${FULL_MONTHS[day.getMonth()]} ${day.getDate()}`;
}

/**
 * Finds this app's own Pack Day link (`{origin}/pack/{id}`, id alphanumeric) in a
 * message. Only the given origins match; any other URL is left as plain text.
 */
export function packDayIdFromText(text: string, origins: readonly string[]): { before: string; id: string; after: string } | null {
  for (const origin of origins) {
    const re = new RegExp(`${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/pack/([A-Za-z0-9]+)(?![A-Za-z0-9/_-])`);
    const m = re.exec(text);
    if (m) return { before: text.slice(0, m.index), id: m[1], after: text.slice(m.index + m[0].length) };
  }
  return null;
}

/** Weeks starting Sunday that cover today through today + maxLeadDays. */
export function monthGridDays(now: Date): Array<{ localDate: string; day: number; inRange: boolean }> {
  const last = PACK_DAY_LIMITS.maxLeadDays;
  const start = -addDays(now, 0).getDay();
  const end = last + (6 - addDays(now, last).getDay());
  const out = [];
  for (let i = start; i <= end; i++) {
    const d = addDays(now, i);
    out.push({ localDate: dateKey(d), day: d.getDate(), inRange: i >= 0 && i <= last });
  }
  return out;
}
