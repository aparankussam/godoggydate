// Pet reminders: the next-date rule on stored documents, and the correction for
// older app versions, which advance every repeat by recurrenceDays x 24 h.
import * as functions from 'firebase-functions';
import { Timestamp } from 'firebase-admin/firestore';
import { isDeepStrictEqual } from 'util';
import { nextDueAfter, usesCalendar, type Schedule } from './reminderSchedule';

const DAY_MS = 86_400_000;
const SCHEDULE_FIELDS = ['repeat', 'time', 'timeZone', 'anchorDay', 'recurrenceDays'];

/** nextDueAfter on a stored reminder. Null for a one-time reminder, and for stored values that give no valid date. */
export function nextDueTimestamp(data: FirebaseFirestore.DocumentData, after: number): Timestamp | null {
  if (!(data.dueDate instanceof Timestamp)) return null;
  const schedule = { ...data, dueDate: data.dueDate.toMillis() } as Schedule;
  if (!usesCalendar(schedule) && typeof data.recurrenceDays !== 'number') return null;
  try {
    const next = nextDueAfter(schedule, after);
    return next === null ? null : Timestamp.fromMillis(next);
  } catch {
    return null; // both calls throw on a non-finite or out-of-range result
  }
}

export function makeReminderFunctions({ db }: { db: FirebaseFirestore.Firestore }) {
  const correctOldAppReminderDone = functions.firestore
    .document('dogs/{dogId}/reminders/{reminderId}')
    .onUpdate(async (change) => {
      const before = change.before.data();
      const after = change.after.data();
      if (!usesCalendar(before as Schedule)) return;
      if (SCHEDULE_FIELDS.some((f) => !isDeepStrictEqual(before[f], after[f]))) return;

      const done = after.lastCompletedAt;
      if (!(done instanceof Timestamp) || isDeepStrictEqual(before.lastCompletedAt, done)) return;
      const oldDue = before.dueDate;
      const newDue = after.dueDate;
      if (!(oldDue instanceof Timestamp) || !(newDue instanceof Timestamp)) return;
      const moved = newDue.toMillis() - oldDue.toMillis();
      // A missing or non-finite recurrenceDays never divides `moved` evenly.
      if (moved <= 0 || moved % (before.recurrenceDays * DAY_MS) !== 0) return;

      // A date already on the calendar is a new app's: `done` is its sync time, which can differ from the tap.
      if (nextDueTimestamp(before, newDue.toMillis() - 1)?.isEqual(newDue)) return;

      const expected = nextDueTimestamp(before, done.toMillis());
      if (!expected || expected.toMillis() === newDue.toMillis()) return;
      await db.runTransaction(async (tx) => {
        const current = (await tx.get(change.after.ref)).get('dueDate');
        if (current instanceof Timestamp && current.isEqual(newDue)) {
          tx.update(change.after.ref, { dueDate: expected });
        }
      });
    });

  return { correctOldAppReminderDone };
}
