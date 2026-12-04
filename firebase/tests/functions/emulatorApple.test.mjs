// The emulator's fake Apple (firebase/functions/src/emulatorApple.ts) must never
// answer outside the Functions emulator, or once any Apple credential exists.
// Needs only a built firebase/functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const { withEmulatorFake, FAKE_BUSINESSES } = fromFunctions('./lib/emulatorApple.js');

const real = { lookupBusiness: async () => 'real', placeDetails: async () => 'real' };
const none = { teamId: '', keyId: '', privateKey: '' };
const ask = async (env, credentials) => {
  const apple = withEmulatorFake(real, () => credentials, env);
  return [await apple.lookupBusiness({ placeId: FAKE_BUSINESSES[0].ids[0] }), await apple.placeDetails(FAKE_BUSINESSES[0].ids[0])];
};

test('the fake cannot answer outside the emulator', async () => {
  for (const env of [{}, { FUNCTIONS_EMULATOR: 'false' }, { FUNCTIONS_EMULATOR: '1' }, { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', GCLOUD_PROJECT: 'demo-godoggydate' }]) {
    assert.deepEqual(await ask(env, none), ['real', 'real']);
  }
});

test('any Apple credential turns the fake off, even in the emulator', async () => {
  for (const key of Object.keys(none)) {
    assert.deepEqual(await ask({ FUNCTIONS_EMULATOR: 'true' }, { ...none, [key]: 'set' }), ['real', 'real']);
  }
});

test('in the emulator with no credentials, listings are obviously fake and unknown names are refused', async () => {
  const apple = withEmulatorFake(real, () => none, { FUNCTIONS_EMULATOR: 'true' });
  const found = await apple.lookupBusiness({ query: { name: 'fake test vet one', address: '', lat: 0, lng: 0 } });
  assert.equal(found.name, 'FAKE Test Vet One');
  assert.equal(await apple.lookupBusiness({ query: { name: '12 Main St', address: '', lat: 0, lng: 0 } }), null);
  assert.match((await apple.placeDetails('I1234567890')).name, /^FAKE listing/);
  assert.ok(FAKE_BUSINESSES.every((b) => b.name.startsWith('FAKE ')));
});
