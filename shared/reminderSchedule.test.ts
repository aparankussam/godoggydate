import test from 'node:test';
import assert from 'node:assert/strict';

import { instantOf, nextDueAfter, repeatDays } from './reminderSchedule.ts';

const NY = 'America/New_York';
const at = (y: number, mo: number, d: number, h = 9, mi = 0) =>
  instantOf({ year: y, month: mo, day: d, hour: h, minute: mi }, NY);

test('DST: a skipped time shifts forward, an ambiguous one takes the earlier', () => {
  assert.equal(instantOf({ year: 2027, month: 3, day: 14, hour: 2, minute: 30 }, NY), Date.UTC(2027, 2, 14, 7, 30));
  assert.equal(instantOf({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, NY), Date.UTC(2026, 10, 1, 5, 30));
});

test('the clock time recovers the day after the gap', () => {
  const daily = { repeat: { every: 1, unit: 'day' }, timeZone: NY, time: '02:30', recurrenceDays: 1 };
  const gap = nextDueAfter({ ...daily, dueDate: at(2027, 3, 13, 2, 30) }, 0)!;
  assert.equal(gap, Date.UTC(2027, 2, 14, 7, 30));
  assert.equal(nextDueAfter({ ...daily, dueDate: gap }, 0), Date.UTC(2027, 2, 15, 6, 30));
});

test('month ends clamp, then return to the anchor day', () => {
  const monthly = { repeat: { every: 1, unit: 'month' }, timeZone: NY, time: '09:00', anchorDay: 31, recurrenceDays: 30 };
  const feb = nextDueAfter({ ...monthly, dueDate: at(2027, 1, 31) }, 0)!;
  assert.equal(feb, at(2027, 2, 28));
  assert.equal(nextDueAfter({ ...monthly, dueDate: feb }, 0), at(2027, 3, 31));
});

test('leap day', () => {
  const yearly = { repeat: { every: 1, unit: 'year' }, timeZone: NY, time: '09:00', anchorDay: 29, recurrenceDays: 365 };
  assert.equal(nextDueAfter({ ...yearly, dueDate: at(2028, 2, 29) }, 0), at(2029, 2, 28));
  assert.equal(nextDueAfter({ ...yearly, dueDate: at(2028, 2, 29) }, at(2031, 3, 1)), at(2032, 2, 29));
});

test('late and early Done', () => {
  const weekly = { repeat: { every: 1, unit: 'week' }, timeZone: NY, time: '09:00', recurrenceDays: 7, dueDate: at(2026, 12, 1) };
  assert.equal(nextDueAfter(weekly, at(2026, 12, 20)), at(2026, 12, 22));
  assert.equal(nextDueAfter(weekly, at(2026, 11, 28)), at(2026, 12, 8));
});

test('legacy and junk fall back to plain days; one-time is null', () => {
  const DAY = 86_400_000;
  assert.equal(nextDueAfter({ dueDate: 0, recurrenceDays: 15 }, 20 * DAY), 30 * DAY);
  assert.equal(nextDueAfter({ dueDate: 0, recurrenceDays: 30, repeat: { every: 1, unit: 'month' }, timeZone: 'Mars/Base' }, 0), 30 * DAY);
  assert.equal(nextDueAfter({ dueDate: 0, recurrenceDays: 30, repeat: { every: 0, unit: 'month' }, timeZone: NY }, 0), 30 * DAY);
  assert.equal(nextDueAfter({ dueDate: 0 }, 0), null);
  assert.equal(repeatDays({ every: 2, unit: 'week' }), 14);
});
