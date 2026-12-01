// firebase/functions/src/reminderSchedule.ts
// MIRROR of shared/reminderSchedule.ts. Do not edit this copy by hand.
//
// The functions deploy uploads only firebase/functions (tsconfig rootDir is
// src), so this package can't import ../../shared at runtime. Everything below
// this header is byte-identical to shared/reminderSchedule.ts from the first
// `export` line down, and shared/serverMirrors.test.ts fails if the two drift.
// To change it, edit shared/reminderSchedule.ts, then copy its body here.

export type RepeatUnit = 'day' | 'week' | 'month' | 'year';
export interface ReminderRepeat { every: number; unit: RepeatUnit }
export interface WallTime { year: number; month: number; day: number; hour: number; minute: number } // month 1-12
export interface Schedule { dueDate: number; time?: string; recurrenceDays?: number; repeat?: unknown; anchorDay?: number; timeZone?: unknown }

const DAY_MS = 86_400_000;
/** Days per unit as saved in recurrenceDays, which older apps still repeat by. */
const NOMINAL_DAYS: Record<RepeatUnit, number> = { day: 1, week: 7, month: 30, year: 365 };
/** The longest each unit can be, so a step count guessed from these never overshoots. */
const LONGEST_DAYS: Record<RepeatUnit, number> = { day: 1, week: 7, month: 31, year: 366 };

export function isRepeat(v: unknown): v is ReminderRepeat {
  const r = v as Partial<ReminderRepeat> | null | undefined;
  return (
    !!r &&
    typeof r.every === 'number' && Number.isInteger(r.every) && r.every >= 1 && r.every <= 365 &&
    typeof r.unit === 'string' && Object.prototype.hasOwnProperty.call(NOMINAL_DAYS, r.unit)
  );
}

export function isTimeZone(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}

export function repeatDays(r: ReminderRepeat): number {
  return r.every * NOMINAL_DAYS[r.unit];
}

/** The clock and calendar reading in `timeZone` at the instant `ms`. */
export function wallTimeIn(ms: number, timeZone: string): WallTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(ms);
  const read = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: read('year'), month: read('month'), day: read('day'), hour: read('hour'), minute: read('minute') };
}

/** The instant at which clocks in `timeZone` read `wall`. */
export function instantOf(wall: WallTime, timeZone: string): number {
  const utc = (w: WallTime) => Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  const guess = utc(wall);
  const offset = (t: number) => utc(wallTimeIn(t, timeZone)) - t;
  const before = guess - offset(guess - 86_400_000);
  const after = guess - offset(guess + 86_400_000);
  const exact = [before, after].filter((t) => utc(wallTimeIn(t, timeZone)) === guess);
  return exact.length ? Math.min(...exact) : before; // a skipped clock time moves forward
}

export function usesCalendar(s: Schedule): boolean {
  return isRepeat(s.repeat) && isTimeZone(s.timeZone);
}

/**
 * The first occurrence strictly after `after` and at least one step past
 * `dueDate`, or null for a one-time reminder. Without a valid repeat and time
 * zone it steps by recurrenceDays x 24 h, as older apps do.
 */
export function nextDueAfter(s: Schedule, after: number): number | null {
  const { repeat, timeZone } = s;
  if (!isRepeat(repeat) || !isTimeZone(timeZone)) {
    if (!s.recurrenceDays || s.recurrenceDays < 0) return null;
    const step = s.recurrenceDays * DAY_MS;
    return s.dueDate + step * Math.max(1, Math.floor((after - s.dueDate) / step) + 1);
  }

  const due = wallTimeIn(s.dueDate, timeZone);
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s.time ?? '');
  const hour = clock ? Number(clock[1]) : due.hour;
  const minute = clock ? Number(clock[2]) : due.minute;
  const { every, unit } = repeat;
  const anchor = s.anchorDay;
  const monthDay = anchor && Number.isInteger(anchor) && anchor >= 1 && anchor <= 31 ? anchor : due.day;

  // Each occurrence is counted from the due date, so a clamped or skipped one never shifts the rest.
  const occurrence = (n: number): number => {
    const byMonth = unit === 'month' || unit === 'year';
    const months = byMonth ? n * every * (unit === 'year' ? 12 : 1) : 0;
    // Day 0 of the following month is the last day of the target month.
    const day = byMonth
      ? Math.min(monthDay, new Date(Date.UTC(due.year, due.month + months, 0)).getUTCDate())
      : due.day + n * repeatDays(repeat);
    const date = new Date(Date.UTC(due.year, due.month - 1 + months, day));
    return instantOf(
      { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour, minute },
      timeZone,
    );
  };

  // One below the estimate: `time` or `anchorDay` can place an occurrence earlier than the due reading.
  let n = Math.max(1, Math.floor((after - s.dueDate) / (every * LONGEST_DAYS[unit] * DAY_MS)) - 1);
  while (occurrence(n) <= after) n += 1;
  return occurrence(n);
}
