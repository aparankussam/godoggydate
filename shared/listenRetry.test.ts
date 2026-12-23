import test from 'node:test';
import assert from 'node:assert/strict';
import { listenWithRetry } from './listenRetry.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('restarts a listener that fails, until it works, and stops the live one', async () => {
  let starts = 0;
  let stops = 0;
  const off = listenWithRetry((retry) => {
    starts += 1;
    if (starts < 3) setTimeout(retry, 0);
    return () => { stops += 1; };
  }, 2);
  await wait(60);
  assert.equal(starts, 3);
  off();
  assert.equal(stops, 1);
});

test('gives up after the limit', async () => {
  let starts = 0;
  listenWithRetry((retry) => { starts += 1; retry(); return () => {}; }, 1, 2);
  await wait(60);
  assert.equal(starts, 3); // the first try and two retries
});

test('closing cancels a retry that is waiting', async () => {
  let starts = 0;
  const off = listenWithRetry((retry) => { starts += 1; retry(); return () => {}; }, 10);
  off();
  await wait(60);
  assert.equal(starts, 1);
});
