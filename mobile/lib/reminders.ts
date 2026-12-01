// mobile/lib/reminders.ts
// Mirrors web/lib/reminders.ts — Cadence, the one genuinely recurring
// feature identified in this week's strategy research. Reminders live at
// dogs/{dogId}/reminders/{reminderId}, owner-only (see firestore.rules).

import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { isSameLocalDay } from '../../shared/dates';
import type { ReminderFields, ReminderPatch } from '../../shared/reminderForm';
import { isRepeat, nextDueAfter } from '../../shared/reminderSchedule';
import type { ReminderRepeat } from '../../shared/reminderSchedule';
import { getFirebase } from './firebase';
import type { Reminder, ReminderType } from '../../shared/types';

export interface ReminderPreset {
  type: ReminderType;
  label: string;
  defaultLabel: string;
  repeat?: ReminderRepeat;
  helpText: string;
}

export const REMINDER_PRESETS: ReminderPreset[] = [
  { type: 'heartworm',   label: 'Heartworm prevention', defaultLabel: 'Heartworm prevention',    repeat: { every: 1, unit: 'month' },  helpText: 'Monthly' },
  { type: 'flea_tick',   label: 'Flea & tick',          defaultLabel: 'Flea & tick prevention',  repeat: { every: 1, unit: 'month' },  helpText: 'Monthly' },
  { type: 'rabies',      label: 'Rabies booster',       defaultLabel: 'Rabies booster',          repeat: { every: 1, unit: 'year' }, helpText: 'Set to your vet-given expiry' },
  { type: 'booster',     label: 'Other booster',        defaultLabel: 'Booster shot',            repeat: { every: 1, unit: 'year' }, helpText: 'Annual' },
  { type: 'license',     label: 'License renewal',      defaultLabel: 'Dog license renewal',     repeat: { every: 1, unit: 'year' }, helpText: 'Annual' },
  { type: 'microchip_check', label: 'Microchip check', defaultLabel: 'Check microchip contact info', repeat: { every: 1, unit: 'year' }, helpText: 'Yearly. A chip only helps if the phone number on it is current. Find the registry at petmicrochiplookup.org.' },
  { type: 'grooming',    label: 'Grooming',              defaultLabel: 'Grooming appointment',    repeat: { every: 6, unit: 'week' },  helpText: 'Every 6 weeks' },
  { type: 'vet_visit',   label: 'Annual vet visit',      defaultLabel: 'Annual checkup',          repeat: { every: 1, unit: 'year' }, helpText: 'Annual' },
  { type: 'medication',  label: 'Daily medicine',       defaultLabel: '',                        repeat: { every: 1, unit: 'day' },   helpText: 'Every day at the time you pick. Your phone reminds you at that time.' },
  { type: 'insurance_claim', label: 'Insurance claim window', defaultLabel: 'File insurance claim', helpText: 'One-time — set to your filing deadline' },
  { type: 'custom',      label: 'Something else',       defaultLabel: '',                        helpText: 'One-time or repeating' },
];

function toReminder(id: string, data: Record<string, unknown>): Reminder {
  const toMillis = (v: unknown): number | undefined => {
    if (v instanceof Timestamp) return v.toMillis();
    // Rules don't check dueDate. NaN or a year past 9999 would make the repeat math throw.
    if (typeof v === 'number' && Math.abs(v) < 2.5e14) return v;
    return undefined;
  };
  return {
    id,
    label: (data.label as string) ?? '',
    type: (data.type as ReminderType) ?? 'custom',
    dueDate: toMillis(data.dueDate) ?? Date.now(),
    // Only HH:MM: anything else can't fill the time field or the repeat math.
    time: typeof data.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(data.time) ? data.time : undefined,
    location: typeof data.location === 'string' ? data.location : undefined,
    recurrenceDays: typeof data.recurrenceDays === 'number' ? data.recurrenceDays : undefined,
    repeat: isRepeat(data.repeat) ? data.repeat : undefined,
    anchorDay: typeof data.anchorDay === 'number' ? data.anchorDay : undefined,
    timeZone: typeof data.timeZone === 'string' ? data.timeZone : undefined,
    lastCompletedAt: toMillis(data.lastCompletedAt),
    notifiedAt: toMillis(data.notifiedAt),
    createdAt: toMillis(data.createdAt) ?? Date.now(),
    currentStreak: typeof data.currentStreak === 'number' ? data.currentStreak : undefined,
  };
}

export function onReminders(dogId: string, callback: (reminders: Reminder[]) => void): () => void {
  const { db } = getFirebase();
  const q = query(collection(db, 'dogs', dogId, 'reminders'), orderBy('dueDate', 'asc'));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => toReminder(d.id, d.data()))),
    () => callback([]),
  );
}

/** One read of the list. Throws if it can't be read, so a failure never looks like "no reminders". */
export async function getReminders(dogId: string): Promise<Reminder[]> {
  const { db } = getFirebase();
  const snap = await getDocs(collection(db, 'dogs', dogId, 'reminders'));
  return snap.docs.map((d) => toReminder(d.id, d.data()));
}

// By code point, so a cut never leaves half an emoji.
const clip = (v: string, max: number) => Array.from(v.trim()).slice(0, max).join('');

/** Form values as Firestore stores them. null removes the field. */
function toWrite(fields: ReminderPatch) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, v]) => {
      if (v === null) return [key, deleteField()];
      if (key === 'dueDate') return [key, Timestamp.fromMillis(v as number)];
      if (key === 'label') return [key, clip(v as string, 80)];
      if (key === 'location') return [key, clip(v as string, 120)];
      return [key, v];
    }),
  );
}

export async function createReminder(dogId: string, fields: ReminderFields): Promise<void> {
  const { db } = getFirebase();
  await addDoc(collection(db, 'dogs', dogId, 'reminders'), { ...toWrite(fields), createdAt: serverTimestamp() });
}

export async function updateReminder(dogId: string, reminderId: string, patch: ReminderPatch): Promise<void> {
  const { db } = getFirebase();
  await updateDoc(doc(db, 'dogs', dogId, 'reminders', reminderId), toWrite(patch));
}

export async function deleteReminder(dogId: string, reminderId: string): Promise<void> {
  const { db } = getFirebase();
  await deleteDoc(doc(db, 'dogs', dogId, 'reminders', reminderId));
}

/**
 * Start of the local calendar day containing `ms`. Mirrors the web helper —
 * see web/lib/reminders.ts for the full definition of what a streak is and
 * why this uses the LOCAL getters rather than the UTC ones ("due today" is a
 * wall-clock idea in the user's own timezone, and a UTC compare would score
 * an evening completion as late).
 */
function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export async function completeReminder(dogId: string, reminder: Reminder): Promise<{ streak: number } | null> {
  const { db } = getFirebase();
  const ref = doc(db, 'dogs', dogId, 'reminders', reminder.id);
  const now = Date.now();

  // A daily dose is given once a day: a second tap must not skip tomorrow's.
  if (reminder.type === 'medication' && isSameLocalDay(reminder.lastCompletedAt, now)) return null;

  // From the original due date, past now. null = one-time.
  const nextDue = nextDueAfter(reminder, now);
  if (nextDue === null) {
    await deleteDoc(ref);
    return null;
  }

  // On-time (on or before the due DAY) extends the streak; completing it late
  // resets it — no credit for catching up. Compared by calendar day, not by
  // instant: a reminder due today is done on time whether it's ticked off at
  // 9am or at 11pm, and a millisecond comparison against the stored dueDate
  // (which carries whatever time-of-day it was created with) would call the
  // evening one late.
  const wasOnTime = startOfLocalDay(now) <= startOfLocalDay(reminder.dueDate);
  const nextStreak = wasOnTime ? (reminder.currentStreak ?? 0) + 1 : 0;

  await updateDoc(ref, {
    dueDate: Timestamp.fromMillis(nextDue),
    lastCompletedAt: serverTimestamp(),
    notifiedAt: null,
    currentStreak: nextStreak,
  });

  return { streak: nextStreak };
}
