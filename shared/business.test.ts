// shared/business.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// business imports its siblings without extensions (as the apps' bundlers expect).
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const {
  bookingWindow, BUSINESS_CATEGORIES, expiryMs, formatBookingWhen, formatFromPrice, isBusinessCategory, nextBookingStatus,
  reminderTypeFor, slotTimes, startMs, sweepAction, validateHours, validateServices, validateTeam,
} = await import('./business.ts');
const { PLACE_CATEGORY_KEYS } = await import('./places.ts');

const H = { open: '09:00', close: '17:00' };
const week = [null, null, H, H, H, H, H];                      // Tue to Sat
const NOW = Date.parse('2027-03-01T15:00:00Z');                // Monday 09:00 in Chicago
const base = { hours: week, timeZone: 'America/Chicago', date: '2027-03-02', minutes: 120, teamIds: [], teamMemberId: null, busy: [], nowMs: NOW };
const at = (t: string, tz = 'America/Chicago', d = '2027-03-02') => startMs(d, t, tz)!;

test('slots run from open to the last start that fits', () => { const t = slotTimes(base); assert.equal(t[0], '09:00'); assert.equal(t.at(-1), '15:00'); assert.equal(t.length, 13); });
test('a closed day has no slots', () => assert.deepEqual(slotTimes({ ...base, date: '2027-03-01' }), []));
test('nothing under two hours ahead', () => assert.equal(slotTimes({ ...base, nowMs: at('08:35') })[0], '11:00'));
test('nothing past 90 days', () => assert.deepEqual(slotTimes({ ...base, date: '2027-06-01' }), []));
test('one person: a confirmed booking blocks every overlapping start', () => {
  const t = slotTimes({ ...base, busy: [{ startsAtMs: at('10:00'), minutes: 120, teamMemberId: null }] });
  assert.ok(!t.includes('09:00') && !t.includes('11:30') && t.includes('12:00'));
});
test('a team: only the busy member is blocked, and Anyone stays open while one is free', () => {
  const dana = { startsAtMs: at('10:00'), minutes: 120, teamMemberId: 'dana' };
  const team = { ...base, teamIds: ['dana', 'luis'], busy: [dana] };
  assert.ok(!slotTimes({ ...team, teamMemberId: 'dana' }).includes('10:00'));
  assert.ok(slotTimes({ ...team, teamMemberId: 'luis' }).includes('10:00'));
  assert.ok(slotTimes(team).includes('10:00'));
  assert.ok(!slotTimes({ ...team, busy: [dana, { ...dana, teamMemberId: 'luis' }] }).includes('10:00'));
});
test('spring forward: the missing hour is never offered', () => {
  const sunday = [{ open: '01:00', close: '05:00' }, null, null, null, null, null, null];
  const t = slotTimes({ ...base, hours: sunday, timeZone: 'America/New_York', date: '2027-03-14', minutes: 30 });
  assert.ok(t.includes('01:30') && t.includes('03:00') && !t.includes('02:00') && !t.includes('02:30'));
  assert.equal(startMs('2027-03-14', '02:30', 'America/New_York'), null);
});
test('fall back: the repeated hour is offered once', () => {
  const sunday = [{ open: '00:00', close: '04:00' }, null, null, null, null, null, null];
  const t = slotTimes({ ...base, hours: sunday, timeZone: 'America/New_York', date: '2027-11-07', minutes: 30, nowMs: Date.parse('2027-11-01T15:00:00Z') });
  assert.equal(new Set(t).size, t.length); assert.ok(t.includes('01:00'));
});
test('booking window in the business zone', () =>
  assert.deepEqual(bookingWindow(Date.parse('2027-01-10T23:30:00Z'), 'America/Los_Angeles'), { firstDate: '2027-01-10', lastDate: '2027-04-10' }));
test('status changes', () => {
  assert.equal(nextBookingStatus('requested', 'confirm', 'business'), 'confirmed');
  assert.equal(nextBookingStatus('requested', 'accept', 'owner'), null);
  assert.equal(nextBookingStatus('proposed', 'accept', 'owner'), 'confirmed');
  assert.equal(nextBookingStatus('proposed', 'confirm', 'business'), null);
  assert.equal(nextBookingStatus('confirmed', 'propose', 'business'), 'proposed');
  assert.equal(nextBookingStatus('confirmed', 'cancel', 'owner'), 'cancelled');
  assert.equal(nextBookingStatus('confirmed', 'cancel', 'system'), null);
  assert.equal(nextBookingStatus('requested', 'cancel', 'system'), 'cancelled');
  for (const s of ['declined', 'cancelled', 'expired'] as const) for (const a of ['confirm', 'decline', 'propose', 'accept', 'cancel', 'expire'] as const)
    for (const who of ['owner', 'business', 'system'] as const) assert.equal(nextBookingStatus(s, a, who), null);
});
test('a request expires after 48 hours or at its start, whichever is sooner', () => {
  const h = 3_600_000; assert.equal(expiryMs(0, 60 * h), 48 * h); assert.equal(expiryMs(0, 10 * h), 10 * h);
});
test('the sweep nudges once at 24 hours and expires at the deadline', () => {
  const h = 3_600_000, b = { status: 'requested' as const, createdAtMs: 0, expiresAtMs: 48 * h, nudgedAtMs: null };
  assert.equal(sweepAction(b, 23 * h), null); assert.equal(sweepAction(b, 25 * h), 'nudge');
  assert.equal(sweepAction({ ...b, nudgedAtMs: 24 * h }, 25 * h), null); assert.equal(sweepAction(b, 48 * h), 'expire');
  assert.equal(sweepAction({ ...b, status: 'proposed' }, 25 * h), null); assert.equal(sweepAction({ ...b, status: 'confirmed' }, 99 * h), null);
});
test('hours, services and team are checked', () => {
  assert.equal(validateHours(week).ok, true); assert.equal(validateHours(week.slice(1)).ok, false);
  assert.equal(validateHours([{ open: '17:00', close: '09:00' }, ...week.slice(1)]).ok, false);
  const s = { id: 'a', name: 'Full groom', minutes: 120, priceFromCents: 7500, bookable: true, active: true };
  assert.equal(validateServices([s, { ...s, id: '' }]).ok, true); assert.equal(validateServices([s, s]).ok, false);
  assert.equal(validateServices([{ ...s, minutes: 0 }]).ok, false);
  assert.equal(validateServices(Array.from({ length: 51 }, (_, i) => ({ ...s, id: `s${i}` }))).ok, false);
  assert.equal(validateTeam(Array.from({ length: 51 }, (_, i) => ({ id: `t${i}`, name: 'Dana', active: true }))).ok, false);
});
test('small helpers', () => {
  assert.equal(reminderTypeFor('groomer'), 'grooming'); assert.equal(reminderTypeFor('vet'), 'vet_visit'); assert.equal(reminderTypeFor('trainer'), 'custom');
  assert.equal(formatFromPrice(7500), 'from $75'); assert.equal(formatFromPrice(7550), 'from $75.50'); assert.equal(formatFromPrice(null), '');
  assert.equal(formatBookingWhen({ localDate: '2027-03-02', localTime: '10:00' }), 'Tue, Mar 2 · 10:00 am');
  assert.ok(!isBusinessCategory('park') && isBusinessCategory('groomer'));
});

// Added beyond the brief:
test('the business categories are every place category except park', () =>
  assert.deepEqual([...BUSINESS_CATEGORIES], PLACE_CATEGORY_KEYS.filter((k) => k !== 'park')));
