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
  bookingWindow, BUSINESS_CATEGORIES, isLocalDate, isPhone, expiryMs, formatBookingWhen, formatClock, formatFromPrice, isBusinessCategory, nextBookingStatus,
  isFree, lateRequests, reminderTypeFor, slotTimes, startMs, sweepAction, timeZoneChoices, timeZoneName, sameClock, usTimeZone, validateHours, validateServices, validateTeam,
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
test('a team: a booking with nobody named holds its time for everyone', () => {
  const nobody = { startsAtMs: at('10:00'), minutes: 120, teamMemberId: null };
  for (const teamMemberId of ['dana', 'luis', null]) {
    const t = slotTimes({ ...base, teamIds: ['dana', 'luis'], teamMemberId, busy: [nobody] });
    assert.ok(!t.includes('09:00') && !t.includes('11:30') && t.includes('12:00'), String(teamMemberId));
  }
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

test('a status change ignores inherited keys', () => {
  const bad = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];
  for (const a of bad) for (const who of ['owner', 'business', 'system'] as const) for (const s of ['requested', 'proposed', 'confirmed'] as const)
    assert.equal(nextBookingStatus(s, a as never, who), null);
  for (const x of bad) {
    assert.equal(nextBookingStatus(x as never, 'cancel', 'owner'), null);
    assert.equal(nextBookingStatus('requested', 'cancel', x as never), null);
  }
});
test('a repeated autumn hour uses the earlier instant', () =>
  assert.equal(startMs('2027-11-07', '01:30', 'America/New_York'), Date.parse('2027-11-07T05:30:00Z')));
test('a local date must be a real calendar date', () => {
  for (const ok of ['2027-03-02', '2028-02-29']) assert.equal(isLocalDate(ok), true);
  for (const bad of ['2027-02-30', '2027-02-29', '2027-3-2', '2027-13-01', '', 20270302]) assert.equal(isLocalDate(bad), false);
});
test('a phone number must be one that can be dialled', () => {
  for (const ok of ['512-555-0142', '(512) 555-0142', '+1 512 555 0142', '5550142', '+44 20 7946 0958']) assert.equal(isPhone(ok), true, ok);
  for (const bad of ['abcdefg', '12', '', '555-CALL-NOW', '1234567890123456', 5125550142, null]) assert.equal(isPhone(bad), false, String(bad));
});
test('a stored time reads as people say it', () => {
  assert.deepEqual(['00:00', '09:05', '12:30', '23:30'].map(formatClock), ['12:00 am', '9:05 am', '12:30 pm', '11:30 pm']);
});
test('midnight and noon read as 12', () => {
  const when = (t: string) => formatBookingWhen({ localDate: '2027-03-02', localTime: t });
  assert.ok(when('00:05').endsWith('12:05 am')); assert.ok(when('12:30').endsWith('12:30 pm')); assert.ok(when('09:30').endsWith('9:30 am'));
  assert.equal(when('10:00'), 'Tue, Mar 2 · 10:00 am');
});
test('the two-hour and 90-day limits include their edge', () => {
  const tue = { ...base, minutes: 30 };
  const seven = at('07:00');
  assert.equal(slotTimes({ ...tue, nowMs: seven })[0], '09:00');
  assert.equal(slotTimes({ ...tue, nowMs: seven + 60_000 })[0], '09:30');
  const now = Date.parse('2027-03-03T16:00:00Z');
  const t = slotTimes({ ...tue, date: '2027-06-01', nowMs: now });
  assert.ok(t.includes('11:00') && !t.includes('11:30') && t.at(-1) === '11:00');
  assert.equal(bookingWindow(now, 'America/Chicago').lastDate, '2027-06-01');
});
test('services are cleaned and checked', () => {
  const s = { id: 'a', name: 'Full groom', minutes: 120, priceFromCents: 7500, bookable: true, active: true };
  const r = validateServices([{ ...s, name: '  Full groom  ', extra: 'x' }]);
  assert.ok(r.ok); assert.deepEqual(r.value, [s]);
  const bad = [[{ ...s, name: '  ' }], Array.from({ length: 51 }, (_, i) => ({ ...s, id: `s${i}` })), [{ ...s, minutes: 3 }], [{ ...s, minutes: 7 }], [{ ...s, minutes: 485 }],
    [s, { ...s }], [{ ...s, id: 'x'.repeat(41) }]];
  for (const v of bad) { const c = validateServices(v); assert.ok(!c.ok && c.message.length > 0); }
});
test('the team list is cleaned and checked', () => {
  const m = { id: 'd', name: 'Dana', active: true };
  const r = validateTeam([{ ...m, name: ' Dana ', extra: 1 }]);
  assert.ok(r.ok); assert.deepEqual(r.value, [m]);
  const bad = [Array.from({ length: 51 }, (_, i) => ({ ...m, id: `t${i}` })), [{ ...m, name: ' ' }], [m, { ...m }]];
  for (const v of bad) { const c = validateTeam(v); assert.ok(!c.ok && c.message.length > 0); }
});
test('opening hours are checked', () => {
  for (const v of [week.slice(1), [{ open: '09:00', close: '09:00' }, ...week.slice(1)], [{ open: '10:00', close: '09:00' }, ...week.slice(1)], [{ open: '9:00', close: '17:00' }, ...week.slice(1)]])
    assert.equal(validateHours(v).ok, false);
  assert.equal(validateHours([null, ...week.slice(1)]).ok, true);
});

test('a time zone reads as a plain name, and the choices keep one that is off the list', () => {
  assert.deepEqual([timeZoneName('America/Chicago'), timeZoneName('America/Phoenix'), timeZoneName('America/Detroit'), timeZoneName('America/North_Dakota/New_Salem')],
    ['Central time', 'Arizona time', 'Detroit time', 'New Salem time']);
  assert.equal(timeZoneChoices('America/Chicago').length, 7);
  assert.equal(timeZoneChoices('America/Detroit').at(-1), 'America/Detroit');
});

test('zones that keep the same clock all year are one zone to people', () => {
  assert.equal(sameClock('America/Detroit', 'America/New_York'), true);
  assert.equal(sameClock('America/Phoenix', 'America/Denver'), false);
  assert.equal(usTimeZone('America/Indiana/Indianapolis'), 'America/New_York');
  assert.equal(usTimeZone('Europe/London'), 'Europe/London');
});

test('a booking of someone who has left still takes one of the people who are free', () => {
  const at = Date.parse('2027-03-01T15:00:00Z');
  const of = (teamMemberId: string) => ({ teamMemberId, startsAtMs: at, minutes: 60 });
  assert.equal(isFree([of('gone')], ['a'], null, at, 30), false);
  assert.equal(isFree([of('gone')], ['a'], 'a', at, 30), false);
  assert.equal(isFree([of('gone')], ['a', 'b'], 'b', at, 30), true);
  assert.equal(isFree([of('gone'), of('a')], ['a', 'b'], 'b', at, 30), false);
  assert.equal(isFree([of('gone')], ['a', 'b'], 'gone', at, 30), true);   // accepting a time suggested before they left
});

test('a request is late from its 24th hour, and nothing but a request is', () => {
  const at = (hours: number, status = 'requested') => ({ status, createdAtMs: NOW - hours * 3_600_000 });
  assert.deepEqual(lateRequests([at(23.9), at(24), at(30.5), at(40, 'confirmed'), at(40, 'proposed')], NOW), { count: 2, hours: 30 });
  assert.deepEqual(lateRequests([at(1)], NOW), { count: 0, hours: 0 });
});
