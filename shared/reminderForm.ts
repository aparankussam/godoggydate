// shared/reminderForm.ts
// The rules behind the reminder form and list, shared by web and iPhone: what a
// new draft holds, what a save writes, and how a stored reminder reads.
// Dates and times in a draft are wall-clock readings on this device.

import {
  MONTH_NAMES_LONG,
  calendarDaysUntil,
  formatDoseTime,
  isRealCalendarDate,
  reminderDueDateProblem,
} from './dates';
import { formatClock, sameClock } from './business';
import { instantOf, isRepeat, isTimeZone, nextDueAfter, repeatDays, wallTimeIn } from './reminderSchedule';
import type { RepeatUnit, ReminderRepeat, WallTime } from './reminderSchedule';
import { APPOINTMENT_REMINDER_TYPES } from './types/index';
import type { Reminder, ReminderType } from './types/index';

export interface ReminderDraft { type: ReminderType; label: string; date: string /* YYYY-MM-DD */; time: string /* HH:MM */; repeat: ReminderRepeat | null; location: string }
export interface ReminderPresetChoice { type: ReminderType; defaultLabel: string; repeat?: ReminderRepeat }
export interface ReminderFields { label: string; type: ReminderType; dueDate: number; time: string; timeZone: string; location?: string; repeat?: ReminderRepeat; recurrenceDays?: number; anchorDay?: number }
/** An edit: only the keys to change. null = remove the field. */
export type ReminderPatch = { [K in keyof ReminderFields | 'currentStreak' | 'notifiedAt']?: (K extends keyof ReminderFields ? ReminderFields[K] : number) | null };
export type ShortcutId = 'today' | 'tomorrow' | 'week' | 'month';

const DAILY: ReminderRepeat = { every: 1, unit: 'day' };
const UNIT_ADVERB: Record<RepeatUnit, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const two = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const clockOf = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
// By code point, so a cut never leaves half an emoji.
const clip = (s: string, max: number) => Array.from(s.trim()).slice(0, max).join('');
const cleanLabel = (d: ReminderDraft) => clip(d.label, 80);
const cleanLocation = (d: ReminderDraft) => clip(d.location, 120);
/** Daily medicine is always daily, whatever the draft says. */
const repeatOf = (d: ReminderDraft) => (d.type === 'medication' ? DAILY : d.repeat);
const byMonth = (r: ReminderRepeat) => r.unit === 'month' || r.unit === 'year';

/** The draft's date and time as numbers, or null if either is blank or impossible. */
function draftWall(d: ReminderDraft): WallTime | null {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.date);
  const time = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(d.time);
  if (!date || !time) return null;
  const [year, month, day] = [Number(date[1]), Number(date[2]), Number(date[3])];
  if (!isRealCalendarDate(year, month, day)) return null;
  return { year, month, day, hour: Number(time[1]), minute: Number(time[2]) };
}

export function newDraft(preset: ReminderPresetChoice, now: number = Date.now()): ReminderDraft {
  const today = new Date(now);
  const nine = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9).getTime();
  // After 23:00 the next full hour is tomorrow, so stop at 23:59.
  const nextHour = today.getHours() < 23 ? `${two(today.getHours() + 1)}:00` : '23:59';
  return withPreset(
    { type: preset.type, label: '', date: isoDate(today), time: now <= nine ? '09:00' : nextHour, repeat: null, location: '' },
    preset,
  );
}

/** A preset sets the type, name and suggested repeat. Never the date or time. */
export function withPreset(d: ReminderDraft, preset: ReminderPresetChoice): ReminderDraft {
  const next = { ...d, type: preset.type, label: preset.defaultLabel, repeat: preset.repeat ?? null };
  return { ...next, repeat: repeatOf(next) };
}

/** The preset's hint names its suggested repeat, so it goes once another is chosen. */
export function presetHint(p: ReminderPresetChoice & { helpText: string }, d: ReminderDraft): string | null {
  const [a, b] = [repeatOf(d), p.repeat];
  return a?.every === b?.every && a?.unit === b?.unit ? p.helpText : null;
}

export function shortcutDate(id: ShortcutId, now: number = Date.now()): string {
  const d = new Date(now);
  const [y, m, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  if (id === 'month') {
    // Day 0 of the month after next month is next month's last day.
    return isoDate(new Date(y, m + 1, Math.min(day, new Date(y, m + 2, 0).getDate())));
  }
  return isoDate(new Date(y, m, day + { today: 0, tomorrow: 1, week: 7 }[id]));
}

/** HH:MM to show and export. A reminder saved with a time zone (or a medicine)
 *  is a real moment, shown on this device's clock; older ones keep the typed time. */
export function reminderClock(r: Reminder): string | undefined {
  return isTimeZone(r.timeZone) || r.type === 'medication' ? clockOf(new Date(r.dueDate)) : r.time;
}

/** A booking is kept on the business's own clock: say that time too when this device is in another zone. */
export function businessClockNote(r: Pick<Reminder, 'id' | 'time' | 'timeZone'>, here: string = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  return r.id.startsWith('booking_') && r.time && r.timeZone && !sameClock(here, r.timeZone) ? `${formatClock(r.time).toUpperCase()} at the business` : '';
}

function storedRepeat(r: Pick<Reminder, 'repeat' | 'recurrenceDays'>): ReminderRepeat | null {
  if (isRepeat(r.repeat)) return r.repeat;
  return r.recurrenceDays ? { every: r.recurrenceDays, unit: 'day' } : null;
}

export function draftFromReminder(r: Reminder): ReminderDraft {
  const d: ReminderDraft = {
    type: r.type,
    label: r.label,
    date: isoDate(new Date(r.dueDate)),
    time: reminderClock(r) ?? '09:00',
    repeat: storedRepeat(r),
    location: r.location ?? '',
  };
  return { ...d, repeat: repeatOf(d) };
}

/** Why the draft can't be saved, or null. `initial` is null for a new reminder. */
export function draftProblem(d: ReminderDraft, initial: ReminderDraft | null, now: number = Date.now()): string | null {
  if (!d.label.trim()) return d.type === 'medication' ? 'Name the medicine' : 'Give it a name';
  // Each half is checked beside a known-good other half, to name the wrong one.
  if (!draftWall({ ...d, time: '09:00' })) return 'Pick a date';
  const wall = draftWall(d);
  if (!wall) return 'Pick a time';
  const repeat = repeatOf(d);
  if (repeat && !isRepeat(repeat)) return 'Repeat every 1 to 365';
  // An untouched stored date never blocks an edit.
  if (initial && d.date === initial.date) return null;
  return reminderDueDateProblem(new Date(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute).getTime(), now);
}

/** The moment a new reminder is first due. */
function newDueDate(type: ReminderType, wall: WallTime, zone: string, now: number): number {
  const due = instantOf(wall, zone);
  // A medicine time already gone today starts tomorrow.
  const gone = type === 'medication' && due <= now && calendarDaysUntil(due, now) === 0;
  return gone ? instantOf({ ...wall, day: wall.day + 1 }, zone) : due;
}

/** What to save for a new reminder. Call only once draftProblem returns null. */
export function createFields(d: ReminderDraft, zone: string, now: number = Date.now()): ReminderFields {
  const wall = draftWall(d)!;
  const dueDate = newDueDate(d.type, wall, zone, now);
  const repeat = repeatOf(d);
  const location = APPOINTMENT_REMINDER_TYPES.includes(d.type) ? cleanLocation(d) : '';
  return {
    label: cleanLabel(d),
    type: d.type,
    dueDate,
    time: d.time,
    timeZone: zone,
    ...(location ? { location } : {}),
    ...(repeat ? { repeat, recurrenceDays: repeatDays(repeat) } : {}),
    ...(repeat && byMonth(repeat) ? { anchorDay: wall.day } : {}),
  };
}

/**
 * What to save for an edit: only what differs between the draft as opened
 * (`initial`) and as saved (`d`), so a change made elsewhere meanwhile (Done,
 * say) isn't written back. Call only once draftProblem returns null.
 */
export function editPatch(r: Reminder, initial: ReminderDraft, d: ReminderDraft, zone: string): ReminderPatch {
  const patch: ReminderPatch = {};
  if (cleanLabel(d) !== cleanLabel(initial)) patch.label = cleanLabel(d);
  if (d.type !== initial.type) patch.type = d.type;
  if (!APPOINTMENT_REMINDER_TYPES.includes(d.type)) {
    if (d.type !== initial.type) patch.location = null;
  } else if (cleanLocation(d) !== cleanLocation(initial)) {
    patch.location = cleanLocation(d) || null;
  }

  const repeat = repeatOf(d);
  const repeatChanged = repeat?.every !== initial.repeat?.every || repeat?.unit !== initial.repeat?.unit;
  // A repeat set on a reminder without a zone needs one to follow the calendar.
  const reschedule =
    d.date !== initial.date || d.time !== initial.time || (repeatChanged && !isTimeZone(r.timeZone));
  // An untouched date or time comes from the reminder as it is now: the form may
  // have been opened before a Done elsewhere moved it.
  const cur = draftFromReminder(r);
  const time = d.time !== initial.time ? d.time : cur.time;
  const wall = reschedule
    ? draftWall({ ...d, date: d.date !== initial.date ? d.date : cur.date, time })!
    : undefined;
  if (wall) {
    patch.dueDate = instantOf(wall, zone);
    patch.time = time;
    patch.timeZone = zone;
    patch.notifiedAt = null;
  }

  if (repeatChanged) {
    patch.repeat = repeat;
    patch.recurrenceDays = repeat ? repeatDays(repeat) : null;
    patch.anchorDay = null;
    if (!repeat) patch.currentStreak = null;
  }
  if (repeat && byMonth(repeat) && (wall || repeatChanged)) {
    // On an unchanged date the shown day can be a short month's clamp (Feb 28 for 31).
    const keep = d.date === initial.date && zone === r.timeZone ? r.anchorDay : undefined;
    patch.anchorDay = wall
      ? keep ?? wall.day
      : r.anchorDay ?? wallTimeIn(r.dueDate, r.timeZone!).day;
  }
  return patch;
}

export function repeatLabel(r: Pick<Reminder, 'repeat' | 'recurrenceDays'>): string | undefined {
  const repeat = storedRepeat(r);
  if (!repeat) return undefined;
  // Reminders saved before `repeat` read "Every day", not "Daily".
  if (!isRepeat(r.repeat)) return repeat.every === 1 ? 'Every day' : `Every ${repeat.every} days`;
  return repeat.every === 1 ? UNIT_ADVERB[repeat.unit] : `Every ${repeat.every} ${repeat.unit}s`;
}

export function groupReminders(rs: Reminder[], now: number = Date.now()): { title: 'Overdue' | 'Today' | 'This week' | 'Later'; items: Reminder[] }[] {
  const groups = (['Overdue', 'Today', 'This week', 'Later'] as const).map((title) => ({ title, items: [] as Reminder[] }));
  for (const r of [...rs].sort((a, b) => a.dueDate - b.dueDate)) {
    const days = calendarDaysUntil(r.dueDate, now);
    groups[days < 0 ? 0 : days === 0 ? 1 : days <= 7 ? 2 : 3].items.push(r);
  }
  return groups.filter((g) => g.items.length);
}

/** One plain sentence about the draft, or '' while it is incomplete. Pass
 *  `edit` for an existing reminder, to describe what saving it will leave. */
export function summarySentence(
  d: ReminderDraft,
  zone: string,
  now: number = Date.now(),
  edit?: { r: Reminder; initial: ReminderDraft },
): string {
  const wall = draftWall(d);
  const repeat = repeatOf(d);
  if (!wall || (repeat && !isRepeat(repeat))) return '';
  // nextDueAfter reads the nulls an edit patch removes fields with as absent.
  const saved = edit ? ({ ...edit.r, ...editPatch(edit.r, edit.initial, d, zone) } as Reminder) : undefined;
  const due = saved
    ? instantOf(draftWall(draftFromReminder(saved))!, zone)
    : newDueDate(d.type, wall, zone, now);
  const shortDate = (ms: number) => {
    const x = new Date(ms);
    const year = x.getFullYear() === new Date(now).getFullYear() ? '' : `, ${x.getFullYear()}`;
    return `${MONTH_NAMES_LONG[x.getMonth()].slice(0, 3)} ${x.getDate()}${year}`;
  };
  const first = `${WEEKDAYS[new Date(due).getDay()]}, ${shortDate(due)} at ${formatDoseTime(due)}.`;
  if (!repeat) return `${first} Happens once.`;
  const how = repeat.every === 1 ? UNIT_ADVERB[repeat.unit].toLowerCase() : `every ${repeat.every} ${repeat.unit}s`;
  // An old medicine can be stored with no repeat of its own; it is still daily.
  const schedule = saved
    ? { ...saved, recurrenceDays: saved.recurrenceDays ?? repeatDays(repeat) }
    : { dueDate: due, time: d.time, repeat, anchorDay: wall.day, timeZone: zone };
  const second = nextDueAfter(schedule, due)!;
  const third = nextDueAfter(schedule, second)!;
  return `${first} Repeats ${how}. Then ${shortDate(second)}, ${shortDate(third)}.`;
}
