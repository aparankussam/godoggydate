// Callable tests for firebase/functions/src/spots.ts and appleMaps.ts. Needs the
// auth, firestore and functions emulators (project demo-godoggydate) and a built
// firebase/functions. The callables run in this process with a fake Apple, so no
// key and no network is needed. Fresh random ids per test; never cleared.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync, verify } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

const projectId = 'demo-godoggydate';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const adminSdk = fromFunctions('firebase-admin');
const serverApp = adminSdk.initializeApp({ projectId });
const serverDb = serverApp.firestore();
const { makeSpotFunctions, APPLE_DAILY_CALLS } = fromFunctions('./lib/spots.js');
const { makeAppleMaps } = fromFunctions('./lib/appleMaps.js');
const { deleteUserData } = fromFunctions('./lib/accountCleanup.js');
const { SPOT_DAILY_LIMITS, SPOT_CONTACT_MESSAGE, SPOT_MAX_CITIES, duplicateLine } = fromFunctions('./lib/spotRules.js');
const { CONTENT_FILTER_MESSAGE } = fromFunctions('./lib/contentFilter.js');

// ── A fake Apple Maps Server API ─────────────────────────────────────────────

const world = { businesses: [], addresses: [], mode: 'up', calls: [] };
const keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'pem' });
const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
const asPlace = (p) => ({
  id: p.id, alternateIds: p.alternateIds, name: p.name,
  coordinate: { latitude: p.lat, longitude: p.lng },
  formattedAddressLines: [p.street, `${p.city}, ${p.state}  00000`, 'United States'],
  structuredAddress: { locality: p.city, administrativeAreaCode: p.state, fullThoroughfare: p.street },
});
const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
async function fakeFetch(input, init) {
  const url = new URL(input);
  world.calls.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), auth: init.headers.Authorization });
  // As noisy as a real network failure could be: the URL is in the error.
  if (world.mode === 'down') throw new TypeError(`fetch failed: ${url.href}`);
  if (url.pathname === '/v1/token') return json(200, { accessToken: 'access', expiresInSeconds: 1800 });
  if (world.mode === 'quota') return json(429, { message: 'quota' });
  if (url.pathname.startsWith('/v1/place/')) {
    const id = decodeURIComponent(url.pathname.slice('/v1/place/'.length));
    const found = [...world.businesses, ...world.addresses].find((p) => p.id === id || p.knownAs?.includes(id));
    return found ? json(200, asPlace(found)) : json(404, { message: 'not found' });
  }
  if (url.pathname === '/v1/search') {
    const q = flat(url.searchParams.get('q'));
    const pool = url.searchParams.get('resultTypeFilter') === 'Poi' ? world.businesses : [...world.businesses, ...world.addresses];
    return json(200, { results: pool.filter((p) => flat(p.name).includes(q) || q.includes(flat(p.name))).map(asPlace) });
  }
  return json(404, {});
}
const credentials = () => ({ teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey });
const apple = makeAppleMaps({ fetchFn: fakeFetch, credentials });

const alerts = [];
const blockedPairs = new Set();
const server = makeSpotFunctions({
  db: serverDb,
  apple,
  isBlockedEitherWay: async (a, b) => blockedPairs.has(`${a}|${b}`) || blockedPairs.has(`${b}|${a}`),
  photoUrlPolicy: () => ({ buckets: ['demo-godoggydate.appspot.com'], allowEmulator: true }),
  sendOpsAlert: async (text) => { alerts.push(text); },
});

// ── Helpers ──────────────────────────────────────────────────────────────────

let env;
const apps = [];
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host, port: Number(port) } });
});
after(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
  await env?.cleanup();
  await serverApp.delete();
});

async function admin(fn) {
  let out;
  await env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore()); });
  return out;
}
const seed = (path, data) => admin((db) => setDoc(doc(db, path), data));
const read = (path) => admin(async (db) => (await getDoc(doc(db, path))).data());
const list = (path) => admin(async (db) => (await getDocs(collection(db, path))).docs.map((d) => ({ id: d.id, ...d.data() })));
const spotsWith = (placeId) => admin(async (db) =>
  (await getDocs(query(collection(db, 'spots'), where('placeIds', 'array-contains', placeId)))).docs.map((d) => d.data()));

const dog = (city, state = 'TX', name = 'Mochi') => ({
  photos: ['_placeholder_', '_placeholder_', '_placeholder_'], name, breed: 'Corgi', age: '3', sex: 'female',
  size: 'small', energyLevel: 3, temperament: ['friendly'], city, state,
});

const as = (uid) => ({ auth: { uid } });
const run = (uid, name, data) => server[name].run(data, as(uid));

/** A real account (onDogProfileFounding deletes dogs whose uid has none) with a finished dog. */
async function member(city = 'Testville', profile) {
  const app = initializeApp({ projectId, apiKey: 'demo-key' }, randomUUID());
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const functions = getFunctions(app);
  const [functionsHost, functionsPort] = (process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001').split(':');
  connectFunctionsEmulator(functions, functionsHost, Number(functionsPort));
  const { user } = await createUserWithEmailAndPassword(auth, `${randomUUID()}@example.test`, randomUUID());
  await seed(`dogs/${user.uid}`, profile ?? dog(city));
  const call = (name, data) => httpsCallable(functions, name)(data).then((r) => r.data);
  const uid = user.uid;
  return { uid, call, do: (name, data) => run(uid, name, data) };
}

const refuses = (promise, code, message) =>
  assert.rejects(promise, (e) => {
    assert.equal(e.code, code, e.message);
    if (message) assert.equal(e.message, message);
    return true;
  });

const somewhere = () => ({ lat: 25 + Math.random() * 20, lng: -120 + Math.random() * 40 });
/** A new listing in the fake Apple, far from every other one. */
function business(over = {}) {
  const tag = randomUUID().slice(0, 8);
  const p = { id: `I${tag}`, alternateIds: [], name: `Paws ${tag}`, street: '12 Oak Street', city: 'Testville', state: 'TX', ...somewhere(), ...over };
  world.businesses.push(p);
  return p;
}
/** A house, which Apple knows by id but never lists as a business. */
function bareAddress() {
  const street = `${1 + Math.floor(Math.random() * 9000)} Elm Street`;
  const p = { id: `A${randomUUID()}`, name: street, street, city: 'Testville', state: 'TX', ...somewhere() };
  world.addresses.push(p);
  return p;
}
const queryFor = (p, over = {}) => ({ name: p.name, address: `${p.street}, ${p.city}`, lat: p.lat, lng: p.lng, ...over });
const suggest = (m, p, category = 'vet') => m.do('suggestSpot', { category, placeId: p.id });
const spotFor = async (m) => (await suggest(m, business())).spotId;
const totals = async (spotId) => {
  const { wags, growls, score } = await read(`spots/${spotId}`);
  return { wags, growls, score };
};
const voteId = (m, spotId) => `${m.uid}__${spotId}`;
const howlCount = async (spotId) => (await read(`spots/${spotId}`)).howls;
const today = () => new Date().toISOString().slice(0, 10);
const quotaPath = (uid) => `cityQuotas/${uid}_${today()}`;
const appleCallsPath = () => `cityQuotas/appleCalls_${today()}`;
const appleCalls = async () => (await read(appleCallsPath()))?.calls ?? 0;
const setAppleCalls = (calls) => seed(appleCallsPath(), { day: today(), calls });

// ── Apple access ─────────────────────────────────────────────────────────────

describe('appleMaps', () => {
  test('signs a server token with the key and calls with the access token', async () => {
    const p = business();
    world.calls.length = 0;
    const found = await makeAppleMaps({ fetchFn: fakeFetch, credentials }).lookupBusiness({ placeId: p.id });
    assert.deepEqual(found, { ids: [p.id], name: p.name, address: '12 Oak Street, Testville, TX  00000, United States', lat: p.lat, lng: p.lng });
    const [token, ...rest] = world.calls;
    const [head, body, signature] = token.auth.replace('Bearer ', '').split('.');
    const part = (s) => JSON.parse(Buffer.from(s, 'base64url').toString());
    assert.deepEqual(part(head), { alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
    assert.equal(part(body).iss, 'TEAM123456');
    assert.ok(part(body).exp > part(body).iat);
    assert.ok(verify('sha256', Buffer.from(`${head}.${body}`), { key: keys.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
    assert.ok(rest.length > 0 && rest.every((c) => c.auth === 'Bearer access'));
    assert.ok(rest.some((c) => c.path === '/v1/search' && c.query.resultTypeFilter === 'Poi'));
  });

  test('a bare address is not a business, by id or by search', async () => {
    const home = bareAddress();
    assert.equal(await apple.lookupBusiness({ placeId: home.id }), null);
    assert.equal(await apple.lookupBusiness({ query: queryFor(home) }), null);
    assert.equal(await apple.lookupBusiness({ placeId: 'I-unknown' }), null);
  });

  test('an older iPhone (no id) is matched by name and location only', async () => {
    const p = business();
    assert.deepEqual((await apple.lookupBusiness({ query: queryFor(p) })).ids, [p.id]);
    assert.equal(await apple.lookupBusiness({ query: queryFor(p, { lat: p.lat + 0.01 }) }), null);
    assert.equal(await apple.lookupBusiness({ query: queryFor(p, { name: 'Paws' }) }), null);
  });

  test('a home-based business has its full address', async () => {
    const p = business({ street: '7 Maple Court Apt 2' });
    assert.match((await apple.lookupBusiness({ placeId: p.id })).address, /^7 Maple Court Apt 2, /);
  });

  test('a failure never carries the searched name or coordinates in the error', async () => {
    const p = business();
    world.mode = 'down';
    try {
      await assert.rejects(
        apple.lookupBusiness({ query: queryFor(p) }),
        (e) => !`${e.message} ${e.stack}`.includes(p.name.slice(-8)) && !e.cause,
      );
    } finally {
      world.mode = 'up';
    }
  });

  test('an unreadable answer doesn’t quote Apple’s data in the error', async () => {
    const broken = makeAppleMaps({
      credentials,
      fetchFn: async (input) => (new URL(input).pathname === '/v1/token'
        ? json(200, { accessToken: 'access', expiresInSeconds: 1800 })
        : { ok: true, status: 200, json: async () => JSON.parse('SecretVetName') }),
    });
    await assert.rejects(broken.placeDetails('I1'), (e) => !e.message.includes('SecretVet'));
  });
});

// ── Suggesting ───────────────────────────────────────────────────────────────

describe('suggestSpot', () => {
  test('creates a spot with Apple ids, empty totals and the suggester’s city', async () => {
    const m = await member('Farburg');
    const alt = `ALT${randomUUID()}`;
    const p = business({ alternateIds: [alt] });
    const { spotId, exists } = await suggest(m, p);
    assert.equal(exists, false);
    const spot = await read(`spots/${spotId}`);
    assert.deepEqual(Object.keys(spot).sort(), ['category', 'cityKeys', 'createdAtMs', 'growls', 'howls', 'id', 'placeIds', 'score', 'wags']);
    assert.deepEqual(
      [spot.id, spot.category, spot.placeIds, spot.cityKeys, spot.wags, spot.growls, spot.score],
      [spotId, 'vet', [p.id, alt], ['farburg-tx'], 0, 0, 0],
    );
    for (const id of [p.id, alt]) assert.deepEqual(await read(`spotAliases/vet__${id}`), { spotId });
  });

  test('two members at once make one business; the other is told it exists', async () => {
    const [a, b] = [await member(), await member()];
    const p = business();
    const out = await Promise.all([suggest(a, p), suggest(b, p)]);
    assert.equal(out[0].spotId, out[1].spotId);
    assert.deepEqual(out.map((o) => o.exists).sort(), [false, true]);
    assert.equal((await spotsWith(p.id)).length, 1);
    assert.equal(duplicateLine('vet'), 'That vet has already been suggested. Cast your vote instead.');
  });

  test('the same listing under an alternate id is still a duplicate', async () => {
    const m = await member();
    const alt = `ALT${randomUUID()}`;
    const p = business({ alternateIds: [alt], knownAs: [alt] });
    const { spotId } = await suggest(m, p);
    assert.deepEqual(await m.do('suggestSpot', { category: 'vet', placeId: alt }), { spotId, exists: true });
    // An id nobody has seen, which Apple resolves to the same business.
    const newer = `NEW${randomUUID()}`;
    p.knownAs.push(newer);
    assert.deepEqual(await m.do('suggestSpot', { category: 'vet', placeId: newer }), { spotId, exists: true });
    assert.deepEqual(await read(`spotAliases/vet__${newer}`), { spotId });
    assert.ok((await read(`spots/${spotId}`)).placeIds.includes(newer));
    // An older iPhone, with no id at all.
    assert.deepEqual(await m.do('suggestSpot', { category: 'vet', query: queryFor(p) }), { spotId, exists: true });
    assert.equal((await spotsWith(p.id)).length, 1);
  });

  test('an older iPhone can suggest a new business by name and location', async () => {
    const m = await member();
    const p = business();
    const { spotId, exists } = await m.do('suggestSpot', { category: 'trainer', query: queryFor(p) });
    assert.equal(exists, false);
    assert.deepEqual((await read(`spots/${spotId}`)).placeIds, [p.id]);
  });

  test('the same listing may be suggested in another category', async () => {
    const m = await member();
    const p = business();
    const vet = await suggest(m, p);
    const shop = await suggest(m, p, 'petstore');
    assert.equal(shop.exists, false);
    assert.notEqual(shop.spotId, vet.spotId);
  });

  test('suggesting a known business from another town puts it in that town’s poll', async () => {
    const [local, visitor] = [await member(), await member('Farburg')];
    const p = business();
    const { spotId } = await suggest(local, p);
    await suggest(visitor, p);
    assert.deepEqual((await read(`spots/${spotId}`)).cityKeys, ['testville-tx', 'farburg-tx']);
  });

  test('adding a city to a known business spends the suggester’s daily suggestions, by id or by search', async () => {
    const [local, visitor] = [await member(), await member('Farburg')];
    const p = business();
    const { spotId } = await suggest(local, p);
    await suggest(visitor, p);
    assert.equal((await read(quotaPath(visitor.uid))).spotSuggestions, 1);
    await suggest(visitor, p);
    assert.equal((await read(quotaPath(visitor.uid))).spotSuggestions, 1, 'nothing new the second time');
    const spent = await member('Nearton');
    await seed(quotaPath(spent.uid), { spotSuggestions: SPOT_DAILY_LIMITS.suggestions });
    await refuses(suggest(spent, p), 'resource-exhausted');
    await refuses(spent.do('suggestSpot', { category: 'vet', query: queryFor(p) }), 'resource-exhausted');
    assert.deepEqual((await read(`spots/${spotId}`)).cityKeys, ['testville-tx', 'farburg-tx']);
  });

  test('a business holds a limited number of cities; past that, suggesting and voting still work', async () => {
    const m = await member();
    const p = business();
    const { spotId } = await suggest(m, p);
    assert.equal(SPOT_MAX_CITIES, 50);
    const full = Array.from({ length: SPOT_MAX_CITIES }, (_, i) => `town${i}-tx`);
    await admin((db) => setDoc(doc(db, `spots/${spotId}`), { cityKeys: full }, { merge: true }));
    const [late, voter] = [await member('Lateville'), await member('Voteville')];
    assert.deepEqual(await suggest(late, p), { spotId, exists: true });
    assert.deepEqual(await late.do('suggestSpot', { category: 'vet', query: queryFor(p) }), { spotId, exists: true });
    assert.equal((await read(quotaPath(late.uid)))?.spotSuggestions, undefined, 'nothing added, nothing spent');
    await voter.do('voteSpot', { spotId, vote: 'wag' });
    assert.deepEqual((await read(`spots/${spotId}`)).cityKeys, full);
    assert.deepEqual(await totals(spotId), { wags: 1, growls: 0, score: 1 });
  });

  test('a bare address is refused and nothing is saved', async () => {
    const m = await member();
    const home = bareAddress();
    const message = 'Pick a business listing from Apple Maps. A plain address can’t be added.';
    await refuses(suggest(m, home, 'sitter'), 'failed-precondition', message);
    await refuses(m.do('suggestSpot', { category: 'sitter', query: queryFor(home) }), 'failed-precondition', message);
    assert.equal((await spotsWith(home.id)).length, 0);
  });

  test('Apple down or over quota: a retry message, and nothing unverified is saved', async () => {
    const m = await member();
    const p = business();
    const retry = 'Apple Maps isn’t answering right now. Try again in a little while.';
    try {
      for (const mode of ['down', 'quota']) {
        world.mode = mode;
        await refuses(suggest(m, p), 'unavailable', retry);
        await refuses(m.do('suggestSpot', { category: 'vet', query: queryFor(p) }), 'unavailable', retry);
      }
    } finally {
      world.mode = 'up';
    }
    assert.equal((await spotsWith(p.id)).length, 0);
    assert.equal(await read(`spotAliases/vet__${p.id}`), undefined);
  });

  test('bad input is refused', async () => {
    const m = await member();
    const p = business();
    await refuses(suggest(m, p, 'spa'), 'invalid-argument');
    await refuses(m.do('suggestSpot', { category: 'vet' }), 'invalid-argument');
    await refuses(m.do('suggestSpot', { category: 'vet', placeId: 7 }), 'invalid-argument');
    await refuses(m.do('suggestSpot', { category: 'vet', query: queryFor(p, { lat: 'north' }) }), 'invalid-argument');
    await refuses(m.do('suggestSpot', { category: 'vet', query: queryFor(p, { name: ' ' }) }), 'invalid-argument');
    await refuses(server.suggestSpot.run({ category: 'vet', placeId: p.id }, {}), 'unauthenticated');
  });

  test('a member with no city is told to add it; an unfinished profile is refused', async () => {
    const homeless = await member();
    // Complete without a city, as an old profile with coordinates is.
    await seed(`dogs/${homeless.uid}`, { ...dog('', ''), lat: 30, lng: -97 });
    await refuses(suggest(homeless, business()), 'failed-precondition', 'Add your city to your dog’s profile first.');
    const maker = await member();
    const spotId = await spotFor(maker);
    await maker.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    const unfinished = await member('', { name: 'Half', city: 'Testville', state: 'TX' });
    const message = 'Finish your dog’s profile first.';
    await refuses(suggest(unfinished, business()), 'failed-precondition', message);
    await refuses(unfinished.do('voteSpot', { spotId, vote: 'wag' }), 'failed-precondition', message);
    await refuses(unfinished.do('replyToHowl', { voteId: voteId(maker, spotId), text: 'hi' }), 'failed-precondition', message);
    await refuses(unfinished.do('upvoteHowl', { voteId: voteId(maker, spotId), on: true }), 'failed-precondition', message);
  });

  test('daily limits: new businesses and Apple lookups', async () => {
    const m = await member();
    const known = business();
    const { spotId } = await suggest(m, known);
    await seed(quotaPath(m.uid), { spotSuggestions: SPOT_DAILY_LIMITS.suggestions });
    await refuses(suggest(m, business()), 'resource-exhausted');
    // A duplicate adds nothing, so it still answers.
    assert.deepEqual(await suggest(m, known), { spotId, exists: true });
    await seed(quotaPath(m.uid), { spotLookups: SPOT_DAILY_LIMITS.lookups });
    world.calls.length = 0;
    await refuses(suggest(m, business()), 'resource-exhausted');
    assert.equal(world.calls.length, 0);
  });
});

describe('spotDetails', () => {
  test('looks names up from Apple by place id and keeps them for ten minutes at most', async () => {
    const m = await member();
    const p = business();
    const { spotId } = await suggest(m, p);
    world.calls.length = 0;
    const expected = [{ id: spotId, name: p.name, address: '12 Oak Street, Testville, TX  00000, United States', lat: p.lat, lng: p.lng }];
    assert.deepEqual(await m.do('spotDetails', { spotIds: [spotId, spotId, 'nope'] }), expected);
    const asked = world.calls.length;
    assert.ok(asked > 0);
    assert.deepEqual(await m.do('spotDetails', { spotIds: [spotId] }), expected);
    assert.equal(world.calls.length, asked, 'cached');
    p.name = 'Renamed';
    const realNow = Date.now;
    Date.now = () => realNow() + 10 * 60 * 1000 + 1;
    try {
      assert.equal((await m.do('spotDetails', { spotIds: [spotId] }))[0].name, 'Renamed');
    } finally {
      Date.now = realNow;
    }
  });

  test('falls back to an alternate id, and leaves out a business Apple no longer knows', async () => {
    const m = await member();
    const alt = `ALT${randomUUID()}`;
    const [moved, gone] = [business({ alternateIds: [alt] }), business()];
    const ids = [(await suggest(m, moved)).spotId, (await suggest(m, gone)).spotId];
    moved.id = alt;
    gone.id = 'retired';
    assert.deepEqual((await m.do('spotDetails', { spotIds: ids })).map((d) => d.id), [ids[0]]);
  });

  test('Apple down: a retry message; bad input and the daily cap are refused', async () => {
    const m = await member();
    const { spotId } = await suggest(m, business());
    world.mode = 'down';
    try {
      await refuses(m.do('spotDetails', { spotIds: [spotId] }), 'unavailable');
    } finally {
      world.mode = 'up';
    }
    await refuses(m.do('spotDetails', { spotIds: [] }), 'invalid-argument');
    await refuses(m.do('spotDetails', { spotIds: ['a/b'] }), 'invalid-argument');
    await refuses(m.do('spotDetails', { spotIds: Array(21).fill(spotId) }), 'invalid-argument');
    await refuses(server.spotDetails.run({ spotIds: [spotId] }, {}), 'unauthenticated');
    await seed(quotaPath(m.uid), { spotDetails: SPOT_DAILY_LIMITS.details });
    await refuses(m.do('spotDetails', { spotIds: [spotId] }), 'resource-exhausted');
  });
});

describe('who may use Apple, and how much', () => {
  const retry = 'Apple Maps isn’t answering right now. Try again in a little while.';

  test('spotDetails needs a dog profile with a city and state, finished or not', async () => {
    const maker = await member();
    const spotId = await spotFor(maker);
    const message = 'Add your city to your dog’s profile first.';
    world.calls.length = 0;
    for (const profile of [{ name: 'Half' }, { name: 'Half', city: 'Testville' }, { name: 'Half', state: 'TX' }]) {
      const nobody = await member('', profile);
      await refuses(nobody.do('spotDetails', { spotIds: [spotId] }), 'failed-precondition', message);
    }
    await refuses(run(`ghost-${randomUUID()}`, 'spotDetails', { spotIds: [spotId] }), 'failed-precondition', message);
    assert.equal(world.calls.length, 0);
    const viewer = await member('', { name: 'Half', city: 'Testville', state: 'TX' });
    assert.equal((await viewer.do('spotDetails', { spotIds: [spotId] })).length, 1);
  });

  test('every Apple call is counted for the whole team, alternate ids included', async () => {
    const m = await member();
    const alt = `ALT${randomUUID()}`;
    const p = business({ alternateIds: [alt] });
    await setAppleCalls(0);
    world.calls.length = 0;
    const { spotId } = await suggest(m, p);
    assert.ok(world.calls.length >= 2, 'the place and the business search');
    assert.equal(await appleCalls(), world.calls.length);
    p.id = alt; // the first id is gone, so details takes two calls
    await setAppleCalls(0);
    world.calls.length = 0;
    assert.equal((await m.do('spotDetails', { spotIds: [spotId] })).length, 1);
    assert.equal(world.calls.length, 2);
    assert.equal(await appleCalls(), 2);
  });

  test('at the team’s daily cap Apple isn’t called, and both callables ask to retry', async () => {
    assert.equal(APPLE_DAILY_CALLS, 20000);
    const m = await member();
    const alt = `ALT${randomUUID()}`;
    const p = business({ alternateIds: [alt] });
    const { spotId } = await suggest(m, p);
    try {
      await setAppleCalls(APPLE_DAILY_CALLS);
      world.calls.length = 0;
      await refuses(suggest(m, business()), 'unavailable', retry);
      await refuses(m.do('spotDetails', { spotIds: [spotId] }), 'unavailable', retry);
      assert.equal(world.calls.length, 0);
      // A listing already here needs no Apple call.
      assert.deepEqual(await suggest(m, p), { spotId, exists: true });
      // One call left: the first id is gone and the alternate is never asked.
      p.id = alt;
      await setAppleCalls(APPLE_DAILY_CALLS - 1);
      await refuses(m.do('spotDetails', { spotIds: [spotId] }), 'unavailable', retry);
      assert.equal(world.calls.length, 1);
      assert.equal(await appleCalls(), APPLE_DAILY_CALLS);
    } finally {
      await setAppleCalls(0);
    }
  });
});

describe('Apple’s storage rule', () => {
  /** Every document in the emulator project, subcollections included, as text. */
  async function dump(parent) {
    let out = '';
    for (const c of await parent.listCollections()) {
      for (const ref of await c.listDocuments()) {
        out += `${ref.path} ${JSON.stringify((await ref.get()).data()) ?? ''}\n${await dump(ref)}`;
      }
    }
    return out;
  }

  test('no document written by a callable, log line or alert holds the name, address or coordinates', async () => {
    const [m, other] = [await member(), await member()];
    const tag = randomUUID().replaceAll('-', '');
    const p = business({ name: `Zeta${tag}`, street: `1 Quux${tag} Lane`, lat: 33.123456789, lng: -91.987654321 });
    const logged = [];
    const originals = ['log', 'info', 'warn', 'error'].map((k) => [k, console[k]]);
    originals.forEach(([k]) => { console[k] = (...args) => logged.push(args.map((a) => a?.stack ?? JSON.stringify(a)).join(' ')); });
    alerts.length = 0;
    try {
      world.mode = 'down';
      await refuses(m.do('suggestSpot', { category: 'vet', query: queryFor(p) }), 'unavailable');
      world.mode = 'up';
      const { spotId } = await m.do('suggestSpot', { category: 'vet', query: queryFor(p) });
      await suggest(other, p, 'groomer');
      await m.do('voteSpot', { spotId, vote: 'wag', howl: 'Kind people' });
      await m.do('editSpotVote', { spotId, vote: 'growl', text: 'Changed my mind' });
      const id = voteId(m, spotId);
      await other.do('replyToHowl', { voteId: id, text: 'Noted' });
      await other.do('upvoteHowl', { voteId: id, on: true });
      await other.do('spotDetails', { spotIds: [spotId] });
      await other.do('disputeHowl', { voteId: id, name: 'Sam', role: 'Owner', email: 's@example.com', reason: 'Unfair' });
    } finally {
      world.mode = 'up';
      originals.forEach(([k, f]) => { console[k] = f; });
    }
    const everything = await dump(serverDb);
    assert.ok(everything.includes(p.id), 'the dump does cover the new spot');
    assert.ok(logged.length > 0, 'the failed lookup was logged');
    for (const secret of [tag, '33.123456789', '91.987654321']) {
      for (const [where, text] of [['Firestore', everything], ['logs', logged.join('\n')], ['alerts', alerts.join('\n')]]) {
        assert.ok(!text.includes(secret), `${secret} found in ${where}`);
      }
    }
  });
});

// ── Votes and howls ──────────────────────────────────────────────────────────

describe('votes', () => {
  test('one vote each; a second voteSpot is sent to editSpotVote; switching keeps totals exact', async () => {
    const m = await member();
    const spotId = await spotFor(m);
    await m.do('voteSpot', { spotId, vote: 'wag', howl: '  Lovely   staff ' });
    const vote = await read(`spotVotes/${voteId(m, spotId)}`);
    assert.deepEqual(
      [vote.uid, vote.spotId, vote.vote, vote.howl, vote.edits, vote.upvotes, vote.replyCount, vote.dogName, vote.photoUrl],
      [m.uid, spotId, 'wag', 'Lovely staff', [], 0, 0, 'Mochi', ''],
    );
    await refuses(m.do('voteSpot', { spotId, vote: 'growl' }), 'already-exists', 'You’ve already voted here. Edit your vote instead.');
    assert.deepEqual(await totals(spotId), { wags: 1, growls: 0, score: 1 });
    await m.do('editSpotVote', { spotId, vote: 'growl', text: 'Prices doubled' });
    await m.do('editSpotVote', { spotId, vote: 'wag', text: 'Fixed it, but still pricey' });
    await m.do('editSpotVote', { spotId, vote: 'growl', text: '' });
    const after = await read(`spotVotes/${voteId(m, spotId)}`);
    assert.equal(after.howl, 'Lovely staff', 'the original stays as written');
    assert.deepEqual(after.edits.map((e) => [e.text, e.vote]), [['Prices doubled', 'growl'], ['Fixed it, but still pricey', 'wag']]);
    assert.equal(after.vote, 'growl');
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 1, score: -1 });
    await refuses(m.do('editSpotVote', { spotId, vote: 'growl', text: '  ' }), 'invalid-argument');
  });

  test('the spot counts only votes with words, through edits and deletes', async () => {
    const [a, b] = [await member(), await member()];
    const spotId = await spotFor(a);
    assert.equal(await howlCount(spotId), 0);
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    await b.do('voteSpot', { spotId, vote: 'wag' });
    assert.equal(await howlCount(spotId), 1);
    await b.do('editSpotVote', { spotId, vote: 'growl', text: '' });
    assert.equal(await howlCount(spotId), 1, 'switching a wordless vote says nothing');
    await b.do('editSpotVote', { spotId, vote: 'growl', text: 'Late words' });
    await b.do('editSpotVote', { spotId, vote: 'growl', text: 'More words' });
    await a.do('editSpotVote', { spotId, vote: 'growl', text: 'An edit' });
    assert.equal(await howlCount(spotId), 2, 'one per vote, however many edits');
    await b.do('deleteSpotVote', { spotId });
    await b.do('deleteSpotVote', { spotId });
    assert.equal(await howlCount(spotId), 1);
    await b.do('voteSpot', { spotId, vote: 'wag' });
    await b.do('deleteSpotVote', { spotId });
    assert.equal(await howlCount(spotId), 1);
  });

  test('a spot saved without a howl count gets it from its votes on the next change', async () => {
    const [a, b, c] = [await member(), await member(), await member()];
    const spotId = await spotFor(a);
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    await b.do('voteSpot', { spotId, vote: 'wag' });
    const uncounted = async () => {
      const { howls: _, ...old } = await read(`spots/${spotId}`);
      await seed(`spots/${spotId}`, old);
    };
    await uncounted();
    await c.do('voteSpot', { spotId, vote: 'growl', howl: 'No' });
    assert.equal(await howlCount(spotId), 2);
    await uncounted();
    await b.do('editSpotVote', { spotId, vote: 'wag', text: 'Now with words' });
    assert.equal(await howlCount(spotId), 3);
    await uncounted();
    await a.do('deleteSpotVote', { spotId });
    assert.equal(await howlCount(spotId), 2);
  });

  test('a first comment on a wordless vote is the howl, not an edit', async () => {
    const m = await member();
    const spotId = await spotFor(m);
    await m.do('voteSpot', { spotId, vote: 'wag' });
    await m.do('editSpotVote', { spotId, vote: 'wag', text: 'Late words' });
    const vote = await read(`spotVotes/${voteId(m, spotId)}`);
    assert.deepEqual([vote.howl, vote.edits], ['Late words', []]);
  });

  test('votes from many members at once add up', async () => {
    const voters = await Promise.all(Array.from({ length: 5 }, () => member()));
    const spotId = await spotFor(voters[0]);
    await Promise.all(voters.map((m, i) => m.do('voteSpot', { spotId, vote: i < 3 ? 'wag' : 'growl' })));
    assert.deepEqual(await totals(spotId), { wags: 3, growls: 2, score: 1 });
  });

  test('a voter from another city adds their city', async () => {
    const [local, visitor] = [await member(), await member('Farburg')];
    const spotId = await spotFor(local);
    await visitor.do('voteSpot', { spotId, vote: 'wag' });
    assert.deepEqual((await read(`spots/${spotId}`)).cityKeys, ['testville-tx', 'farburg-tx']);
  });

  test('offensive text and phone numbers are refused in howls, edits and replies', async () => {
    const [a, b] = [await member(), await member()];
    const spotId = await spotFor(a);
    const bad = [['text me at 512 555 0100', SPOT_CONTACT_MESSAGE], ['you should kill yourself', CONTENT_FILTER_MESSAGE]];
    for (const [text, message] of bad) await refuses(a.do('voteSpot', { spotId, vote: 'wag', howl: text }), 'invalid-argument', message);
    await refuses(a.do('voteSpot', { spotId, vote: 'wag', howl: 'x'.repeat(501) }), 'invalid-argument', 'Keep it to 500 characters.');
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Fine' });
    for (const [text, message] of bad) {
      await refuses(a.do('editSpotVote', { spotId, vote: 'wag', text }), 'invalid-argument', message);
      await refuses(b.do('replyToHowl', { voteId: voteId(a, spotId), text }), 'invalid-argument', message);
    }
    await refuses(b.do('replyToHowl', { voteId: voteId(a, spotId), text: 'x'.repeat(301) }), 'invalid-argument', 'Keep it to 300 characters.');
    await refuses(b.do('replyToHowl', { voteId: voteId(a, spotId), text: ' ' }), 'invalid-argument');
    assert.deepEqual(await totals(spotId), { wags: 1, growls: 0, score: 1 });
  });

  test('replies and upvotes count once; only the author deletes a reply', async () => {
    const [a, b] = [await member(), await member()];
    const spotId = await spotFor(a);
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    const id = voteId(a, spotId);
    const { replyId } = await b.do('replyToHowl', { voteId: id, text: 'Agreed' });
    assert.deepEqual(await b.do('upvoteHowl', { voteId: id, on: true }), { upvotes: 1 });
    assert.deepEqual(await b.do('upvoteHowl', { voteId: id, on: true }), { upvotes: 1 });
    assert.equal((await read(`spotVotes/${id}`)).replyCount, 1);
    assert.equal((await read(`spotVotes/${id}/replies/${replyId}`)).text, 'Agreed');
    await refuses(a.do('deleteHowlReply', { voteId: id, replyId }), 'permission-denied');
    await b.do('deleteHowlReply', { voteId: id, replyId });
    await b.do('deleteHowlReply', { voteId: id, replyId });
    assert.deepEqual(await b.do('upvoteHowl', { voteId: id, on: false }), { upvotes: 0 });
    assert.deepEqual(await b.do('upvoteHowl', { voteId: id, on: false }), { upvotes: 0 });
    assert.equal((await read(`spotVotes/${id}`)).replyCount, 0);
  });

  test('nobody upvotes their own howl', async () => {
    const m = await member();
    const spotId = await spotFor(m);
    await m.do('voteSpot', { spotId, vote: 'wag', howl: 'Mine' });
    const id = voteId(m, spotId);
    await refuses(m.do('upvoteHowl', { voteId: id, on: true }), 'failed-precondition', 'You can’t upvote your own howl.');
    assert.equal((await read(`spotVotes/${id}`)).upvotes, 0);
    assert.deepEqual(await list(`spotVotes/${id}/upvotes`), []);
  });

  test('a wordless vote has no howl to reply to, upvote or dispute', async () => {
    const [a, b] = [await member(), await member()];
    const spotId = await spotFor(a);
    await a.do('voteSpot', { spotId, vote: 'wag' });
    const id = voteId(a, spotId);
    await refuses(b.do('replyToHowl', { voteId: id, text: 'hm' }), 'not-found');
    await refuses(b.do('upvoteHowl', { voteId: id, on: true }), 'not-found');
    await refuses(b.do('disputeHowl', { voteId: id, name: 'Sam', role: 'Owner', email: 's@example.com', reason: 'x' }), 'not-found');
  });

  test('blocked members can’t reply or upvote, and their votes still count', async () => {
    const [a, b] = [await member(), await member()];
    const spotId = await spotFor(a);
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    await b.do('voteSpot', { spotId, vote: 'growl', howl: 'No' });
    blockedPairs.add(`${a.uid}|${b.uid}`);
    await refuses(b.do('replyToHowl', { voteId: voteId(a, spotId), text: 'Wrong' }), 'failed-precondition');
    await refuses(b.do('upvoteHowl', { voteId: voteId(a, spotId), on: true }), 'failed-precondition');
    assert.deepEqual(await totals(spotId), { wags: 1, growls: 1, score: 0 });
  });

  test('deleting a vote removes its howl, replies and upvotes, and a revote starts clean', async () => {
    const [a, b] = [await member(), await member()];
    const spotId = await spotFor(a);
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    const id = voteId(a, spotId);
    await b.do('replyToHowl', { voteId: id, text: 'Agreed' });
    await b.do('upvoteHowl', { voteId: id, on: true });
    await a.do('deleteSpotVote', { spotId });
    await a.do('deleteSpotVote', { spotId });
    assert.equal(await read(`spotVotes/${id}`), undefined);
    assert.deepEqual([await list(`spotVotes/${id}/replies`), await list(`spotVotes/${id}/upvotes`)], [[], []]);
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 0, score: 0 });
    await a.do('voteSpot', { spotId, vote: 'growl' });
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 1, score: -1 });
  });

  test('daily limits on votes and edits, replies, upvotes and disputes', async () => {
    const [a, b] = [await member(), await member()];
    const spotId = await spotFor(a);
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    const id = voteId(a, spotId);
    await seed(quotaPath(a.uid), { spotVotes: SPOT_DAILY_LIMITS.votes });
    await refuses(a.do('editSpotVote', { spotId, vote: 'growl', text: 'x' }), 'resource-exhausted');
    await seed(quotaPath(b.uid), {
      spotVotes: SPOT_DAILY_LIMITS.votes, spotReplies: SPOT_DAILY_LIMITS.replies,
      spotUpvotes: SPOT_DAILY_LIMITS.upvotes, spotDisputes: SPOT_DAILY_LIMITS.disputes,
    });
    await refuses(b.do('voteSpot', { spotId, vote: 'wag' }), 'resource-exhausted');
    await refuses(b.do('replyToHowl', { voteId: id, text: 'x' }), 'resource-exhausted');
    await refuses(b.do('upvoteHowl', { voteId: id, on: true }), 'resource-exhausted');
    await refuses(b.do('disputeHowl', { voteId: id, name: 'Sam', role: 'Owner', email: 's@example.com', reason: 'x' }), 'resource-exhausted');
    assert.deepEqual(await totals(spotId), { wags: 1, growls: 0, score: 1 });
  });
});

// ── Disputes, reports and account deletion ───────────────────────────────────

const script = (...args) => execFileSync(
  process.execPath, [fileURLToPath(new URL('../../../scripts/spot-dispute.cjs', import.meta.url)), ...args],
  { env: { ...process.env, GDD_PROJECT_ID: projectId }, encoding: 'utf8' },
);

async function disputed() {
  const [author, other, filer] = [await member(), await member(), await member()];
  const spotId = await spotFor(author);
  await author.do('voteSpot', { spotId, vote: 'growl', howl: 'Rude desk' });
  await author.do('editSpotVote', { spotId, vote: 'growl', text: 'Still rude' });
  const id = voteId(author, spotId);
  await other.do('replyToHowl', { voteId: id, text: 'Same here' });
  await other.do('upvoteHowl', { voteId: id, on: true });
  const { disputeId } = await filer.do('disputeHowl', {
    voteId: id, name: 'Sam Lee', role: 'Owner', email: 'sam@example.com', reason: 'Never happened',
  });
  return { spotId, id, disputeId, filer, author, other };
}

describe('disputes', () => {
  test('a dispute is saved, the owner is alerted, and the howl stays', async () => {
    alerts.length = 0;
    const { id, spotId, disputeId, filer } = await disputed();
    const saved = await read(`spotDisputes/${disputeId}`);
    assert.deepEqual(
      [saved.uid, saved.voteId, saved.spotId, saved.name, saved.role, saved.email, saved.reason, saved.status],
      [filer.uid, id, spotId, 'Sam Lee', 'Owner', 'sam@example.com', 'Never happened', 'open'],
    );
    assert.equal((await read(`spotVotes/${id}`)).howl, 'Rude desk');
    assert.equal(alerts.length, 1);
    assert.ok(alerts[0].includes(disputeId));
    assert.ok(!alerts[0].includes('sam@example.com') && !alerts[0].includes('Never happened'), 'ids only');
    await refuses(filer.do('disputeHowl', { voteId: id, name: 'Sam', role: 'Owner', email: 'nope', reason: 'x' }), 'invalid-argument');
    await refuses(filer.do('disputeHowl', { voteId: id, name: '', role: 'Owner', email: 's@example.com', reason: 'x' }), 'invalid-argument');
  });

  test('script: dry run changes nothing; none keeps the howl', async () => {
    const { id, disputeId } = await disputed();
    assert.match(script(disputeId, '--remove', 'all'), /Dry run/);
    assert.ok(await read(`spotVotes/${id}`));
    assert.equal((await read(`spotDisputes/${disputeId}`)).status, 'open');
    script(disputeId, '--remove', 'none', '--apply');
    assert.equal((await read(`spotVotes/${id}`)).howl, 'Rude desk');
    assert.equal((await read(`spotDisputes/${disputeId}`)).status, 'resolved');
  });

  test('script: text removes the words and replies, and the vote still counts', async () => {
    const { id, spotId, disputeId } = await disputed();
    script(disputeId, '--remove', 'text', '--apply');
    assert.equal(await howlCount(spotId), 0);
    const vote = await read(`spotVotes/${id}`);
    assert.deepEqual([vote.howl, vote.edits, vote.replyCount, vote.upvotes, vote.vote], ['', [], 0, 0, 'growl']);
    assert.deepEqual([await list(`spotVotes/${id}/replies`), await list(`spotVotes/${id}/upvotes`)], [[], []]);
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 1, score: -1 });
  });

  test('script: all removes the entry and corrects the totals', async () => {
    const { id, spotId, disputeId } = await disputed();
    script(disputeId, '--remove', 'all', '--apply');
    assert.equal(await howlCount(spotId), 0);
    assert.equal(await read(`spotVotes/${id}`), undefined);
    assert.deepEqual(await list(`spotVotes/${id}/replies`), []);
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 0, score: 0 });
  });
});

describe('taking a business down (scripts/spot-remove.cjs)', () => {
  const takeDown = (...args) => execFileSync(
    process.execPath, [fileURLToPath(new URL('../../../scripts/spot-remove.cjs', import.meta.url)), ...args],
    { env: { ...process.env, GDD_PROJECT_ID: projectId }, encoding: 'utf8', stdio: 'pipe' },
  );

  test('dry run changes nothing; --apply logs it, removes it and it can’t be suggested again', async () => {
    const [a, b] = [await member(), await member()];
    const alt = `ALT${randomUUID()}`;
    const p = business({ alternateIds: [alt], knownAs: [alt] });
    const { spotId } = await suggest(a, p);
    const other = await spotFor(a);
    await a.do('voteSpot', { spotId, vote: 'wag', howl: 'Great' });
    await b.do('voteSpot', { spotId, vote: 'growl' });
    const id = voteId(a, spotId);
    await b.do('replyToHowl', { voteId: id, text: 'Agreed' });
    await b.do('upvoteHowl', { voteId: id, on: true });

    assert.match(takeDown(spotId), /Dry run/);
    assert.ok(await read(`spots/${spotId}`));
    assert.equal((await read(`spotAliases/vet__${p.id}`)).spotId, spotId);
    assert.equal(await read(`moderationLog/spotremove_${spotId}`), undefined);

    takeDown(spotId, '--apply');
    assert.equal(await read(`spots/${spotId}`), undefined);
    for (const voter of [a, b]) assert.equal(await read(`spotVotes/${voteId(voter, spotId)}`), undefined);
    assert.deepEqual([await list(`spotVotes/${id}/replies`), await list(`spotVotes/${id}/upvotes`)], [[], []]);
    for (const placeId of [p.id, alt]) assert.deepEqual(await read(`spotAliases/vet__${placeId}`), { removed: true });
    assert.ok(await read(`spots/${other}`), 'only that business');
    assert.equal((await read(`moderationLog/spotremove_${spotId}`)).spot.id, spotId);
    const kept = await read(`moderationLog/spotremove_${spotId}/entries/${id}`);
    assert.deepEqual([kept.vote.howl, kept.replies.map((r) => r.text), kept.upvotes.map((u) => u.uid)], ['Great', ['Agreed'], [b.uid]]);

    const gone = 'That business was removed from Sniff Spots, so it can’t be added again.';
    world.calls.length = 0;
    await refuses(suggest(a, p), 'failed-precondition', gone);
    await refuses(a.do('suggestSpot', { category: 'vet', placeId: alt }), 'failed-precondition', gone);
    assert.equal(world.calls.length, 0, 'a known id needs no Apple call');
    await refuses(a.do('suggestSpot', { category: 'vet', query: queryFor(p) }), 'failed-precondition', gone);
    const newer = `NEW${randomUUID()}`;
    p.knownAs.push(newer);
    await refuses(a.do('suggestSpot', { category: 'vet', placeId: newer }), 'failed-precondition', gone);
    assert.equal((await spotsWith(p.id)).length, 0);

    // Running it again finds nothing left and keeps the copy.
    takeDown(spotId, '--apply');
    assert.equal((await read(`moderationLog/spotremove_${spotId}`)).spot.id, spotId);
    assert.equal((await read(`moderationLog/spotremove_${spotId}/entries/${id}`)).vote.howl, 'Great');
  });

  test('an unknown id is an error', () => {
    assert.throws(() => takeDown(`nope${randomUUID()}`, '--apply'), /doesn't exist/);
  });
});

describe('account deletion', () => {
  const remove = (uid) => deleteUserData(
    { db: serverDb, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {} }, uid,
  );

  test('removes their votes, replies, upvotes and disputes, and corrects the totals', async () => {
    const [leaver, stayer] = [await member(), await member()];
    const spotId = await spotFor(stayer);
    await leaver.do('voteSpot', { spotId, vote: 'wag', howl: 'Mine' });
    await stayer.do('voteSpot', { spotId, vote: 'growl', howl: 'Theirs' });
    const theirs = voteId(stayer, spotId);
    await leaver.do('replyToHowl', { voteId: theirs, text: 'No way' });
    await stayer.do('replyToHowl', { voteId: theirs, text: 'Way' });
    await leaver.do('upvoteHowl', { voteId: theirs, on: true });
    const { disputeId } = await leaver.do('disputeHowl', { voteId: theirs, name: 'L', role: 'Owner', email: 'l@example.com', reason: 'x' });
    await remove(leaver.uid);
    assert.equal(await read(`spotVotes/${voteId(leaver, spotId)}`), undefined);
    const vote = await read(`spotVotes/${theirs}`);
    assert.deepEqual([vote.replyCount, vote.upvotes], [1, 0]);
    assert.deepEqual((await list(`spotVotes/${theirs}/replies`)).map((r) => r.uid), [stayer.uid]);
    assert.deepEqual(await list(`spotVotes/${theirs}/upvotes`), []);
    assert.equal(await read(`spotDisputes/${disputeId}`), undefined);
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 1, score: -1 });
    assert.equal(await howlCount(spotId), 1);
    await remove(leaver.uid);
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 1, score: -1 });
  });
});

describe('through the functions emulator', () => {
  test('the callables are exported, and with no Apple key the emulator’s fake answers lookups', async () => {
    const [m, other] = [await member(), await member()];
    const spotId = await spotFor(other);
    await m.call('voteSpot', { spotId, vote: 'wag', howl: 'Wired' });
    await m.call('editSpotVote', { spotId, vote: 'growl', text: 'Changed' });
    const id = voteId(m, spotId);
    const { replyId } = await other.call('replyToHowl', { voteId: id, text: 'ok' });
    await other.call('upvoteHowl', { voteId: id, on: true });
    await other.call('deleteHowlReply', { voteId: id, replyId });
    await other.call('disputeHowl', { voteId: id, name: 'S', role: 'Owner', email: 's@example.com', reason: 'x' });
    await m.call('deleteSpotVote', { spotId });
    assert.deepEqual(await totals(spotId), { wags: 0, growls: 0, score: 0 });
    // Needs emulators started without Apple credentials (no .secret.local entry for them).
    const query = { name: 'FAKE Test Vet Unsuggested', address: '', lat: 0, lng: 0 };
    const added = await m.call('suggestSpot', { category: 'vet', query });
    assert.equal((await m.call('suggestSpot', { category: 'vet', query })).spotId, added.spotId);
    assert.match((await m.call('spotDetails', { spotIds: [added.spotId] }))[0].name, /^FAKE /);
  });

  test('a reported reply is copied to the safety evidence', async () => {
    const [author, other] = [await member(), await member()];
    const spotId = await spotFor(author);
    await author.do('voteSpot', { spotId, vote: 'wag', howl: 'Evidence' });
    const id = voteId(author, spotId);
    const { replyId } = await other.do('replyToHowl', { voteId: id, text: 'Reported words' });
    const reportId = randomUUID();
    await seed(`reports/${reportId}`, { reporterId: author.uid, targetUserId: other.uid, reason: 'spam', source: 'howlReply', voteId: id, messageId: replyId });
    let evidence;
    for (let i = 0; i < 100 && !evidence; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      evidence = await read(`safetyEvidence/${reportId}`);
    }
    assert.equal(evidence?.spotVote?.howl, 'Evidence');
    assert.equal(evidence?.howlReply?.text, 'Reported words');
  });
});

describe('a business listing itself', () => {
  test('verifyPlace returns the ids of a business and refuses anything else', async () => {
    const p = business(); assert.ok((await server.verifyPlace({ placeId: p.id })).ids.includes(p.id));
    await refuses(server.verifyPlace({ placeId: bareAddress().id }), 'failed-precondition');
  });
  test('linkBusinessSpot makes a spot once, spends no quota and respects a take-down', async () => {
    const a = await server.linkBusinessSpot('groomer', 'testville-tx', ['L1']), b = await server.linkBusinessSpot('groomer', 'testville-tx', ['L1']);
    assert.equal(a.spotId, b.spotId); assert.equal((await read(`spots/${a.spotId}`)).wags, 0);
    await seed('spotAliases/groomer__L2', { removed: true });
    assert.deepEqual(await server.linkBusinessSpot('groomer', 'testville-tx', ['L2']), { removed: true });
  });
});
