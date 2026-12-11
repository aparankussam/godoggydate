// shared/packHostDraft.ts
// What the host has chosen so far in the Host a Pack Day flow, and the checks on it.
// Pure logic used by the web and iPhone screens.

import { packDayTitle, packDayScheduleProblem } from './packDayPlans';
import type { PackDayPlan } from './packDayPlans';
import { PACK_DAY_LIMITS } from './packDay';
import type { PackDayFormat } from './packDay';
import { checkContentFields, CONTENT_FILTER_MESSAGE } from './contentFilter';

export interface HostDraft {
  format: PackDayFormat;
  localDate: string | null;
  localTime: string;
  durationMinutes: number;
  capacity: number;
  placeName: string;
  title: string;
  titleEdited: boolean;
  /** Optional: where to park, which gate. Up to PACK_DAY_LIMITS.maxNoteLength. */
  note: string;
}

export const EMPTY_DRAFT: HostDraft = {
  format: 'pack-walk',
  localDate: null,
  localTime: '09:00',
  durationMinutes: PACK_DAY_LIMITS.defaultDurationMinutes,
  capacity: PACK_DAY_LIMITS.defaultCapacity,
  placeName: '',
  title: '',
  titleEdited: false,
  note: '',
};

/** Applies a change and keeps the written title in step until the host edits it. */
export function patchDraft(draft: HostDraft, patch: Partial<HostDraft>, dogName: string): HostDraft {
  const next = { ...draft, ...patch };
  if (next.titleEdited) return next;
  if (!next.localDate) return { ...next, title: '' };
  return { ...next, title: packDayTitle({ dogName, format: next.format, localDate: next.localDate, localTime: next.localTime }) };
}

export function draftFromPlan(plan: PackDayPlan, placeName: string, dogName: string): HostDraft {
  return patchDraft(
    { ...EMPTY_DRAFT, format: plan.format, localDate: plan.localDate, localTime: plan.localTime, durationMinutes: plan.durationMinutes, capacity: plan.capacity, placeName },
    {},
    dogName,
  );
}

/** Why the draft can't be previewed yet, in the order the host would fix it. */
export function draftProblem(d: HostDraft, nowMs: number): string | null {
  if (!d.localDate) return 'Pick a day first';
  if (!d.placeName.trim()) return 'Pick where to meet first';
  if (!d.title.trim()) return 'Add a title.';
  const schedule = packDayScheduleProblem(d.localDate, d.localTime, nowMs);
  if (schedule) return schedule;
  // Same filter the server runs in createPackDay; checked here so the host keeps their text.
  return checkContentFields([d.title, d.placeName, d.note]).ok ? null : CONTENT_FILTER_MESSAGE;
}

function clock(totalMinutes: number): { h: number; m: number; ap: string } {
  const h24 = Math.floor(totalMinutes / 60) % 24;
  return { h: h24 % 12 === 0 ? 12 : h24 % 12, m: totalMinutes % 60, ap: h24 < 12 ? 'AM' : 'PM' };
}

/** "9:00 to 10:00 AM", or "11:30 AM to 12:30 PM" when the span crosses noon. */
export function spanLabel(localTime: string, durationMinutes: number): string {
  const start = Number(localTime.slice(0, 2)) * 60 + Number(localTime.slice(3, 5));
  const a = clock(start);
  const b = clock(start + durationMinutes);
  const f = (c: typeof a) => `${c.h}:${String(c.m).padStart(2, '0')}`;
  return a.ap === b.ap ? `${f(a)} to ${f(b)} ${b.ap}` : `${f(a)} ${a.ap} to ${f(b)} ${b.ap}`;
}
