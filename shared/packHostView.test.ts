import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Same extensionless-import shim as shared/packGroup.test.ts.
register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND' && /^\\.\\.?\\//.test(specifier)) {
      for (const suffix of ['.ts', '/index.ts']) {
        try { return await nextResolve(specifier + suffix, context); } catch {}
      }
    }
    throw err;
  }
}`),
);

const { attendeeTag, checkinTime, matchesPackFilter, startsIn, timeSpan } = await import('./packHostView.ts');

const H = 3_600_000;

test('startsIn: minutes, hours under 48, days from 48', () => {
  assert.equal(startsIn(1000, 2000), 'Now');
  assert.equal(startsIn(45 * 60_000, 0), '45 min');
  assert.equal(startsIn(1 * H, 0), '1 hour');
  assert.equal(startsIn(17 * H, 0), '17 hours');
  assert.equal(startsIn(47 * H, 0), '47 hours');
  assert.equal(startsIn(48 * H, 0), '2 days');
  assert.equal(startsIn(71 * H, 0), '2 days');
});

test('timeSpan: same and different AM/PM, minutes, midnight rollover', () => {
  assert.equal(timeSpan('09:00', 60), '9 to 10 AM');
  assert.equal(timeSpan('11:30', 60), '11:30 AM to 12:30 PM');
  assert.equal(timeSpan('17:30', 90), '5:30 to 7 PM');
  assert.equal(timeSpan('21:45', 120), '9:45 to 11:45 PM');
  assert.equal(timeSpan('23:30', 60), '11:30 PM to 12:30 AM');
  assert.equal(timeSpan('bad', 60), '');
});

test('checkinTime: 30 minutes before start', () => {
  assert.equal(checkinTime('09:00'), '8:30 AM');
  assert.equal(checkinTime('06:00'), '5:30 AM');
  assert.equal(checkinTime('12:15'), '11:45 AM');
  assert.equal(checkinTime('00:10'), '11:40 PM');
  assert.equal(checkinTime('x'), '');
});

test('attendeeTag: prefers a caution, truncates, handles none', () => {
  assert.equal(attendeeTag({}), null);
  assert.equal(attendeeTag({ temperament: [] }), null);
  assert.equal(attendeeTag({ temperament: ['Playful', 'Reactive on leash only'] }), 'Reactive on leash only');
  assert.equal(attendeeTag({ temperament: ['Playful', 'Calm'] }), 'Playful');
  const long = attendeeTag({ temperament: ['Shy with big dogs until warmed up'] });
  assert.equal(long?.length, 26);
  assert.ok(long?.endsWith('…'));
});

test('matchesPackFilter: weekend, next week, shy-dog friendly', () => {
  const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime();
  const wed = new Date(2026, 11, 9, 12); // Wed 9 Dec 2026
  const sun = new Date(2026, 11, 13, 8);
  const f = (d: number, filter: 'weekend' | 'next-week') => matchesPackFilter({ startsAtMs: at(2026, 12, d), format: 'pack-walk' }, filter, wed);
  assert.ok(!f(11, 'weekend')); // Fri
  assert.ok(f(12, 'weekend') && f(13, 'weekend')); // Sat, Sun
  assert.ok(!f(14, 'weekend') && f(14, 'next-week')); // next Mon
  assert.ok(f(20, 'next-week') && !f(21, 'next-week'));
  assert.ok(matchesPackFilter({ startsAtMs: at(2026, 12, 13), format: 'pack-walk' }, 'weekend', sun));
  assert.ok(!matchesPackFilter({ startsAtMs: at(2026, 12, 14), format: 'pack-walk' }, 'weekend', sun));
  assert.ok(matchesPackFilter({ startsAtMs: 0, format: 'slow-walk' }, 'shy', wed));
  assert.ok(!matchesPackFilter({ startsAtMs: 0, format: 'small-dog' }, 'shy', wed));
});
