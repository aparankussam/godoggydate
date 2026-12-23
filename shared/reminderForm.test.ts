import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

import type { ReminderDraft } from './reminderForm.ts';
import type { Reminder } from './types/index.ts';

// reminderForm imports its siblings without extensions (as the apps' bundlers
// expect), which Node can't resolve on its own.
process.env.TZ = 'America/New_York';
registerHooks({ resolve(spec, ctx, next) {
  try { return next(spec, ctx); } catch (e) {
    if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
    throw e;
  }
} });
const form = await import('./reminderForm.ts');
const { nextDueAfter } = await import('./reminderSchedule.ts');

const NY = 'America/New_York';
const custom = { type: 'custom' as const, defaultLabel: 'Walk' };
const medicine = { type: 'medication' as const, defaultLabel: '' };
const t = (y: number, mo: number, d: number, h = 9, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const pick = (d: ReminderDraft) => [d.date, d.time];
const base: ReminderDraft = { type: 'custom', label: 'Walk', date: '2026-12-10', time: '09:00', repeat: null, location: '' };
const legacy: Reminder = { id: 'x', label: 'Vet', type: 'vet_visit', dueDate: t(2026, 12, 10, 12), recurrenceDays: 365, createdAt: 0 };
const was = form.draftFromReminder(legacy);
const india: Reminder = { ...legacy, timeZone: 'Asia/Kolkata', time: '09:00', repeat: { every: 1, unit: 'year' } };
const seen = form.draftFromReminder(india);

test('a new reminder starts today at 9:00 or the next full hour', () => {
  assert.deepEqual(pick(form.newDraft(custom, t(2026, 11, 30, 8))), ['2026-11-30', '09:00']);
  assert.deepEqual(pick(form.newDraft(custom, t(2026, 11, 30, 9))), ['2026-11-30', '09:00']);
  assert.deepEqual(pick(form.newDraft(custom, t(2026, 11, 30, 14, 10))), ['2026-11-30', '15:00']);
  assert.deepEqual(pick(form.newDraft(custom, t(2026, 11, 30, 23, 30))), ['2026-11-30', '23:59']);
  assert.deepEqual(form.newDraft(medicine, t(2026, 11, 30, 8)).repeat, { every: 1, unit: 'day' });
});

test('shortcut dates', () => {
  const now = t(2026, 12, 31, 23, 30);
  assert.deepEqual(
    (['today', 'tomorrow', 'week', 'month'] as const).map((id) => form.shortcutDate(id, now)),
    ['2026-12-31', '2027-01-01', '2027-01-07', '2027-01-31'],
  );
  assert.equal(form.shortcutDate('month', t(2027, 1, 31)), '2027-02-28');
});

test('a preset hint shows only while the repeat is the suggested one', () => {
  const monthly = { type: 'heartworm' as const, defaultLabel: 'Heartworm', repeat: { every: 1, unit: 'month' as const }, helpText: 'Monthly' };
  const draft = form.withPreset(base, monthly);
  assert.equal(form.presetHint(monthly, draft), 'Monthly');
  assert.equal(form.presetHint(monthly, { ...draft, repeat: { every: 1, unit: 'week' } }), null);
  assert.equal(form.presetHint(monthly, { ...draft, repeat: { every: 2, unit: 'month' } }), null);
  assert.equal(form.presetHint(monthly, { ...draft, repeat: null }), null);
  const once = { type: 'insurance_claim' as const, defaultLabel: 'Claim', helpText: 'One-time' };
  assert.equal(form.presetHint(once, form.withPreset(base, once)), 'One-time');
  assert.equal(form.presetHint(once, { ...draft, type: 'insurance_claim' }), null);
});

test('a preset sets type, name and repeat, never the date or time', () => {
  const next = form.withPreset({ ...base, date: '2027-03-01', time: '17:00' }, { type: 'heartworm', defaultLabel: 'Heartworm', repeat: { every: 1, unit: 'month' } });
  assert.deepEqual(next, { ...base, type: 'heartworm', label: 'Heartworm', date: '2027-03-01', time: '17:00', repeat: { every: 1, unit: 'month' } });
  assert.equal(form.withPreset(next, custom).repeat, null);
});

test('a draft from a stored reminder', () => {
  assert.deepEqual(was, { type: 'vet_visit', label: 'Vet', date: '2026-12-10', time: '09:00', repeat: { every: 365, unit: 'day' }, location: '' });
  assert.equal(seen.time, '12:00'); // shown in the viewer's zone
  assert.equal(form.reminderClock(india), '12:00');
  assert.equal(form.reminderClock(legacy), undefined);
  assert.equal(form.reminderClock({ ...legacy, time: '14:30' }), '14:30');
  const med: Reminder = { ...legacy, type: 'medication', dueDate: t(2026, 12, 10, 8), recurrenceDays: 1 };
  assert.equal(form.reminderClock(med), '08:00');
  assert.deepEqual(form.draftFromReminder(med).repeat, { every: 1, unit: 'day' });
});

test('label or location edits leave the schedule alone', () => {
  assert.deepEqual(form.editPatch(legacy, was, was, NY), {});
  assert.deepEqual(form.editPatch(legacy, was, { ...was, label: ' Vet check ' }, NY), { label: 'Vet check' });
  assert.deepEqual(form.editPatch(india, seen, { ...seen, location: 'Main St' }, NY), { location: 'Main St' });
  assert.deepEqual(form.editPatch({ ...india, location: 'Main St' }, { ...seen, location: 'Main St' }, seen, NY), { location: null });
});

test('an edit saved after Done elsewhere does not write back the untouched date', () => {
  assert.deepEqual(form.editPatch({ ...legacy, dueDate: t(2027, 12, 10, 12) }, was, { ...was, label: 'V' }, NY), { label: 'V' });
});

test('a date or time change writes the schedule', () => {
  assert.deepEqual(form.editPatch(legacy, was, { ...was, time: '15:00' }, NY), {
    dueDate: t(2026, 12, 10, 15), time: '15:00', timeZone: NY, notifiedAt: null,
  });
  const monthly: Reminder = { ...india, repeat: { every: 1, unit: 'month' }, anchorDay: 31 };
  const from = form.draftFromReminder(monthly);
  assert.equal(form.editPatch(monthly, from, { ...from, date: '2026-12-15' }, NY).anchorDay, 15);
});

test('an unchanged date keeps the stored month anchor', () => {
  const r: Reminder = { ...india, timeZone: NY, dueDate: t(2027, 2, 28), repeat: { every: 1, unit: 'month' }, anchorDay: 31 };
  const from = form.draftFromReminder(r);
  const timed = form.editPatch(r, from, { ...from, time: '15:00' }, NY);
  assert.deepEqual([timed.dueDate, timed.anchorDay], [t(2027, 2, 28, 15), 31]);
  const saved = { ...r, dueDate: timed.dueDate!, time: timed.time!, anchorDay: timed.anchorDay! };
  assert.equal(nextDueAfter(saved, saved.dueDate), t(2027, 3, 31, 15));
  const both = form.editPatch(r, from, { ...from, time: '15:00', repeat: { every: 1, unit: 'year' } }, NY);
  assert.equal(both.anchorDay, 31);
  assert.equal(form.editPatch(r, from, { ...from, date: '2027-02-20' }, NY).anchorDay, 20);
  // Saved from another zone, the shown day is the new anchor.
  assert.equal(form.editPatch(r, from, { ...from, time: '15:00' }, 'Asia/Kolkata').anchorDay, 28);
});

test('a stale form does not undo Done through an untouched date or time', () => {
  const done = { ...legacy, dueDate: t(2027, 12, 10, 12) };
  const repeated = form.editPatch(done, was, { ...was, repeat: { every: 1, unit: 'month' } }, NY);
  assert.deepEqual([repeated.dueDate, repeated.time, repeated.anchorDay], [t(2027, 12, 10, 9), '09:00', 10]);
  const timed = form.editPatch(done, was, { ...was, time: '15:00' }, NY);
  assert.deepEqual([timed.dueDate, timed.time], [t(2027, 12, 10, 15), '15:00']);
  // A changed date keeps the time stored now.
  const dated = form.editPatch({ ...done, time: '11:00' }, was, { ...was, date: '2027-12-20' }, NY);
  assert.deepEqual([dated.dueDate, dated.time], [t(2027, 12, 20, 11), '11:00']);
});

test('repeat changes', () => {
  // Without a stored zone, the schedule is written too.
  assert.deepEqual(form.editPatch(legacy, was, { ...was, repeat: { every: 1, unit: 'month' } }, NY), {
    dueDate: t(2026, 12, 10, 9), time: '09:00', timeZone: NY, notifiedAt: null,
    repeat: { every: 1, unit: 'month' }, recurrenceDays: 30, anchorDay: 10,
  });
  // With one, the moment and zone stay; the anchor comes from the stored zone or value.
  const late: Reminder = { ...india, dueDate: Date.UTC(2026, 11, 10, 20) }; // Dec 11 in Kolkata
  const lateDraft = form.draftFromReminder(late);
  const toMonthly = { ...lateDraft, repeat: { every: 1, unit: 'month' as const } };
  assert.deepEqual(form.editPatch(late, lateDraft, toMonthly, NY), {
    repeat: { every: 1, unit: 'month' }, recurrenceDays: 30, anchorDay: 11,
  });
  assert.equal(form.editPatch({ ...late, anchorDay: 31 }, lateDraft, toMonthly, NY).anchorDay, 31);
  assert.deepEqual(form.editPatch(late, lateDraft, { ...lateDraft, repeat: { every: 2, unit: 'week' } }, NY), {
    repeat: { every: 2, unit: 'week' }, recurrenceDays: 14, anchorDay: null,
  });
  assert.deepEqual(form.editPatch(india, seen, { ...seen, repeat: null }, NY), {
    repeat: null, recurrenceDays: null, anchorDay: null, currentStreak: null,
  });
});

test('type changes', () => {
  assert.deepEqual(form.editPatch(india, seen, { ...seen, type: 'custom' }, NY), { type: 'custom', location: null });
  const toMed = form.editPatch(india, seen, { ...seen, type: 'medication' }, NY);
  assert.deepEqual([toMed.repeat, toMed.recurrenceDays, toMed.location], [{ every: 1, unit: 'day' }, 1, null]);
});

test('fields for a new reminder', () => {
  const made = form.createFields({ ...base, date: '2027-01-31', repeat: { every: 1, unit: 'month' }, location: 'Park' }, NY, t(2026, 11, 30));
  assert.deepEqual(made, {
    label: 'Walk', type: 'custom', dueDate: t(2027, 1, 31), time: '09:00', timeZone: NY,
    repeat: { every: 1, unit: 'month' }, recurrenceDays: 30, anchorDay: 31,
  });
  const vet = form.createFields({ ...base, type: 'vet_visit', location: ' Main St ' }, NY, t(2026, 11, 30));
  assert.equal(vet.location, 'Main St');
  assert.equal('recurrenceDays' in vet, false);
  const med = form.createFields({ ...base, type: 'medication', date: '2026-11-30', time: '08:00' }, NY, t(2026, 11, 30, 10));
  assert.equal(med.dueDate, t(2026, 12, 1, 8));
  assert.deepEqual(med.repeat, { every: 1, unit: 'day' });
  assert.equal(form.createFields({ ...base, date: '2026-11-30', time: '08:00' }, NY, t(2026, 11, 30, 10)).dueDate, t(2026, 11, 30, 8));
});

test('problems, in order', () => {
  const now = t(2026, 11, 30);
  assert.equal(form.draftProblem(base, null, now), null);
  assert.equal(form.draftProblem({ ...base, label: ' ', date: '' }, null, now), 'Give it a name');
  assert.equal(form.draftProblem({ ...base, type: 'medication', label: '' }, null, now), 'Name the medicine');
  for (const date of ['', '2027-02-30']) assert.equal(form.draftProblem({ ...base, date }, null, now), 'Pick a date');
  for (const time of ['', '24:00']) assert.equal(form.draftProblem({ ...base, time }, null, now), 'Pick a time');
  for (const every of [0, 1.5, 366, Number.NaN]) {
    assert.equal(form.draftProblem({ ...base, repeat: { every, unit: 'day' } }, null, now), 'Repeat every 1 to 365');
  }
  const old = { ...base, date: '1999-01-01' };
  assert.match(form.draftProblem(old, null, now) ?? '', /between/);
  assert.match(form.draftProblem(old, base, now) ?? '', /between/);
  assert.equal(form.draftProblem({ ...old, label: 'V' }, old, now), null); // untouched date
});

test('repeat labels', () => {
  assert.equal(form.repeatLabel({}), undefined);
  assert.equal(form.repeatLabel({ recurrenceDays: 1 }), 'Every day');
  assert.equal(form.repeatLabel({ recurrenceDays: 15 }), 'Every 15 days');
  assert.deepEqual(
    (['day', 'week', 'month', 'year'] as const).map((unit) => form.repeatLabel({ repeat: { every: 1, unit } })),
    ['Daily', 'Weekly', 'Monthly', 'Yearly'],
  );
  assert.equal(form.repeatLabel({ repeat: { every: 15, unit: 'day' }, recurrenceDays: 15 }), 'Every 15 days');
  assert.equal(form.repeatLabel({ repeat: { every: 2, unit: 'week' }, recurrenceDays: 14 }), 'Every 2 weeks');
});

test('grouped list', () => {
  const groups = form.groupReminders([8, 7, 1, 0, -1].map((n) => ({ ...legacy, id: `${n}`, dueDate: t(2026, 11, 30 + n) })), t(2026, 11, 30));
  assert.deepEqual(groups.map((g) => [g.title, g.items.map((r) => r.id)]), [
    ['Overdue', ['-1']], ['Today', ['0']], ['This week', ['1', '7']], ['Later', ['8']],
  ]);
  assert.deepEqual(form.groupReminders([]), []);
});

test('summary of a new medicine whose time has gone reads as tomorrow', () => {
  const now = t(2026, 11, 30, 10);
  const med: ReminderDraft = { ...base, type: 'medication', date: '2026-11-30', time: '08:00' };
  assert.equal(form.summarySentence(med, NY, now), 'Tue, Dec 1 at 8:00 AM. Repeats daily. Then Dec 2, Dec 3.');
  // An existing medicine is not moved, even one saved without a repeat.
  const r: Reminder = { id: 'm', label: 'Walk', type: 'medication', dueDate: t(2026, 11, 30, 8), createdAt: 0 };
  assert.equal(
    form.summarySentence(med, NY, now, { r, initial: form.draftFromReminder(r) }),
    'Mon, Nov 30 at 8:00 AM. Repeats daily. Then Dec 1, Dec 2.',
  );
});

test('an edit summary shows what the save will do', () => {
  const now = t(2026, 11, 30);
  const read = (r: Reminder, change: Partial<ReminderDraft>) => {
    const initial = form.draftFromReminder(r);
    return form.summarySentence({ ...initial, ...change }, NY, now, { r, initial });
  };
  const monthly: Reminder = { ...india, timeZone: NY, dueDate: t(2027, 2, 28), repeat: { every: 1, unit: 'month' }, anchorDay: 31 };
  assert.equal(read(monthly, {}), 'Sun, Feb 28, 2027 at 9:00 AM. Repeats monthly. Then Mar 31, 2027, Apr 30, 2027.');
  assert.equal(read(monthly, { time: '15:00' }), 'Sun, Feb 28, 2027 at 3:00 PM. Repeats monthly. Then Mar 31, 2027, Apr 30, 2027.');
  const leap: Reminder = { ...monthly, dueDate: t(2031, 2, 28), repeat: { every: 1, unit: 'year' }, anchorDay: 29 };
  assert.equal(read(leap, { time: '15:00' }), 'Fri, Feb 28, 2031 at 3:00 PM. Repeats yearly. Then Feb 29, 2032, Feb 28, 2033.');
  // An older reminder shows its typed time, not the clock inside dueDate.
  assert.equal(read(legacy, {}), 'Thu, Dec 10 at 9:00 AM. Repeats every 365 days. Then Dec 10, 2027, Dec 9, 2028.');
});

test('summary sentence', () => {
  const now = t(2026, 11, 30);
  const today = { ...base, date: '2026-11-30', time: '15:00' };
  assert.equal(
    form.summarySentence({ ...today, repeat: { every: 1, unit: 'month' } }, NY, now),
    'Mon, Nov 30 at 3:00 PM. Repeats monthly. Then Dec 30, Jan 30, 2027.',
  );
  assert.equal(form.summarySentence(today, NY, now), 'Mon, Nov 30 at 3:00 PM. Happens once.');
  assert.equal(
    form.summarySentence({ ...base, date: '2027-01-01', repeat: { every: 2, unit: 'week' } }, NY, now),
    'Fri, Jan 1, 2027 at 9:00 AM. Repeats every 2 weeks. Then Jan 15, 2027, Jan 29, 2027.',
  );
  // A half-filled form says nothing rather than crashing or printing NaN.
  for (const bad of [{ date: '' }, { date: '2027-02-30' }, { time: '' }, { repeat: { every: Number.NaN, unit: 'day' as const } }]) {
    assert.equal(form.summarySentence({ ...today, ...bad }, NY, now), '');
  }
});

test('a half-typed year in the edit form neither throws nor saves', () => {
  const now = t(2026, 11, 30);
  const once: Reminder = { ...legacy, timeZone: NY, time: '09:00', recurrenceDays: undefined };
  const monthly: Reminder = { ...once, repeat: { every: 1, unit: 'month' }, recurrenceDays: 30, anchorDay: 10 };
  for (const r of [once, monthly, legacy]) {
    const initial = form.draftFromReminder(r);
    // What a date box reports while 2027 is typed, then the earliest year it can reach.
    for (const [date, time] of [['0002-12-15'], ['0020-12-15'], ['0202-12-15'], ['0100-01-01', '00:00']]) {
      const d = { ...initial, date, time: time ?? initial.time };
      assert.doesNotMatch(form.summarySentence(d, NY, now, { r, initial }), /NaN|undefined/);
      assert.match(form.draftProblem(d, initial, now) ?? '', /^Pick a date/);
    }
  }
  const early: Reminder = { ...once, dueDate: new Date('0202-12-15T17:00:00Z').getTime() };
  assert.equal(form.draftFromReminder(early).date, '0202-12-15');
});

test('a booking reminder also gives the business clock when this device is in another zone', () => {
  const booking = { id: 'booking_b1', time: '10:00', timeZone: 'America/Chicago' };
  assert.equal(form.businessClockNote(booking, 'America/New_York'), '10:00 am at the business');
  assert.equal(form.businessClockNote(booking, 'America/Chicago'), '');
  assert.equal(form.businessClockNote({ ...booking, id: 'r1' }, 'America/New_York'), '');
});
