import test from 'node:test';
import assert from 'node:assert/strict';

import { register } from 'node:module';

// packDayPlans.ts imports its siblings without an extension (mobile's tsconfig requires it); same shim as shared/packGroup.test.ts.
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

const { PACK_DAY_LIMITS } = await import('./packDay.ts');
const {
  QUICK_START_TIMES,
  buildPackDayPlans,
  monthGridDays,
  packDayInviteText,
  absoluteWhenLabel,
  longDayLabel,
  packDayIdFromText,
  packDayScheduleProblem,
  packDayTitle,
  quickDays,
  relativeWhenLabel,
  suggestedSpots,
} = await import('./packDayPlans.ts');

test('plans on a Friday morning', () => {
  const plans = buildPackDayPlans({ dogName: 'Kaju', dogSize: 'S', now: new Date(2026, 11, 11, 10, 0) });
  assert.deepEqual(plans.map((p) => [p.id, p.name, p.format, p.localDate, p.localTime]), [
    ['saturday-stroll', "Kaju's Saturday stroll", 'pack-walk', '2026-12-12', '09:00'],
    ['little-legs', 'Little legs club', 'small-dog', '2026-12-13', '10:00'],
    ['calm-after-work', 'Calm walk after work', 'slow-walk', '2026-12-14', '17:30'],
  ]);
  assert.ok(plans.every((p) => p.durationMinutes === 60 && p.capacity === 8));
});
test('saturday plan rolls a week when 9 AM is under an hour away', () => {
  const [stroll] = buildPackDayPlans({ dogName: 'Kaju', dogSize: 'S', now: new Date(2026, 11, 12, 8, 30) });
  assert.equal(stroll.localDate, '2026-12-19');
});
test('no small-dog plan for medium and bigger dogs', () => {
  for (const size of ['M', 'L', 'XL'] as const) {
    const ids = buildPackDayPlans({ dogName: 'Bo', dogSize: size, now: new Date(2026, 11, 11, 10) }).map((p) => p.id);
    assert.deepEqual(ids, ['saturday-stroll', 'calm-after-work']);
  }
});
test('every plan passes the schedule check', () => {
  for (let day = 0; day < 14; day++) {
    for (const hour of [7, 21]) {
      const now = new Date(2026, 11, 11 + day, hour, 0);
      const plans = buildPackDayPlans({ dogName: 'Kaju', dogSize: 'XS', now });
      assert.equal(plans.length, 3);
      for (const p of plans) assert.equal(packDayScheduleProblem(p.localDate, p.localTime, now.getTime()), null, `${p.id} from ${now}`);
    }
  }
});
test('schedule problems', () => {
  const now = new Date(2026, 11, 11, 10, 0).getTime();
  assert.match(packDayScheduleProblem('2026-12-11', '10:30', now)!, /an hour/);
  assert.match(packDayScheduleProblem('2027-01-20', '09:00', now)!, /30 days/);
  assert.ok(packDayScheduleProblem('2026-12-12', '05:00', now));
  assert.equal(packDayScheduleProblem('2026-12-12', '09:00', now), null);
});
test('titles', () => {
  assert.equal(packDayTitle({ dogName: 'Kaju', format: 'pack-walk', localDate: '2026-12-12', localTime: '09:00' }), "Kaju's Saturday morning pack walk");
  assert.equal(packDayTitle({ dogName: 'Kaju', format: 'slow-walk', localDate: '2026-12-14', localTime: '17:30' }), "Kaju's Monday evening calm walk");
  assert.ok(packDayTitle({ dogName: 'A'.repeat(80), format: 'small-dog', localDate: '2026-12-13', localTime: '10:00' }).length <= PACK_DAY_LIMITS.maxTitleLength);
  // Cutting at the limit never leaves half an emoji behind.
  const emoji = packDayTitle({ dogName: 'A'.repeat(PACK_DAY_LIMITS.maxTitleLength - 1) + '🐶', format: 'pack-walk', localDate: '2026-12-12', localTime: '09:00' });
  assert.equal(emoji, 'A'.repeat(PACK_DAY_LIMITS.maxTitleLength - 1));
});
test('relative labels', () => {
  const now = new Date(2026, 11, 11, 10);
  assert.equal(relativeWhenLabel('2026-12-11', '18:00', now), 'Today · 6 PM');
  assert.equal(relativeWhenLabel('2026-12-12', '09:00', now), 'Tomorrow · Sat Dec 12 · 9 AM');
  assert.equal(relativeWhenLabel('2026-12-17', '17:30', now), 'Thu Dec 17 · 5:30 PM');
});
test('quick days start tomorrow', () => {
  assert.deepEqual(quickDays(new Date(2026, 11, 11, 10)).map((d) => [d.localDate, d.sub]), [
    ['2026-12-12', 'Tomorrow'], ['2026-12-13', 'Sunday'], ['2026-12-19', 'Next Sat'],
  ]);
  assert.deepEqual(QUICK_START_TIMES, ['08:00', '09:00', '10:00', '17:00', '18:00']);
});
test('suggested spots', () => {
  assert.deepEqual(suggestedSpots([]), []);
  assert.deepEqual(suggestedSpots(['Cedar Park, main gate', ' cedar park, main gate ', 'Riverside trailhead', 'Oak Field']), ['Cedar Park, main gate', 'Riverside trailhead']);
});
test('invite text', () => {
  assert.equal(
    packDayInviteText({ dogName: 'Kaju', title: "Kaju's Saturday stroll", whenLabel: 'Sat Dec 12 · 9 AM', url: 'https://godoggydate.com/pack/abc' }),
    "Kaju is hosting a Pack Day: Kaju's Saturday stroll, Sat Dec 12 · 9 AM. Come along! https://godoggydate.com/pack/abc",
  );
});
test('month grid covers 30 days', () => {
  const days = monthGridDays(new Date(2026, 11, 11, 10));
  const inRange = days.filter((d) => d.inRange);
  assert.equal(inRange[0].localDate, '2026-12-11');
  assert.equal(inRange[inRange.length - 1].localDate, '2027-01-10');
  assert.equal(inRange.length, 31);
  assert.equal(days.length % 7, 0);
  assert.equal(days[0].localDate, '2026-12-06'); // Sunday of today's week
});

test('localStartMs reads parts and rejects malformed input', async () => {
  const { localStartMs, packDayScheduleProblem } = await import('./packDayPlans.ts');
  assert.equal(localStartMs('2026-12-19', '09:00'), new Date(2026, 11, 19, 9, 0).getTime());
  assert.equal(localStartMs('', '09:00'), null);
  assert.equal(localStartMs('2026-12-19', 'nine'), null);
  assert.equal(localStartMs('2026-02-31', '09:00'), null);
  const now = new Date(2026, 11, 11, 10, 0).getTime();
  assert.equal(packDayScheduleProblem('2026-13-99x', '09:00', now), 'Pick a date and time.');
  assert.equal(packDayScheduleProblem('2026-12-19', '', now), 'Pick a date and time.');
});
test('absolute labels', () => {
  assert.equal(absoluteWhenLabel('2026-12-12', '09:00'), 'Sat Dec 12 · 9 AM');
  assert.equal(longDayLabel('2026-12-12'), 'Saturday, December 12');
});
test('own Pack Day link is found, others are not', () => {
  const o = ['https://godoggydate.com', 'http://localhost:3000'];
  assert.deepEqual(packDayIdFromText('Come along! https://godoggydate.com/pack/abc123 see you', o), { before: 'Come along! ', id: 'abc123', after: ' see you' });
  assert.equal(packDayIdFromText('http://localhost:3000/pack/x9', o)?.id, 'x9');
  assert.equal(packDayIdFromText('https://evil.com/pack/abc', o), null);
  assert.equal(packDayIdFromText('https://godoggydate.com.evil.com/pack/abc', o), null);
  assert.equal(packDayIdFromText('https://godoggydate.com/d/abc', o), null);
  assert.equal(packDayIdFromText('https://godoggydate.com/pack/abc/extra', o), null);
  assert.equal(packDayIdFromText('https://godoggydate.com/pack/', o), null);
});
