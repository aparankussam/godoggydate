import test from 'node:test';
import assert from 'node:assert/strict';

import { makeSpotDetails } from './spotDetails.ts';

const place = (name: string) => ({ name, address: 'a', lat: 1, lng: 2 });

test('tries alternate ids, keeps answers briefly, drops unlisted spots', async () => {
  let time = 0;
  const asked: string[] = [];
  const details = makeSpotDetails({
    lookup: async (id) => { asked.push(id); return id === 'new' ? place('Vet') : null; },
    fetch: async () => assert.fail('no server call'),
    batch: 20,
    now: () => time,
  });
  const spots = [{ id: 's', placeIds: ['old', 'new'] }, { id: 'gone', placeIds: ['x'] }];
  assert.deepEqual([...(await details(spots)).keys()], ['s']);
  await details([spots[0]]);
  assert.deepEqual([...asked].sort(), ['new', 'old', 'x']);
  time = 10 * 60 * 1000;
  await details([spots[0]]);
  assert.equal(asked.length, 5);
});

test('without a device lookup, asks the server in batches; failures surface', async () => {
  const calls: string[][] = [];
  const details = makeSpotDetails({
    lookup: null,
    fetch: async (ids) => { calls.push(ids); return ids.map((id) => ({ id, ...place(id) })); },
    batch: 2,
  });
  const spots = ['a', 'b', 'c'].map((id) => ({ id, placeIds: [] }));
  assert.equal((await details(spots)).get('c')?.name, 'c');
  assert.deepEqual(calls, [['a', 'b'], ['c']]);
  const down = makeSpotDetails({ lookup: async () => { throw new Error('down'); }, fetch: async () => [], batch: 2 });
  await assert.rejects(down([{ id: 'a', placeIds: ['p'] }]));
});
