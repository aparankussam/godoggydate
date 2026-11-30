// Tests for firebase/functions/src/reminders.ts and the daily reminder job in
// index.ts. Needs the auth, firestore and functions emulators (project
// demo-godoggydate) and a built firebase/functions. Fresh random ids per test.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

// The built functions run in this process too, so the scheduled job can be fired.
// Pinned to the emulator before firebase-admin loads.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.GCLOUD_PROJECT ??= 'demo-godoggydate';
const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
// index.js initializes the default admin app, so it loads before any firestore() call.
const { sendReminderNotifications } = fromFunctions('./lib/index.js');
const { nextDueAfter, wallTimeIn } = fromFunctions('./lib/reminderSchedule.js');
const adminSdk = fromFunctions('firebase-admin');
const { Timestamp } = fromFunctions('firebase-admin/firestore');
const db = adminSdk.firestore();

const DAY = 86_400_000;
const at = (iso) => Timestamp.fromMillis(Date.parse(iso));
const plus = (timestamp, days) => Timestamp.fromMillis(timestamp.toMillis() + days * DAY);
const due = at('2027-01-31T14:00:00Z');
const completed = at('2027-01-31T15:00:00Z');
const nextMonth = at('2027-02-28T14:00:00Z');

const monthly = {
  type: 'custom', label: 'Heartworm pill', dueDate: due, time: '09:00', recurrenceDays: 30,
  repeat: { every: 1, unit: 'month' }, anchorDay: 31, timeZone: 'America/New_York',
};

async function seed(data) {
  const ref = db.doc(`dogs/${randomUUID()}/reminders/${randomUUID()}`);
  await ref.set(data);
  return ref;
}
const dueIso = async (ref) => (await ref.get()).get('dueDate').toDate().toISOString();

async function waitForDue(ref, expected) {
  const end = Date.now() + 20_000;
  while (Date.now() < end && (await dueIso(ref)) !== expected.toDate().toISOString()) await sleep(250);
  assert.equal(await dueIso(ref), expected.toDate().toISOString());
}

/** Applies `patch`, gives the trigger 3 s, and expects dueDate to stay as written. */
async function staysAt(data, patch) {
  const ref = await seed(data);
  await ref.update(patch);
  await sleep(3000);
  assert.equal(await dueIso(ref), patch.dueDate.toDate().toISOString());
}

describe('correctOldAppReminderDone', () => {
  test('old app Done on a monthly reminder is corrected', async () => {
    const ref = await seed(monthly);
    await ref.update({ dueDate: plus(due, 30), lastCompletedAt: completed });
    await waitForDue(ref, nextMonth);
  });

  test('a new-app Done is left alone', () =>
    staysAt(monthly, { dueDate: nextMonth, lastCompletedAt: completed }));

  test('a legacy reminder is left alone', () => {
    const { repeat, anchorDay, timeZone, ...legacy } = monthly;
    return staysAt(legacy, { dueDate: plus(due, 30), lastCompletedAt: completed });
  });

  test('an edit without Done is left alone', () => staysAt(monthly, { dueDate: plus(due, 30) }));

  test('a change of repeat settings is left alone', () =>
    staysAt(monthly, { dueDate: plus(due, 30), lastCompletedAt: completed, time: '10:00' }));

  // Due 09:00 New York. A new app computes from the tap, the server stamps lastCompletedAt at sync.
  const daily = { ...monthly, dueDate: at('2027-01-10T14:00:00Z'), recurrenceDays: 1, repeat: { every: 1, unit: 'day' }, anchorDay: 10 };

  test('a new-app Done synced after the next occurrence is left alone', () =>
    staysAt(daily, { dueDate: at('2027-01-11T14:00:00Z'), lastCompletedAt: at('2027-01-11T15:00:00Z') }));

  test('a new-app Done from a clock running ahead is left alone', () =>
    staysAt(daily, { dueDate: at('2027-01-12T14:00:00Z'), lastCompletedAt: at('2027-01-11T13:59:00Z') }));

  test('bad stored values are left alone', async () => {
    await Promise.all([
      staysAt(monthly, { dueDate: plus(due, 30), lastCompletedAt: 'yesterday' }),
      staysAt({ ...monthly, dueDate: 'soon' }, { dueDate: plus(due, 30), lastCompletedAt: completed }),
      staysAt({ ...monthly, recurrenceDays: Infinity }, { dueDate: plus(due, 30), lastCompletedAt: completed }),
    ]);
  });
});

describe('sendReminderNotifications', () => {
  test('daily job rolls a calendar repeat by the calendar', async () => {
    const past = at('2025-01-31T14:00:00Z');
    const ref = await seed({ ...monthly, dueDate: past, notifiedAt: past, currentStreak: 4 });
    const now = Date.now();
    await sendReminderNotifications.run({});
    const after = (await ref.get()).data();
    const expected = nextDueAfter({ ...monthly, dueDate: past.toMillis() }, now);
    assert.equal(after.dueDate.toMillis(), expected);
    // The last day of its month (anchor 31) at 09:00 in New York.
    const wall = wallTimeIn(after.dueDate.toMillis(), 'America/New_York');
    assert.equal(wall.day, new Date(Date.UTC(wall.year, wall.month, 0)).getUTCDate());
    assert.deepEqual([wall.hour, wall.minute], [9, 0]);
    assert.equal(after.currentStreak, 0);
    assert.equal(after.notifiedAt, undefined);
  });

  test('bad documents do not stop the job or get invalid dates', async () => {
    // Older than the good reminder, so the job reaches them first.
    const old = at('2020-01-01T14:00:00Z');
    const stale = { type: 'custom', dueDate: old, notifiedAt: old, currentStreak: 2 };
    const unrollable = await Promise.all([
      seed({ ...stale, recurrenceDays: Infinity }),
      seed({ ...stale, recurrenceDays: 1e300 }),
      seed({ ...stale, recurrenceDays: '30' }),
    ]);
    const badNotified = await seed({ type: 'medication', dueDate: old, notifiedAt: 'yesterday' });
    const good = await seed({ ...stale, dueDate: at('2025-01-01T14:00:00Z'), notifiedAt: at('2025-01-01T14:00:00Z'), recurrenceDays: 30 });

    await sendReminderNotifications.run({});

    for (const ref of unrollable) {
      assert.equal(await dueIso(ref), old.toDate().toISOString());
      assert.equal((await ref.get()).get('currentStreak'), 2);
    }
    assert.ok((await badNotified.get()).get('notifiedAt').isEqual(old));
    const rolled = (await good.get()).data();
    assert.ok(rolled.dueDate.toMillis() > Date.now());
    assert.equal((rolled.dueDate.toMillis() - Date.parse('2025-01-01T14:00:00Z')) % (30 * DAY), 0);
    assert.equal(rolled.currentStreak, 0);
  });
});
