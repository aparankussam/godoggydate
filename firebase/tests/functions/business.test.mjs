// Callable tests for firebase/functions/src/business.ts and bookings.ts. Needs the auth and
// firestore emulators (project demo-godoggydate) and a built firebase/functions.
// The callables run in this process with a fake Apple, a fake clock and recorded
// pushes. Fresh random ids per test; never cleared.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import { collection, collectionGroup, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

const projectId = 'demo-godoggydate';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const adminSdk = fromFunctions('firebase-admin');
const serverApp = adminSdk.initializeApp({ projectId });
const serverDb = serverApp.firestore();
const { makeSpotFunctions } = fromFunctions('./lib/spots.js');
const { makeBusinessFunctions } = fromFunctions('./lib/business.js');
const { makeBookingFunctions } = fromFunctions('./lib/bookings.js');
const { deleteUserData } = fromFunctions('./lib/accountCleanup.js');
const { CONTENT_FILTER_MESSAGE } = fromFunctions('./lib/contentFilter.js');

const BAD_WORD = 'you should kill yourself';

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
/** The sign-up records an account made (businesses/{id}/private/signup), each one a business. */
const signupsBy = (uid) => admin(async (db) => (await getDocs(query(collectionGroup(db, 'private'), where('uid', '==', uid)))).docs);

const clock = { now: Date.parse('2027-03-01T15:00:00Z') };       // Monday 09:00 in Chicago
const pushes = [], alerts = [];
const failNextPush = { on: false };
const { HttpsError } = fromFunctions('firebase-functions').https;
const { pushDayKey } = fromFunctions('./lib/notifyLimit.js');
/** Stands in for Apple: any id but 'nowhere' is a business with two ids. */
const gate = { waiting: 0, held: [], timer: null, releasedTogether: 0 };
const arm = (n) => { gate.waiting = n; gate.held = []; gate.releasedTogether = 0; };
/** Holds each call until the armed number have arrived, then releases them together. A 15 s safety release can't hang the suite; the test asserts how many were released together, so that release fails it. */
const holdForOthers = () => new Promise((resolve) => {
  if (!gate.waiting) return resolve();
  gate.held.push(resolve);
  const release = () => {
    clearTimeout(gate.timer); gate.timer = null;
    const all = gate.held; gate.waiting = 0; gate.held = []; gate.releasedTogether = all.length; all.forEach((r) => r());
  };
  if (gate.held.length >= gate.waiting) release(); else gate.timer ??= setTimeout(release, 15000);
});
const verifyPlace = async (d) => {
  await holdForOthers();
  if (typeof d?.placeId !== 'string' || d.placeId === 'nowhere') throw new HttpsError('failed-precondition', 'Pick a business from the list.');
  return { ids: [d.placeId, `${d.placeId}-alt`], name: 'Apple Name Grooming', address: '1 Apple St' };
};
const spotFns = makeSpotFunctions({ db: serverDb, apple: { lookupBusiness: async () => null, placeDetails: async () => null },
  isBlockedEitherWay: async () => false, photoUrlPolicy: () => ({ buckets: ['demo-godoggydate.appspot.com'], allowEmulator: true }), sendOpsAlert: async () => {} });
const shared = { db: serverDb, now: () => clock.now,
  sendPushToUser: async (uid, p) => {
    if (failNextPush.on) { failNextPush.on = false; throw new Error('push is down'); }
    pushes.push({ uid, ...p });
  },
  sendOpsAlert: async (t) => { alerts.push(t); } };
const businessDeps = { ...shared, verifyPlace, linkSpot: spotFns.linkBusinessSpot, managerEmail: async (uid) => `${uid}@example.com`,
  isActiveUser: async (uid) => !uid.startsWith('gone_') };
const server = { ...makeBusinessFunctions(businessDeps), ...makeBookingFunctions(shared) };
const refuses = (promise, code, message) => assert.rejects(promise, (e) => {      // message: the exact text, or a pattern
  assert.equal(e.code, code, e.message);
  if (message instanceof RegExp) assert.match(e.message, message); else if (message) assert.equal(e.message, message);
  return true;
});
const fresh = (tag) => `${tag}_${randomUUID()}`;
const as = (uid, provider = 'google.com') => ({ auth: { uid, token: { firebase: { sign_in_provider: provider } } } });
const run = (uid, name, data, provider) => server[name].run(data, as(uid, provider));
const signup = (over = {}) => ({ category: 'groomer', placeId: `P${randomUUID()}`, name: 'Paws Test Grooming', city: 'Testville', state: 'TX', phone: '555-0100', yourName: 'Dana', role: 'Owner', timeZone: 'America/Chicago', agree: true, ...over });
const spent = async (uid, field) => (await read(`cityQuotas/${uid}_${pushDayKey(clock.now)}`))?.[field] ?? 0;
const H = { open: '09:00', close: '17:00' };
const SETUP = { hours: [null, null, H, H, H, H, H], team: [{ id: '', name: 'Dana', active: true }, { id: '', name: 'Luis', active: true }],
  services: [{ id: '', name: 'Full groom', minutes: 120, priceFromCents: 7500, bookable: true, active: true }, { id: '', name: 'Surgery consult', minutes: 30, priceFromCents: null, bookable: false, active: true }] };
async function founder() { const f = `f_${randomUUID()}`; await seed(`admins/${f}`, { grantedAtMs: 1 }); return f; }
/** A manager with a pending business that has services, a team and hours. */
async function newBusiness(over) { const m = `m_${randomUUID()}`; const { businessId: id } = await run(m, 'createBusiness', signup(over)); await run(m, 'updateBusiness', { businessId: id, ...SETUP }); return { m, id, b: await read(`businesses/${id}`) }; }

describe('business sign-up and set-up', () => {
  test('a deleted account whose sign-in is still warm cannot list a business', async () => {
    await refuses(run(`gone_${randomUUID()}`, 'createBusiness', signup()), 'permission-denied');
  });
  test('sign-up saves a pending listing with what the business typed and Apple ids only', async () => {
    const f = await founder(); pushes.length = alerts.length = 0;
    const { m, id } = await newBusiness({ placeId: 'G1' }); const b = await read(`businesses/${id}`);
    assert.equal(b.status, 'pending'); assert.deepEqual(b.placeIds, ['G1', 'G1-alt']); assert.equal(b.name, 'Paws Test Grooming');
    assert.equal(b.address, undefined); assert.equal((await read(`businesses/${id}/private/signup`)).name, 'Dana');
    // Who manages it is the pointer, never the listing: no managerUids, and no field holds the caller's uid.
    assert.deepEqual(await read(`businessManagers/${m}`), { businessId: id, createdAtMs: clock.now });
    assert.equal(b.managerUids, undefined); assert.ok(!JSON.stringify(b).includes(m), 'a field of the listing holds the caller’s uid');
    assert.equal(pushes.filter((p) => p.uid === f && p.data.link === 'https://godoggydate.com/admin').length, 1); assert.equal(alerts.length, 1);
  });
  test('the state is a two-letter code, stored in capitals', async () => {
    await refuses(run(fresh('s1'), 'createBusiness', signup({ state: 'Texas' })), 'invalid-argument', 'Pick your state from the list.');
    const { id } = await newBusiness({ state: 'tx' }); assert.equal((await read(`businesses/${id}`)).state, 'TX');
  });
  test('one business per account, real accounts only, no parks, a known place, the agreement tick', async () => {
    const { m } = await newBusiness(); await refuses(run(m, 'createBusiness', signup()), 'already-exists');
    assert.equal(await spent(m, 'businessSignups'), 1);        // the second sign-up spent nothing
    await refuses(run(fresh('anon1'), 'createBusiness', signup(), 'anonymous'), 'failed-precondition');
    await refuses(run(fresh('p1'), 'createBusiness', signup({ category: 'park' })), 'invalid-argument');
    await refuses(run(fresh('p2'), 'createBusiness', signup({ placeId: 'nowhere' })), 'failed-precondition');
    await refuses(run(fresh('p3'), 'createBusiness', signup({ agree: false })), 'failed-precondition');
  });
  test('odd input is refused, never a crash', async () => {
    await refuses(server.createBusiness.run(undefined, {}), 'unauthenticated');
    await refuses(server.createBusiness.run('x', as(fresh('o1'))), 'failed-precondition');
    await refuses(run(fresh('o2'), 'updateBusiness', null), 'invalid-argument');
    await refuses(run(fresh('o3'), 'resubmitBusiness', []), 'invalid-argument');
    await refuses(run(fresh('o4'), 'createBusiness', signup({ name: 5 })), 'invalid-argument');
  });
  test('the phone number has to be one that can be dialled', async () => {
    const hint = 'Enter a phone number people can call, like 512-555-0142.';
    for (const phone of ['abcdefg', '12', '555-CALL-NOW']) await refuses(run(fresh('ph'), 'createBusiness', signup({ phone })), 'invalid-argument', hint);
    const { m, id } = await newBusiness({ phone: '(512) 555-0142' }); assert.equal((await read(`businesses/${id}`)).phone, '(512) 555-0142');
    await refuses(run(m, 'updateBusiness', { businessId: id, phone: '12' }), 'invalid-argument', hint);
    await run(m, 'updateBusiness', { businessId: id, phone: '+1 512 555 0199' }); assert.equal((await read(`businesses/${id}`)).phone, '+1 512 555 0199');
  });
  // Two overlapping sign-ups from one account make one business. Both transactions read and create the pointer
  // businessManagers/{uid}, so they conflict: the emulator retries them (3 or 4 attempts measured) and the retry sees
  // the pointer. The order of the two reads in createBusiness doesn't matter (30 of 30 runs either way).
  test('a double tap on sign-up makes one business', async () => {
    const m = `m_${randomUUID()}`; arm(2);
    const first = run(m, 'createBusiness', signup());
    while (gate.held.length < 1) await new Promise((r) => setTimeout(r, 20));   // the first is held at Apple's door, no business exists yet
    const second = run(m, 'createBusiness', signup());
    const got = await Promise.allSettled([first, second]);
    assert.equal(gate.releasedTogether, 2, 'both calls were released together, not by the safety timeout');
    assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1);
    const lost = got.find((r) => r.status === 'rejected'); assert.equal(lost.reason.code, 'already-exists', lost.reason.message);
    const made = await signupsBy(m); assert.equal(made.length, 1);
    assert.equal((await read(`businessManagers/${m}`)).businessId, made[0].ref.parent.parent.id);      // the pointer names the one that was made
  });
  test('three sign-ups a day', async () => {
    const q = fresh('q'); await seed(`cityQuotas/${q}_${pushDayKey(clock.now)}`, { uid: q, day: pushDayKey(clock.now), businessSignups: 3 });
    await refuses(run(q, 'createBusiness', signup()), 'resource-exhausted');
  });
  test('text over the limit is refused, and exactly the limit is kept whole', async () => {
    await refuses(run(fresh('l'), 'createBusiness', signup({ name: 'x'.repeat(81) })), 'invalid-argument', 'Keep your business name to 80 characters.');
    const { id } = await newBusiness({ name: 'x'.repeat(80) }); assert.equal((await read(`businesses/${id}`)).name, 'x'.repeat(80));
  });
  test('a failed notification does not fail sign-up', async () => {
    await founder(); failNextPush.on = true;
    const m = `m_${randomUUID()}`; const { businessId } = await run(m, 'createBusiness', signup());
    assert.equal((await read(`businesses/${businessId}`)).status, 'pending');
  });
  test('the founder alert carries ids only; the founder push keeps the name', async () => {
    const f = await founder(); pushes.length = alerts.length = 0;
    const { m, id } = await newBusiness({ name: 'Zed Test Grooming', city: 'Zedtown' });
    const alert = `New business to review: businesses/${id} (groomer). https://godoggydate.com/admin`;
    const named = () => pushes.some((p) => p.uid === f && p.body === 'Zed Test Grooming · Zedtown, TX');
    assert.deepEqual(alerts, [alert]); assert.ok(named());
    await seed(`businesses/${id}`, { ...(await read(`businesses/${id}`)), status: 'rejected', rejectReason: 'Please add hours.' });
    pushes.length = alerts.length = 0; await run(m, 'resubmitBusiness', { businessId: id });
    assert.deepEqual(alerts, [alert]); assert.ok(named());
  });
  test('set-up gives new services and team members ids and keeps the limits', async () => {
    const { m, id, b } = await newBusiness();
    assert.equal(b.services.length, 2); assert.ok(b.services.every((s) => s.id) && b.team.every((t) => t.id));
    await refuses(run(fresh('stranger'), 'updateBusiness', { businessId: id, about: 'hi' }), 'not-found');
    await refuses(run(m, 'updateBusiness', { businessId: id, services: Array.from({ length: 51 }, () => SETUP.services[0]) }), 'invalid-argument');
    await run(m, 'updateBusiness', { businessId: id, services: [{ ...b.services[0] }, { ...b.services[1], id: 'chosen-by-me' }] });
    const after = await read(`businesses/${id}`);
    assert.equal(after.services[0].id, b.services[0].id); assert.notEqual(after.services[1].id, 'chosen-by-me'); assert.ok(after.services[1].id);
  });
  test('a stranger can’t tell a missing business from one that isn’t theirs', async () => {
    const { m: a, id: idA } = await newBusiness(); const { id: idB } = await newBusiness();
    const dangling = fresh('dangling'); await seed(`businessManagers/${dangling}`, { businessId: 'gone', createdAtMs: 1 });   // a pointer to a business that isn't there
    for (const name of ['updateBusiness', 'resubmitBusiness']) {
      const same = (who, businessId) => refuses(run(who, name, { businessId, about: 'hi' }), 'not-found', 'We couldn’t find that business.');
      await same(a, idB); await same(a, 'gone'); await same(fresh('nobody'), idA); await same(dangling, 'gone');
    }
    assert.equal((await read(`businesses/${idB}`)).about, '');
  });
  test('listing text is filtered, and a live name is fixed', async () => {
    const { m, id } = await newBusiness();
    await refuses(run(m, 'updateBusiness', { businessId: id, about: BAD_WORD }), 'invalid-argument', CONTENT_FILTER_MESSAGE);
    await run(m, 'updateBusiness', { businessId: id, about: 'Call 555-0100 or find us at 1 Test St.' });
    await seed(`businesses/${id}`, { ...(await read(`businesses/${id}`)), status: 'live' });
    await refuses(run(m, 'updateBusiness', { businessId: id, name: 'Another Name' }), 'failed-precondition');
    await run(m, 'updateBusiness', { businessId: id, name: 'Paws Test Grooming' });
  });
  test('a business that was sent back can ask again', async () => {
    const { m, id } = await newBusiness(); const f = await founder();
    await seed(`businesses/${id}`, { ...(await read(`businesses/${id}`)), status: 'rejected', rejectReason: 'Please add hours.' });
    pushes.length = alerts.length = 0;
    await run(m, 'resubmitBusiness', { businessId: id });
    const b = await read(`businesses/${id}`); assert.equal(b.status, 'pending'); assert.equal(b.rejectReason, null);
    assert.equal(pushes.filter((p) => p.uid === f && p.title === 'New business to review').length, 1); assert.equal(alerts.length, 1);
    await refuses(run(m, 'resubmitBusiness', { businessId: id }), 'failed-precondition');
    await refuses(run(fresh('stranger'), 'resubmitBusiness', { businessId: id }), 'not-found');
  });
  const withDevice = (uid) => seed(`users/${uid}/private/push`, { fcmWebTokens: ['web-token'] });
  test('ten test notifications a day', async () => {
    const { m } = await newBusiness(); await withDevice(m); await seed(`cityQuotas/${m}_${pushDayKey(clock.now)}`, { uid: m, day: pushDayKey(clock.now), testPushes: 10 });
    pushes.length = 0; await refuses(run(m, 'sendBusinessTestPush', {}), 'resource-exhausted'); assert.equal(pushes.filter((p) => p.uid === m).length, 0);
  });
  test('the test notification goes to the caller, managers and founders only', async () => {
    const { m } = await newBusiness(); await withDevice(m); pushes.length = 0; await run(m, 'sendBusinessTestPush', {});
    assert.deepEqual(pushes.map((p) => p.uid), [m]); await refuses(run(fresh('nobody'), 'sendBusinessTestPush', {}), 'permission-denied');
    const f = await founder(); await withDevice(f); pushes.length = 0; await run(f, 'sendBusinessTestPush', {});
    assert.equal(pushes.length, 1); assert.equal(pushes[0].data.link, 'https://godoggydate.com/admin');
  });
  test('a test notification needs a device: without one nothing is sent or counted, with one it goes once', async () => {
    const { m } = await newBusiness(); const f = await founder();
    for (const [uid, link] of [[m, 'https://godoggydate.com/business/manage'], [f, 'https://godoggydate.com/admin']]) {
      pushes.length = 0;
      await refuses(run(uid, 'sendBusinessTestPush', {}), 'failed-precondition', 'No device on this account has notifications turned on. Turn them on here first.');
      await seed(`users/${uid}/private/push`, { expoPushTokens: [], fcmWebTokens: [] });      // empty lists are no device either
      await refuses(run(uid, 'sendBusinessTestPush', {}), 'failed-precondition');
      assert.equal(pushes.length, 0); assert.equal(await spent(uid, 'testPushes'), 0);
      await withDevice(uid);
      assert.deepEqual(await run(uid, 'sendBusinessTestPush', {}), { ok: true });
      assert.equal(pushes.length, 1); assert.equal(pushes[0].data.link, link); assert.equal(await spent(uid, 'testPushes'), 1);
    }
  });
});

const booking = (id, businessId, over = {}) => seed(`bookings/${id}`, { id, businessId, businessName: 'Paws Test Grooming', businessPhone: '555-0100', ownerUid: `o_${id}`, dogId: `o_${id}`,
  status: 'requested', startsAtMs: clock.now + 3 * 86_400_000, localDate: '2027-03-04', localTime: '10:00', timeZone: 'America/Chicago', minutes: 120,
  serviceName: 'Full groom', teamMemberId: null, dog: { name: 'Mochi' }, createdAtMs: clock.now, expiresAtMs: clock.now + 2 * 86_400_000, nudgedAtMs: null, ...over });
/** A live business. */
const approve = async (f, id) => run(f, 'adminBusinessAction', { businessId: id, action: 'approve', updatedAtMs: (await read(`businesses/${id}`)).updatedAtMs });
async function live(over) { const f = await founder(); const x = await newBusiness(over); await approve(f, x.id); return { ...x, f, b: await read(`businesses/${x.id}`) }; }
const place = () => `G${randomUUID()}`;      // a place of its own, so the file can run again against the same emulator
const told = (uid) => pushes.filter((p) => p.uid === uid && p.data.link === 'https://godoggydate.com/business/manage').length;

describe('founder actions', () => {
  test('only a founder lists or acts', async () => {
    const { m, id } = await newBusiness();
    await refuses(run(m, 'adminBusinesses', {}), 'permission-denied'); await refuses(run(m, 'adminBusinessAction', { businessId: id, action: 'approve' }), 'permission-denied');
    await refuses(server.adminBusinesses.run({}, {}), 'unauthenticated');
  });
  test('a founder’s request is checked too', async () => {
    const f = await founder(); const { id } = await newBusiness();
    for (const bad of [{ businessId: id, action: 'constructor' }, { businessId: id }, { businessId: 'a/b', action: 'approve' }]) await refuses(run(f, 'adminBusinessAction', bad), 'invalid-argument');
    await refuses(run(f, 'adminBusinessAction', { businessId: 'gone', action: 'approve' }), 'not-found');
    await refuses(run(f, 'adminBusinessAction', { businessId: id, action: 'reject', reason: BAD_WORD }), 'invalid-argument', CONTENT_FILTER_MESSAGE);
    await refuses(run(f, 'adminBusinessAction', { businessId: id, action: 'suspend' }), 'failed-precondition');
    assert.equal((await read(`businesses/${id}`)).status, 'pending');
  });
  test('approving makes the Sniff Spot and links it', async () => {
    pushes.length = 0; const { id, m, b } = await live(); const spot = await read(`spots/${b.spotId}`);
    assert.equal(b.status, 'live'); assert.equal(spot.businessId, id); assert.equal(spot.category, 'groomer'); assert.equal(told(m), 1);
  });
  test('approving keeps an existing spot and its votes', async () => {
    const placeId = place(), spotId = `s_${placeId}`;
    await seed(`spots/${spotId}`, { id: spotId, category: 'groomer', placeIds: [placeId], cityKeys: ['testville-tx'], wags: 3, growls: 1, score: 75, howls: 2, createdAtMs: 1 });
    await seed(`spotAliases/groomer__${placeId}`, { spotId }); const { b } = await live({ placeId });
    assert.equal(b.spotId, spotId); const spot = await read(`spots/${spotId}`); assert.equal(spot.wags, 3); assert.equal(spot.howls, 2);
  });
  test('a taken-down place stays down, and the business still goes live', async () => {
    const placeId = place(); await seed(`spotAliases/groomer__${placeId}`, { removed: true }); const f = await founder(); const { id } = await newBusiness({ placeId });
    assert.deepEqual(await approve(f, id), { status: 'live', spotId: null, spotRemoved: true });
    assert.equal((await read(`businesses/${id}`)).spotId, null);
  });
  test('one live business per spot', async () => {
    const placeId = place(); const { f } = await live({ placeId }); const second = await newBusiness({ placeId });
    await refuses(approve(f, second.id), 'failed-precondition');
    assert.equal((await read(`businesses/${second.id}`)).status, 'pending');
  });
  test('two approvals at once for one place: one goes live and holds the spot', async () => {
    const f = await founder(); const placeId = place(); const a = await newBusiness({ placeId }), b = await newBusiness({ placeId });
    const got = await Promise.allSettled([a, b].map((x) => approve(f, x.id)));
    assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1);
    const lost = got.find((r) => r.status === 'rejected'); assert.equal(lost.reason.code, 'failed-precondition', lost.reason.message);
    const winner = got[0].status === 'fulfilled' ? a : b;
    const { spotId } = await read(`businesses/${winner.id}`); assert.equal((await read(`spots/${spotId}`)).businessId, winner.id);
  });
  test('a spot taken while a business was off the list stays with the newcomer', async () => {
    const placeId = place(); const first = await live({ placeId }); await run(first.f, 'adminBusinessAction', { businessId: first.id, action: 'suspend' });
    const second = await newBusiness({ placeId }); await approve(first.f, second.id);
    await refuses(run(first.f, 'adminBusinessAction', { businessId: first.id, action: 'restore' }), 'failed-precondition');
    assert.equal((await read(`businesses/${first.id}`)).status, 'suspended'); assert.equal((await read(`spots/${first.b.spotId}`)).businessId, second.id);
  });
  test('reject shows the reason, and sending again returns it to review', async () => {
    const f = await founder(); const { m, id } = await newBusiness(); pushes.length = 0;
    await run(f, 'adminBusinessAction', { businessId: id, action: 'reject', reason: 'Add your opening hours.' });
    assert.equal((await read(`businesses/${id}`)).rejectReason, 'Add your opening hours.'); assert.equal(told(m), 1);
    await run(m, 'resubmitBusiness', { businessId: id });
    assert.equal((await read(`businesses/${id}`)).status, 'pending'); await refuses(run(f, 'adminBusinessAction', { businessId: id, action: 'restore' }), 'failed-precondition');
    await run(f, 'adminBusinessAction', { businessId: id, action: 'reject' }); assert.equal((await read(`businesses/${id}`)).rejectReason, null);
  });
  test('an approval of details the founder has not seen is refused', async () => {
    const f = await founder(); const { m, id } = await newBusiness(); const seen = (await read(`businesses/${id}`)).updatedAtMs;
    clock.now += 1000; await run(m, 'updateBusiness', { businessId: id, name: 'Paws Test Grooming Two' });
    await refuses(run(f, 'adminBusinessAction', { businessId: id, action: 'approve', updatedAtMs: seen }), 'failed-precondition');
    assert.equal((await read(`businesses/${id}`)).status, 'pending'); await approve(f, id);
  });
  test('two suspends at once tell the business once', async () => {
    const { f, id, m } = await live(); pushes.length = 0;
    const got = await Promise.allSettled([0, 1].map(() => run(f, 'adminBusinessAction', { businessId: id, action: 'suspend' })));
    assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1); assert.equal(told(m), 1);
  });
  test('suspending unlinks the spot, cancels open requests, tells those owners and keeps confirmed ones', async () => {
    const { f, id, m, b } = await live(); await booking('r1', id); await booking('p1', id, { status: 'proposed' }); await booking('p2', id, { ownerUid: 'o_r1' }); await booking('c1', id, { status: 'confirmed' });
    pushes.length = 0; await run(f, 'adminBusinessAction', { businessId: id, action: 'suspend' });
    assert.equal((await read(`businesses/${id}`)).status, 'suspended'); assert.equal(told(m), 1);
    assert.equal((await read(`spots/${b.spotId}`)).businessId, null); assert.equal((await read('bookings/r1')).status, 'cancelled'); assert.equal((await read('bookings/p1')).cancelledBy, 'founder');
    assert.equal((await read('bookings/p2')).status, 'cancelled'); assert.equal((await read('bookings/c1')).status, 'confirmed');
    assert.deepEqual(pushes.filter((p) => p.uid.startsWith('o_')).map((p) => p.uid).sort(), ['o_p1', 'o_r1']);      // one each, however many requests
    await run(f, 'adminBusinessAction', { businessId: id, action: 'restore' }); assert.equal((await read(`spots/${b.spotId}`)).businessId, id);
    assert.equal((await read(`businesses/${id}`)).status, 'live'); assert.equal(told(m), 2);
  });
  test('the founder list shows who signed up, whether they will hear, and each listing’s coming bookings', async () => {
    const f = await founder(); const { m, id } = await newBusiness(); await seed(`users/${m}/private/push`, { fcmWebTokens: ['t'] });
    const [asked, sure, past, off] = ['asked', 'sure', 'past', 'off'].map(fresh);
    await booking(asked, id, { ownerFirstName: 'Sam', ownerPhone: '555-0177', note: 'Nervous with clippers', createdAtMs: clock.now - 25 * 3_600_000 });
    await booking(sure, id, { status: 'confirmed', startsAtMs: clock.now + 86_400_000, localDate: '2027-03-02' });
    await booking(past, id, { status: 'confirmed', startsAtMs: clock.now - 1 }); await booking(off, id, { status: 'cancelled' });
    const row = (await run(f, 'adminBusinesses', {})).pending.find((p) => p.business.id === id);
    assert.equal(row.managerName, 'Dana'); assert.equal(row.managerRole, 'Owner'); assert.equal(row.managerEmail, `${m}@example.com`); assert.equal(row.notificationsOn, true);
    // Soonest first, and only the dog, the service, when and the status: what the owner gave the business stays with the business.
    assert.deepEqual(row.bookings, [
      { id: sure, dogName: 'Mochi', serviceName: 'Full groom', localDate: '2027-03-02', localTime: '10:00', status: 'confirmed', createdAtMs: clock.now },
      { id: asked, dogName: 'Mochi', serviceName: 'Full groom', localDate: '2027-03-04', localTime: '10:00', status: 'requested', createdAtMs: clock.now - 25 * 3_600_000 },
    ]);
  });
  test('a sent-back listing stays on the founder’s list until its account is deleted', async () => {
    const f = await founder(); const { m, id } = await newBusiness(); await run(f, 'adminBusinessAction', { businessId: id, action: 'reject', reason: 'Add your opening hours.' });
    const sentBack = async () => (await run(f, 'adminBusinesses', {})).rejected.find((r) => r.business.id === id);
    assert.equal((await sentBack()).business.rejectReason, 'Add your opening hours.');
    await wipe(m); assert.equal(await sentBack(), undefined);
  });
});

describe('founder edits', () => {
  const NAILS = { id: '', name: 'Nail trim', minutes: 15, priceFromCents: 2000, bookable: true, active: true };
  const stored = (x) => read(`businesses/${x.id}`);
  /** Saves as the founder, from the listing as it is now. */
  const edit = async (x, fields) => run(x.f, 'adminUpdateBusiness', { businessId: x.id, updatedAtMs: (await stored(x)).updatedAtMs, ...fields });

  test('only a founder can, and what is sent is checked like the business’s own', async () => {
    const x = await live(); const save = { businessId: x.id, updatedAtMs: x.b.updatedAtMs, name: 'Mine Now' };
    for (const uid of [x.m, fresh('stranger')]) await refuses(run(uid, 'adminUpdateBusiness', save), 'permission-denied');
    await refuses(server.adminUpdateBusiness.run(save, {}), 'unauthenticated');
    await refuses(edit(x, { name: BAD_WORD }), 'invalid-argument', CONTENT_FILTER_MESSAGE);
    for (const bad of [{ name: '' }, { phone: 'call me' }, { state: 'Texas' }, { hours: [] }, { timeZone: 'Mars/Base' }, { category: 'park' }, { category: null }, { services: [{}] }, { team: 'Dana' }]) await refuses(edit(x, bad), 'invalid-argument');
    await refuses(run(x.f, 'adminUpdateBusiness', { ...save, businessId: 'a/b' }), 'invalid-argument');
    await refuses(run(x.f, 'adminUpdateBusiness', { ...save, businessId: 'gone' }), 'not-found');
    assert.deepEqual(await stored(x), x.b);
  });
  test('a live listing’s name, city and state can be corrected, and the business is told which fields changed', async () => {
    const x = await live(); pushes.length = 0; clock.now += 1000;
    await edit(x, { name: 'Paws Test Vet Clinic', city: 'Newtown', state: 'ok', about: '' });
    assert.deepEqual(await stored(x), { ...x.b, name: 'Paws Test Vet Clinic', city: 'Newtown', state: 'OK', updatedAtMs: clock.now });
    // Sniff Spots lists places by city: it is in the new one now, and still has its Book button.
    const spot = await read(`spots/${x.b.spotId}`); assert.deepEqual(spot.cityKeys, ['testville-tx', 'newtown-ok']); assert.equal(spot.businessId, x.id);
    assert.deepEqual(pushes.map(({ uid, title, body }) => ({ uid, title, body })), [{ uid: x.m, title: 'GoDoggyDate updated your listing', body: 'Changed: business name, city, state.' }]);
    assert.equal(told(x.m), 1);
  });
  test('saving what was already there tells nobody', async () => {
    const x = await live(); pushes.length = 0;
    await edit(x, { name: x.b.name, hours: x.b.hours, services: x.b.services, team: x.b.team });
    assert.equal(pushes.length, 0); assert.deepEqual((await stored(x)).services, x.b.services);
  });
  test('services and team members keep their ids, which bookings point at', async () => {
    const x = await live(); const [groom, consult] = x.b.services;
    await edit(x, { services: [{ ...groom, priceFromCents: 8000 }, consult, NAILS], team: x.b.team.slice(0, 1) });
    const b = await stored(x); assert.deepEqual(b.services.slice(0, 2), [{ ...groom, priceFromCents: 8000 }, consult]);
    assert.equal(b.services[2].name, 'Nail trim'); assert.ok(b.services[2].id); assert.deepEqual(b.team, x.b.team.slice(0, 1));
  });
  test('a save from an old copy of the listing is refused, so it can’t undo what the business just added', async () => {
    const x = await live(); clock.now += 1000; await run(x.m, 'updateBusiness', { businessId: x.id, services: [...x.b.services, NAILS] });
    const after = await stored(x); const old = { businessId: x.id, services: x.b.services, city: 'Newtown' };
    for (const stamp of [{ updatedAtMs: x.b.updatedAtMs }, {}]) await refuses(run(x.f, 'adminUpdateBusiness', { ...old, ...stamp }), 'failed-precondition', /changed while you had it open/);
    assert.deepEqual(await stored(x), after); assert.deepEqual((await read(`spots/${x.b.spotId}`)).cityKeys, ['testville-tx']);
  });
  test('so is one the business’s own save overtakes', async () => {
    const x = await live(); const { adminUpdateBusiness } = makeBusinessFunctions({ ...businessDeps, linkSpot: async (...spot) => {
      clock.now += 1000; await run(x.m, 'updateBusiness', { businessId: x.id, phone: '555-0199' }); return spotFns.linkBusinessSpot(...spot);
    } });
    await refuses(adminUpdateBusiness.run({ businessId: x.id, updatedAtMs: x.b.updatedAtMs, city: 'Newtown', phone: '555-0111' }, as(x.f)), 'failed-precondition');
    const b = await stored(x); assert.equal(b.phone, '555-0199'); assert.equal(b.city, 'Testville');
  });
  test('when Sniff Spots can’t take the new city, nothing is saved', async () => {
    const x = await live(); const { adminUpdateBusiness } = makeBusinessFunctions({ ...businessDeps, linkSpot: async () => { throw new Error('spots are down'); } });
    await assert.rejects(adminUpdateBusiness.run({ businessId: x.id, updatedAtMs: x.b.updatedAtMs, city: 'Newtown' }, as(x.f)), /spots are down/);
    assert.deepEqual(await stored(x), x.b);
  });
  test('a place taken down from Sniff Spots can still have its city corrected', async () => {
    const placeId = place(); await seed(`spotAliases/groomer__${placeId}`, { removed: true }); const x = await live({ placeId });
    await edit(x, { city: 'Newtown' }); const b = await stored(x); assert.equal(b.city, 'Newtown'); assert.equal(b.spotId, null);
  });
  test('the kind of business can change until the listing is live, and while it is suspended', async () => {
    const f = await founder(); const x = { ...await newBusiness(), f };
    await edit(x, { category: 'vet' }); await approve(f, x.id);
    const first = (await stored(x)).spotId; assert.equal((await read(`spots/${first}`)).category, 'vet');
    await refuses(edit(x, { category: 'groomer' }), 'failed-precondition', /Suspend/); await edit(x, { category: 'vet', about: 'Same kind as before.' });
    await suspend(x); await edit(x, { category: 'groomer' }); await restore(x);
    const { spotId } = await stored(x); assert.equal((await read(`spots/${spotId}`)).category, 'groomer'); assert.equal((await read(`spots/${spotId}`)).businessId, x.id);
    assert.equal((await read(`spots/${first}`)).businessId, null);
  });
  test('an edit landing while a listing is brought back stops that, so it never goes live on the wrong spot', async () => {
    const x = await live(); await suspend(x);
    const { adminBusinessAction } = makeBusinessFunctions({ ...businessDeps, linkSpot: async (...spot) => {
      clock.now += 1000; await edit(x, { category: 'vet', city: 'Newtown' }); return spotFns.linkBusinessSpot(...spot);
    } });
    await refuses(adminBusinessAction.run({ businessId: x.id, action: 'restore' }, as(x.f)), 'failed-precondition');
    assert.equal((await stored(x)).status, 'suspended'); await restore(x);
    const { status, spotId } = await stored(x); const spot = await read(`spots/${spotId}`);
    assert.deepEqual([status, spot.category, spot.cityKeys, spot.businessId], ['live', 'vet', ['newtown-tx'], x.id]);
  });
  test('the business’s own page keeps its locks, even for a founder who runs the business', async () => {
    const x = await live(); await seed(`admins/${x.m}`, { grantedAtMs: 1 });
    for (const locked of [{ name: 'New Name' }, { city: 'Newtown' }, { state: 'OK' }]) await refuses(run(x.m, 'updateBusiness', { businessId: x.id, ...locked }), 'failed-precondition');
    await run(x.m, 'updateBusiness', { businessId: x.id, category: 'vet' }); assert.equal((await stored(x)).category, 'groomer');
  });
  test('a notification that fails does not fail the save', async () => {
    const x = await live(); failNextPush.on = true; await edit(x, { phone: '555-0199' });
    assert.equal(failNextPush.on, false); assert.equal((await stored(x)).phone, '555-0199');
  });
});

const dog = (name = 'Mochi') => ({ photos: ['_placeholder_', '_placeholder_', '_placeholder_'], name, breed: 'Corgi', age: '3', sex: 'female',
  size: 'small', energyLevel: 3, temperament: ['friendly'], city: 'Testville', state: 'TX' });
/** A real account (onDogProfileFounding deletes dogs whose uid has none) with a finished dog, or with the dog given. */
async function owner(profile = dog()) {
  const app = initializeApp({ projectId, apiKey: 'demo-key' }, randomUUID()); apps.push(app);
  const auth = getAuth(app); connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const { user } = await createUserWithEmailAndPassword(auth, `${randomUUID()}@example.test`, randomUUID());
  await seed(`dogs/${user.uid}`, profile);
  return user.uid;
}
const DAY = '2027-03-02';                                       // the Tuesday after the clock's Monday
const request = (uid, x, over = {}) => ({ businessId: x.id, serviceId: x.b.services[0].id, teamMemberId: null, localDate: DAY, localTime: '10:00', dogId: uid, firstName: 'Sam', consent: true, ...over });
const ask = (uid, x, over) => run(uid, 'requestBooking', request(uid, x, over));
/** The booking functions, with `before` run just ahead of their next transaction and what that reads noted in `reads`: a document's path, or 'query'. */
function interrupted(before, reads) {
  const db = new Proxy(serverDb, { get: (t, p) => {
    if (p !== 'runTransaction') return typeof t[p] === 'function' ? t[p].bind(t) : t[p];
    const noting = (tx) => new Proxy(tx, { get: (x, q) => (q === 'get' ? (ref) => { reads.push(ref.path ?? 'query'); return x.get(ref); } : x[q].bind(x)) });
    return async (fn) => { await before(); return t.runTransaction((tx) => fn(noting(tx))); };
  } });
  return makeBookingFunctions({ ...shared, db });
}

describe('booking requests', () => {
  test('slots come back for an open day with the window the app may offer', async () => {
    const x = await live(); const o = await owner();
    const got = await run(o, 'bookingSlots', { businessId: x.id, serviceId: x.b.services[0].id, teamMemberId: null, date: DAY });
    assert.equal(got.times[0], '09:00'); assert.equal(got.times.at(-1), '15:00'); assert.equal(got.times.length, 13); assert.equal(got.firstDate, '2027-03-01'); assert.equal(got.lastDate, '2027-05-30');
    assert.equal(await spent(o, 'slotLookups'), 1);
  });
  test('with no day asked for, the slots start at the first day with an open time', async () => {
    const x = await live(); const o = await owner(); let looked = 0;
    const counting = new Proxy(serverDb, { get: (t, p) => (p === 'collection' ? (name) => { if (name === 'bookings') looked += 1; return t.collection(name); } : typeof t[p] === 'function' ? t[p].bind(t) : t[p]) });
    const slots = (over) => makeBookingFunctions({ ...shared, db: counting }).bookingSlots.run({ businessId: x.id, serviceId: x.b.services[0].id, teamMemberId: null, ...over }, as(o));
    // The clock is a Monday, a day this business is closed: it isn't even queried.
    let got = await slots(); assert.deepEqual([got.date, got.times[0], got.firstDate, looked], ['2027-03-02', '09:00', '2027-03-01', 1]);
    got = await slots({ date: '2027-03-01' }); assert.deepEqual([got.date, got.times], ['2027-03-01', []]);      // a day asked for stays that day
    await later(31 * HOUR, async () => assert.equal((await slots()).date, '2027-03-03'));                       // Tuesday, after closing
    await booking(`${x.id}-full`, x.id, { status: 'confirmed', teamMemberId: who(x, 'Dana'), startsAtMs: Date.parse('2027-03-02T15:00:00Z'), minutes: 480 });
    assert.equal((await slots({ teamMemberId: who(x, 'Dana') })).date, '2027-03-03'); assert.equal((await slots()).date, '2027-03-02');
    await run(x.m, 'updateBusiness', { businessId: x.id, hours: Array(7).fill(null) }); looked = 0;
    got = await slots(); assert.deepEqual([got.date, got.times, looked], ['2027-03-01', [], 0]);                  // nothing open in two weeks
  });
  test('two hundred time lookups a day', async () => {
    const x = await live(); const o = await owner(); await seed(`cityQuotas/${o}_${pushDayKey(clock.now)}`, { uid: o, day: pushDayKey(clock.now), slotLookups: 200 });
    await refuses(run(o, 'bookingSlots', { businessId: x.id, serviceId: x.b.services[0].id, teamMemberId: null }), 'resource-exhausted');
  });
  test('a pending or suspended business gives no slots and takes no request', async () => {
    const p = await newBusiness(); const o = await owner();
    await refuses(run(o, 'bookingSlots', { businessId: p.id, serviceId: p.b.services[0].id, teamMemberId: null }), 'failed-precondition');
    await refuses(ask(o, p), 'failed-precondition', /isn’t taking bookings right now/);
    const x = await live(); await run(x.f, 'adminBusinessAction', { businessId: x.id, action: 'suspend' }); await refuses(ask(o, x), 'failed-precondition', /isn’t taking bookings right now/);
    await refuses(ask(o, x, { businessId: 'gone' }), 'not-found');
  });
  test('a suspension landing between the checks and the write stops the request', async () => {
    const x = await live(); const o = await owner(); const reads = [];
    const fns = interrupted(() => run(x.f, 'adminBusinessAction', { businessId: x.id, action: 'suspend' }), reads);
    await refuses(fns.requestBooking.run(request(o, x), as(o)), 'failed-precondition', /isn’t taking bookings right now/);
    assert.ok(reads.includes(`businesses/${x.id}`), 'the create transaction reads the status itself');
    assert.equal(reads[0], 'query', 'the query comes before any document: the other order hangs overlapping calls');
    assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings.length, 0);
  });
  test('a request is saved as requested, with consent, and the manager is told', async () => {
    const x = await live(); const o = await owner(); pushes.length = 0; const { bookingId } = await ask(o, x, { phone: '555-0199', note: 'Nervous with clippers.' });
    const b = await read(`bookings/${bookingId}`);
    assert.equal(b.status, 'requested'); assert.equal(b.startsAtMs, Date.parse('2027-03-02T16:00:00Z')); assert.equal(b.consentAtMs, clock.now); assert.equal(b.reminderId, null);
    assert.equal(b.expiresAtMs, Date.parse('2027-03-02T16:00:00Z')); assert.equal(b.dog.name, 'Mochi'); assert.equal(b.ownerPhone, '555-0199');
    assert.deepEqual(pushes.map((p) => [p.uid, p.data.link]), [[x.m, 'https://godoggydate.com/business/manage?tab=bookings']]);
    assert.equal((await list(`dogs/${o}/reminders`)).length, 0);
  });
  test('what a request needs', async () => {
    const x = await live(); const o = await owner();
    await refuses(ask(o, x, { consent: false }), 'failed-precondition'); await refuses(ask(o, x, { localTime: '10:15' }), 'failed-precondition');
    await refuses(ask(o, x, { localDate: '2027-03-01' }), 'failed-precondition'); await refuses(ask(o, x, { serviceId: x.b.services[1].id }), 'failed-precondition');
    await refuses(ask(o, x, { dogId: 'someone-else' }), 'permission-denied'); await refuses(ask(o, x, { note: BAD_WORD }), 'invalid-argument');
    await refuses(ask(o, x, { teamMemberId: 'nobody' }), 'failed-precondition'); await refuses(ask(o, x, { firstName: ' ' }), 'invalid-argument');
    await refuses(ask(await owner({ name: 'Bo' }), x), 'failed-precondition');                    // an unfinished dog profile
    for (const phone of ['555-CALL-NOW', '12']) await refuses(ask(o, x, { phone }), 'invalid-argument', 'Enter a phone number people can call, like 512-555-0142.');   // the business gets a call link
  });
  test('the missing hour on a spring-forward day is refused', async () => {
    const x = await live({ timeZone: 'America/New_York' }); await run(x.m, 'updateBusiness', { businessId: x.id, hours: [{ open: '01:00', close: '05:00' }, null, null, null, null, null, null] });
    await refuses(ask(await owner(), x, { localDate: '2027-03-14', localTime: '02:30' }), 'failed-precondition');
  });
  test('a household member books for the dog; a stranger sees none of it', async () => {
    const x = await live(); const o = await owner(); const h = `h_${randomUUID()}`; await seed(`dogs/${o}`, { ...(await read(`dogs/${o}`)), householdMemberIds: [h] });
    const { bookingId } = await ask(h, x, { dogId: o }); assert.equal((await read(`bookings/${bookingId}`)).ownerUid, h);
    assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings.length, 1); assert.equal((await run('stranger', 'dogBookings', { dogId: o })).bookings.length, 0);
  });
  test('the household sees a booking but not the booker’s phone or note', async () => {
    const x = await live(); const o = await owner(); await ask(o, x, { phone: '555-0199', note: 'Nervous with clippers.' });
    await seed(`dogs/${o}`, { ...(await read(`dogs/${o}`)), householdMemberIds: ['hh'] });
    const [theirs] = (await run('hh', 'dogBookings', { dogId: o })).bookings; const [mine] = (await run(o, 'dogBookings', { dogId: o })).bookings;
    assert.deepEqual([theirs.ownerPhone, theirs.note, mine.ownerPhone, mine.note], ['', '', '555-0199', 'Nervous with clippers.']);
  });
  test('the App Review demo account can only book a business in the demo town', async () => {
    const demo = `appreview_${randomUUID()}`;
    // With the functions emulator running, a dog written for an account that doesn't exist is removed: make the account.
    await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`,
      { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ localId: demo }) });
    await seed(`dogs/${demo}`, dog());
    await refuses(ask(demo, await live()), 'failed-precondition', 'The demo account can only book a business in the demo town.');
    assert.ok((await ask(demo, await live({ city: 'Barkhaven', state: 'NV' }))).bookingId);
  });
  test('a double tap makes one booking', async () => {
    const x = await live(); const o = await owner(); const got = await Promise.allSettled([ask(o, x), ask(o, x)]);
    assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1); assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings.length, 1);
    const lost = got.find((r) => r.status === 'rejected'); assert.equal(lost.reason.code, 'already-exists', lost.reason.message);
  });
  test('five open requests with one business, with the phone number in the refusal', async () => {
    const x = await live(); const o = await owner(); for (const t of ['11:30', '12:00', '12:30', '13:00', '13:30']) await ask(o, x, { localTime: t });
    await refuses(ask(o, x, { localTime: '14:00' }), 'resource-exhausted', /555-0100/);
    const other = await live(); await ask(o, other);                 // another business is unaffected
  });
  test('twenty requests a day, with the phone number in the refusal', async () => {
    const x = await live(); const o = await owner(); await seed(`cityQuotas/${o}_${pushDayKey(clock.now)}`, { uid: o, day: pushDayKey(clock.now), bookingRequests: 20 });
    await refuses(ask(o, x), 'resource-exhausted', /555-0100/);
  });
  test('a dog’s list keeps open and recent bookings, and says whether each business is still listed', async () => {
    const x = await live(); const o = await owner(); const HOUR = 3_600_000; const of = (over) => ({ dogId: o, ownerUid: o, ...over });
    await booking(`${o}-old`, x.id, of({ status: 'declined', startsAtMs: clock.now - 25 * HOUR }));
    await booking(`${o}-recent`, x.id, of({ status: 'declined', startsAtMs: clock.now - 23 * HOUR }));
    await booking(`${o}-waiting`, x.id, of({ startsAtMs: clock.now - 30 * HOUR }));
    await booking(`${o}-elsewhere`, 'gone', of({ startsAtMs: clock.now + HOUR }));
    await booking(`${o}-booked`, x.id, of({ status: 'confirmed', startsAtMs: clock.now + 2 * HOUR }));
    await booking(`${o}-called`, x.id, of({ status: 'cancelled', cancelledBy: 'business', startsAtMs: clock.now + HOUR / 2 }));
    const got = async (more) => (await run(o, 'dogBookings', { dogId: o, ...more })).bookings.map((b) => [b.id, b.businessListed]);
    // What is still coming first, then the declined, cancelled and finished, each soonest first.
    assert.deepEqual(await got(), [[`${o}-elsewhere`, false], [`${o}-booked`, true], [`${o}-waiting`, true], [`${o}-recent`, true], [`${o}-called`, true]]);
    assert.deepEqual(await got({ businessId: x.id }), [[`${o}-booked`, true], [`${o}-waiting`, true], [`${o}-recent`, true], [`${o}-called`, true]]);
  });
});

const act = (m, bookingId, action, over = {}) => run(m, 'businessBookingAction', { bookingId, action, ...over });
const mine = (o, bookingId, action) => run(o, 'ownerBookingAction', { bookingId, action });
const who = (x, name) => x.b.team.find((t) => t.name === name).id;
/** A live business, an owner and one request for 13:00 with that team member (or Anyone). */
async function requested(teamName, time = '13:00') { const x = await live(); const o = await owner(); const { bookingId } = await ask(o, x, { localTime: time, teamMemberId: teamName ? who(x, teamName) : null }); return { x, o, bookingId }; }
/** What `uid` was told since `pushes` was last emptied. */
const titles = (uid) => pushes.filter((p) => p.uid === uid).map((p) => p.title);
const HOUR = 3_600_000;
/** Runs `fn` with the clock that much later. */
async function later(ms, fn) { const t = clock.now; clock.now = t + ms; try { return await fn(clock.now); } finally { clock.now = t; } }

describe('booking answers', () => {
  test('only the manager sees a business’s requests, with the owner’s details', async () => {
    const { x, o, bookingId } = await requested('Dana'); const got = await run(x.m, 'businessBookings', { businessId: x.id });
    assert.deepEqual(got.bookings.map((b) => [b.id, b.ownerFirstName]), [[bookingId, 'Sam']]);
    await refuses(run(o, 'businessBookings', { businessId: x.id }), 'not-found'); await refuses(act(o, bookingId, 'confirm'), 'not-found');
    const other = await live(); await refuses(act(other.m, bookingId, 'confirm'), 'not-found');
  });
  test('the business list starts 12 hours back, soonest first', async () => {
    const x = await live(); const HOUR = 3_600_000; const at = (name, hours) => booking(`${x.id}-${name}`, x.id, { startsAtMs: clock.now + hours * HOUR });
    await at('later', 48); await at('gone', -13); await at('just', -11); await at('soon', 1);
    assert.deepEqual((await run(x.m, 'businessBookings', { businessId: x.id })).bookings.map((b) => b.id), [`${x.id}-just`, `${x.id}-soon`, `${x.id}-later`]);
  });
  test('confirming adds the appointment to the dog’s reminders and tells the owner', async () => {
    const { x, o, bookingId } = await requested('Dana'); pushes.length = 0; assert.deepEqual(await act(x.m, bookingId, 'confirm'), { status: 'confirmed' });
    const r = await read(`dogs/${o}/reminders/booking_${bookingId}`);
    assert.equal(r.type, 'grooming'); assert.equal(r.label, 'Full groom at Paws Test Grooming'); assert.equal(r.time, '13:00'); assert.equal(r.timeZone, 'America/Chicago'); assert.equal(r.location, 'Paws Test Grooming');
    assert.equal(r.dueDate.toMillis(), Date.parse('2027-03-02T19:00:00Z')); assert.equal((await read(`bookings/${bookingId}`)).reminderId, `booking_${bookingId}`);
    assert.deepEqual(pushes.map((p) => [p.uid, p.data.link]), [[o, `https://godoggydate.com/app/business/${x.id}?dog=${o}`]]);
    assert.deepEqual(pushes[0].data, { type: 'booking', businessId: x.id, bookingId, dogId: o, link: `https://godoggydate.com/app/business/${x.id}?dog=${o}` });
    assert.equal((await read(`businesses/${x.id}/private/diary`)).updatedAtMs, clock.now);
  });
  test('Anyone: the business must pick who, and the pick is saved', async () => {
    const { x, bookingId } = await requested(null); await refuses(act(x.m, bookingId, 'confirm'), 'invalid-argument', /Pick who/);
    await refuses(act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' }), 'invalid-argument', /Pick who/);
    await act(x.m, bookingId, 'confirm', { teamMemberId: who(x, 'Luis') }); assert.equal((await read(`bookings/${bookingId}`)).teamMemberName, 'Luis');
  });
  test('two overlapping confirms at once for one team member: exactly one wins', async () => {
    const x = await live(); const a = await ask(await owner(), x, { localTime: '13:00', teamMemberId: who(x, 'Dana') }), b = await ask(await owner(), x, { localTime: '14:00', teamMemberId: who(x, 'Dana') });
    const got = await Promise.allSettled([act(x.m, a.bookingId, 'confirm'), act(x.m, b.bookingId, 'confirm')]);
    assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1);
    const lost = got.find((r) => r.status === 'rejected'); assert.equal(lost.reason.code, 'failed-precondition', lost.reason.message); assert.equal(lost.reason.message, 'Dana already has a booking then. Suggest another time.');
    const c = await ask(await owner(), x, { localTime: '13:00', teamMemberId: who(x, 'Luis') }); await act(x.m, c.bookingId, 'confirm');   // another member is free
  });
  test('a business with no team counts as one person', async () => {
    const x = await live(); await run(x.m, 'updateBusiness', { businessId: x.id, team: [] });
    const a = await ask(await owner(), x, { localTime: '13:00' }), b = await ask(await owner(), x, { localTime: '14:00' }); await act(x.m, a.bookingId, 'confirm');
    await refuses(act(x.m, b.bookingId, 'confirm'), 'failed-precondition', 'You already have a booking then. Suggest another time.');
  });
  test('a confirmed time is no longer offered for that member', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm'); const q = { businessId: x.id, serviceId: x.b.services[0].id, date: DAY };
    assert.ok(!(await run(o, 'bookingSlots', { ...q, teamMemberId: who(x, 'Dana') })).times.includes('13:00')); assert.ok((await run(o, 'bookingSlots', { ...q, teamMemberId: null })).times.includes('13:00'));
  });
  test('decline, and nothing more can happen to it', async () => {
    const { x, o, bookingId } = await requested('Dana'); await refuses(act(x.m, bookingId, 'decline', { message: BAD_WORD }), 'invalid-argument', CONTENT_FILTER_MESSAGE);
    await act(x.m, bookingId, 'decline', { message: 'Fully booked that week.' });
    const b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'declined'); assert.equal(b.businessMessage, 'Fully booked that week.');
    await refuses(act(x.m, bookingId, 'confirm'), 'failed-precondition'); await refuses(mine(o, bookingId, 'cancel'), 'failed-precondition');
  });
  test('each side has only its own actions, and no suggestion can be for the past or too far ahead', async () => {
    const { x, o, bookingId } = await requested('Dana');
    for (const bad of ['accept', 'expire', 'constructor', undefined]) await refuses(act(x.m, bookingId, bad), 'invalid-argument');
    for (const bad of ['confirm', 'decline', 'expire', undefined]) await refuses(mine(o, bookingId, bad), 'invalid-argument');
    await refuses(act(x.m, bookingId, 'propose'), 'invalid-argument');
    for (const localDate of ['2027-02-28', '2027-06-15']) await refuses(act(x.m, bookingId, 'propose', { localDate, localTime: '09:00' }), 'invalid-argument', 'Pick a time in the next 90 days.');
    const t = clock.now; clock.now = Date.parse('2027-03-02T19:00:00Z');                    // the start itself
    try { await refuses(act(x.m, bookingId, 'confirm'), 'failed-precondition', /That time has passed/); } finally { clock.now = t; }
    assert.equal((await read(`bookings/${bookingId}`)).status, 'requested');
  });
  test('a suggestion has to differ from the time asked for', async () => {
    const { x, o, bookingId } = await requested('Dana'); const same = () => act(x.m, bookingId, 'propose', { localDate: DAY, localTime: '13:00' });
    pushes.length = 0; await refuses(same(), 'invalid-argument', 'That’s the same time. Pick a different day or time.');
    assert.equal((await read(`bookings/${bookingId}`)).status, 'requested'); assert.deepEqual(titles(o), []);
    await act(x.m, bookingId, 'confirm'); await refuses(same(), 'invalid-argument', /same time/);                  // nor can a booked one be "moved" to where it is
    assert.equal((await read(`bookings/${bookingId}`)).status, 'confirmed'); assert.ok(await read(`dogs/${o}/reminders/booking_${bookingId}`));
  });
  test('a suggested time waits for the owner, who can accept it', async () => {
    const { x, o, bookingId } = await requested('Dana'); pushes.length = 0; await act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' });
    let b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'proposed'); assert.equal(b.localTime, '09:00'); assert.equal(b.expiresAtMs, Date.parse('2027-03-03T15:00:00Z'));
    assert.equal((await list(`dogs/${o}/reminders`)).length, 0); await refuses(act(x.m, bookingId, 'confirm'), 'failed-precondition');
    await mine(o, bookingId, 'accept'); b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'confirmed');
    assert.equal((await read(`dogs/${o}/reminders/booking_${bookingId}`)).time, '09:00'); assert.deepEqual([...new Set(pushes.map((p) => p.uid))].sort(), [o, x.m].sort());
    assert.deepEqual(titles(o), ['New time suggested']); assert.deepEqual(titles(x.m), ['New time accepted']);
    assert.match(pushes.find((p) => p.uid === o).body, /turn it down and the booking is cancelled/);
  });
  test('a suggested time taken in the meantime can’t be accepted', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' });
    const other = await ask(await owner(), x, { localDate: '2027-03-03', localTime: '09:00', teamMemberId: who(x, 'Dana') }); await act(x.m, other.bookingId, 'confirm');
    await refuses(mine(o, bookingId, 'accept'), 'failed-precondition', 'That time was just taken. Cancel this one and pick another, or call Paws Test Grooming on 555-0100.');
    assert.equal((await read(`bookings/${bookingId}`)).status, 'proposed'); assert.equal((await list(`dogs/${o}/reminders`)).length, 0);
  });
  test('a double tap on Confirm or Accept: one goes through, the other is told it changed', async () => {
    const twice = async (tap) => {
      const got = await Promise.allSettled([tap(), tap()]); assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1);
      const lost = got.find((r) => r.status === 'rejected'); assert.equal(lost.reason.message, 'That booking has changed. Refresh and try again.', lost.reason.code);
    };
    const a = await requested('Dana'); await twice(() => act(a.x.m, a.bookingId, 'confirm'));
    const b = await requested('Dana'); await act(b.x.m, b.bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' }); await twice(() => mine(b.o, b.bookingId, 'accept'));
  });
  test('confirm, propose and accept read the clash query before the booking', async () => {
    const { x, o, bookingId } = await requested('Dana'); const reads = []; const fns = interrupted(async () => {}, reads);
    const queryFirst = async (name, data, uid) => { reads.length = 0; await fns[name].run({ bookingId, ...data }, as(uid)); assert.equal(reads[0], 'query', data.action); };
    await queryFirst('businessBookingAction', { action: 'confirm' }, x.m);
    await queryFirst('businessBookingAction', { action: 'propose', localDate: '2027-03-03', localTime: '09:00' }, x.m);
    await queryFirst('ownerBookingAction', { action: 'accept' }, o);
  });
  test('a suggestion that moved while it was being accepted is not accepted unchecked', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' });
    const moved = async () => seed(`bookings/${bookingId}`, { ...(await read(`bookings/${bookingId}`)), localDate: '2027-03-10', startsAtMs: Date.parse('2027-03-10T15:00:00Z') });
    await refuses(interrupted(moved, []).ownerBookingAction.run({ bookingId, action: 'accept' }, as(o)), 'failed-precondition', /has changed/);
    assert.equal((await read(`bookings/${bookingId}`)).status, 'proposed');
  });
  test('moving a confirmed booking removes the reminder until the owner accepts', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm'); await act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' });
    assert.equal((await list(`dogs/${o}/reminders`)).length, 0); pushes.length = 0; await mine(o, bookingId, 'cancel');
    const b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'cancelled'); assert.equal(b.cancelledBy, 'owner');
    assert.deepEqual(pushes.map((p) => [p.uid, p.title, p.data.type, p.data.link]), [[x.m, 'New time turned down, booking cancelled', 'businessBooking', 'https://godoggydate.com/business/manage?tab=bookings']]);
  });
  test('either side cancels a confirmed booking, which removes the reminder; not after it starts', async () => {
    const a = await requested('Dana'); await act(a.x.m, a.bookingId, 'confirm'); pushes.length = 0; await mine(a.o, a.bookingId, 'cancel');
    assert.equal((await list(`dogs/${a.o}/reminders`)).length, 0); assert.deepEqual(pushes.map((p) => p.uid), [a.x.m]); assert.equal((await read(`bookings/${a.bookingId}`)).reminderId, null);
    const b = await requested('Dana'); await act(b.x.m, b.bookingId, 'confirm'); pushes.length = 0; await act(b.x.m, b.bookingId, 'cancel'); assert.equal((await read(`bookings/${b.bookingId}`)).cancelledBy, 'business');
    assert.equal((await list(`dogs/${b.o}/reminders`)).length, 0); assert.deepEqual(titles(b.o), ['Booking cancelled']);
    const c = await requested('Dana'); await act(c.x.m, c.bookingId, 'confirm'); const t = clock.now; clock.now = Date.parse('2027-03-02T19:30:00Z');
    try { await refuses(mine(c.o, c.bookingId, 'cancel'), 'failed-precondition'); } finally { clock.now = t; }
  });
  test('a business that is off the list can’t confirm or move bookings, but can still call them off', async () => {
    const { x, o, bookingId } = await requested('Dana'); const kept = await ask(await owner(), x, { localTime: '10:00' }); await act(x.m, kept.bookingId, 'confirm', { teamMemberId: who(x, 'Luis') });
    await seed(`businesses/${x.id}`, { ...(await read(`businesses/${x.id}`)), status: 'suspended' });
    await refuses(act(x.m, bookingId, 'confirm'), 'failed-precondition', /isn’t listed/);
    await refuses(act(x.m, kept.bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' }), 'failed-precondition', /isn’t listed/);
    await act(x.m, bookingId, 'decline'); await act(x.m, kept.bookingId, 'cancel');
    assert.equal((await read(`bookings/${bookingId}`)).status, 'declined'); assert.equal((await read(`bookings/${kept.bookingId}`)).status, 'cancelled');
    assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings[0].businessListed, false);
  });
  test('the listing changes under an open request', async () => {
    const { x, bookingId } = await requested('Dana');
    await run(x.m, 'updateBusiness', { businessId: x.id, services: [], team: x.b.team.filter((t) => t.name === 'Luis'), hours: [null, null, null, null, null, null, null] });
    await refuses(act(x.m, bookingId, 'confirm'), 'invalid-argument', /Pick who/); await act(x.m, bookingId, 'confirm', { teamMemberId: who(x, 'Luis') });
    const b = await read(`bookings/${bookingId}`); assert.equal(b.serviceName, 'Full groom'); assert.equal(b.localTime, '13:00'); assert.equal(b.status, 'confirmed');
  });
  test('a member removed from the household keeps only what they booked', async () => {
    const x = await live(); const o = await owner(); const h = `h_${randomUUID()}`; const dogDoc = await read(`dogs/${o}`); await seed(`dogs/${o}`, { ...dogDoc, householdMemberIds: [h] });
    const theirs = await ask(h, x, { dogId: o, localTime: '13:00' }), owners = await ask(o, x, { localTime: '14:00' }); await seed(`dogs/${o}`, { ...dogDoc, householdMemberIds: [] });
    assert.deepEqual((await run(h, 'dogBookings', { dogId: o })).bookings.map((b) => b.id), [theirs.bookingId]); await refuses(mine(h, owners.bookingId, 'cancel'), 'not-found');
    await mine(h, theirs.bookingId, 'cancel'); await mine(o, owners.bookingId, 'cancel');
  });
  test('a failed notification does not fail an answer', async () => {
    const { x, bookingId } = await requested('Dana'); failNextPush.on = true;
    assert.deepEqual(await act(x.m, bookingId, 'confirm'), { status: 'confirmed' });
  });
  test('a booking accepted with nobody named holds its time for the whole team', async () => {
    const x = await live(); await run(x.m, 'updateBusiness', { businessId: x.id, team: [] });
    const o = await owner(); const { bookingId } = await ask(o, x, { localTime: '10:00' });
    await act(x.m, bookingId, 'propose', { localDate: DAY, localTime: '13:00' });
    await run(x.m, 'updateBusiness', { businessId: x.id, team: SETUP.team });
    const y = { ...x, b: await read(`businesses/${x.id}`) };
    const other = await ask(await owner(), y, { localTime: '13:00', teamMemberId: who(y, 'Dana') });   // asked before the accept
    await mine(o, bookingId, 'accept'); assert.equal((await read(`bookings/${bookingId}`)).teamMemberId, null);
    const q = { businessId: y.id, serviceId: y.b.services[0].id, date: DAY };
    for (const teamMemberId of [who(y, 'Dana'), who(y, 'Luis'), null]) assert.ok(!(await run(o, 'bookingSlots', { ...q, teamMemberId })).times.includes('13:00'), String(teamMemberId));
    await refuses(act(y.m, other.bookingId, 'confirm'), 'failed-precondition', 'Dana already has a booking then. Suggest another time.');
  });
  test('a suggestion into a confirmed time is refused', async () => {
    const { x, bookingId } = await requested('Dana'); const taken = await ask(await owner(), x, { localTime: '10:00', teamMemberId: who(x, 'Dana') });
    await act(x.m, taken.bookingId, 'confirm');
    await refuses(act(x.m, bookingId, 'propose', { localDate: DAY, localTime: '11:00' }), 'failed-precondition', 'Dana already has a booking then. Suggest another time.');
    const b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'requested'); assert.equal(b.localTime, '13:00');
  });
  test('a request or suggestion past its deadline can’t be confirmed or accepted', async () => {
    const x = await live(); const o = await owner(); const far = (localTime) => ask(o, x, { localDate: '2027-03-09', localTime, teamMemberId: who(x, 'Dana') });
    const asked = await far('10:00'), moved = await far('13:00');
    await act(x.m, moved.bookingId, 'propose', { localDate: '2027-03-10', localTime: '09:00' });
    await later(48 * HOUR, async () => {
      await refuses(act(x.m, asked.bookingId, 'confirm'), 'failed-precondition', 'That request has expired. Suggest another time.');
      await refuses(mine(o, moved.bookingId, 'accept'), 'failed-precondition', 'That suggestion has expired. Cancel this one and pick another time, or call Paws Test Grooming on 555-0100.');
    });
    assert.equal((await read(`bookings/${asked.bookingId}`)).status, 'requested'); assert.equal((await read(`bookings/${moved.bookingId}`)).status, 'proposed');
  });
  test('the business can’t move or call off a confirmed booking that has started', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm');
    await later(28 * HOUR, async () => {      // 13:00 on the day, the start itself
      await refuses(act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' }), 'failed-precondition', 'That time has already passed.');
      await refuses(act(x.m, bookingId, 'cancel'), 'failed-precondition', 'That time has already passed.');
    });
    assert.equal((await read(`bookings/${bookingId}`)).status, 'confirmed'); assert.ok(await read(`dogs/${o}/reminders/booking_${bookingId}`));
  });
  test('a suggested time the clocks skip is called that', async () => {
    const x = await live({ timeZone: 'America/New_York' }); const o = await owner(); const { bookingId } = await ask(o, x, { localTime: '13:00', teamMemberId: who(x, 'Dana') });
    await refuses(act(x.m, bookingId, 'propose', { localDate: '2027-03-14', localTime: '02:30' }), 'invalid-argument', 'That time doesn’t exist that day, because the clocks change. Pick another.');
  });
  test('whoever looks after the dog now can answer or call off the other’s booking; a stranger can’t', async () => {
    const x = await live(); const o = await owner(); const h = `h_${randomUUID()}`; await seed(`dogs/${o}`, { ...(await read(`dogs/${o}`)), householdMemberIds: [h] });
    const owners = await ask(o, x, { localTime: '13:00' }), theirs = await ask(h, x, { dogId: o, localTime: '14:00' });
    await act(x.m, owners.bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00', teamMemberId: who(x, 'Dana') });
    await refuses(mine(fresh('stranger'), owners.bookingId, 'accept'), 'not-found'); await refuses(mine(fresh('stranger'), theirs.bookingId, 'cancel'), 'not-found');
    assert.deepEqual(await mine(h, owners.bookingId, 'accept'), { status: 'confirmed' });
    assert.deepEqual(await mine(o, theirs.bookingId, 'cancel'), { status: 'cancelled' });
  });
});

describe('expiry and nudges', () => {
  test('a request unanswered for 24 hours nudges the business and the founder, once', async () => {
    const x = await live(); const o = await owner(); const { bookingId } = await ask(o, x, { localDate: '2027-03-09', localTime: '10:00' });
    await later(25 * HOUR, async (now) => {
      pushes.length = alerts.length = 0; await server.runSweep(now); const first = pushes.map((p) => p.uid);
      assert.ok(first.includes(x.m) && first.includes(x.f) && !first.includes(o)); assert.equal(alerts.length, 1);
      assert.equal((await read(`bookings/${bookingId}`)).nudgedAtMs, now); pushes.length = 0; await server.runSweep(now);
      assert.ok(!pushes.some((p) => p.data.bookingId === bookingId));
    });
  });
  test('a request expires after 48 hours, or at its start if sooner, and the owner is told to call', async () => {
    const x = await live(); const o = await owner(); const far = await ask(o, x, { localDate: '2027-03-09', localTime: '10:00' }), near = await ask(o, x, { localTime: '13:00' });
    await later(28 * HOUR, async (now) => { /* 13:00 on the booking day */ await server.runSweep(now); assert.equal((await read(`bookings/${near.bookingId}`)).status, 'expired'); assert.equal((await read(`bookings/${far.bookingId}`)).status, 'requested'); });
    await later(49 * HOUR, async (now) => {
      pushes.length = 0; await server.runSweep(now); assert.equal((await read(`bookings/${far.bookingId}`)).status, 'expired');
      assert.ok(pushes.some((p) => p.uid === o && /555-0100/.test(p.body)));
    });
  });
  test('a confirmed booking is never swept', async () => {
    const { x, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm');
    await later(99 * HOUR, async (now) => { await server.runSweep(now); assert.equal((await read(`bookings/${bookingId}`)).status, 'confirmed'); });
  });
  test('a suggested time nobody accepted expires without blaming the business', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'propose', { localDate: '2027-03-09', localTime: '09:00' });
    await later(49 * HOUR, async (now) => {
      pushes.length = 0; await server.runSweep(now); assert.equal((await read(`bookings/${bookingId}`)).status, 'expired');
      assert.deepEqual(pushes.filter((p) => p.uid === o).map((p) => [p.title, p.body, p.data.type]), [['The new time from Paws Test Grooming has expired', 'Call them on 555-0100 to book.', 'booking']]);
    });
  });
  test('an answer that arrives while the sweep is running wins', async () => {
    const x = await live(); const o = await owner(); const { bookingId } = await ask(o, x, { localDate: '2027-03-09', localTime: '10:00' });
    let answered = false;      // declined after the sweep's query, before its first write
    const fns = interrupted(async () => { if (!answered) { answered = true; await act(x.m, bookingId, 'decline'); } }, []);
    pushes.length = 0; await later(49 * HOUR, (now) => fns.runSweep(now));
    assert.equal((await read(`bookings/${bookingId}`)).status, 'declined'); assert.deepEqual(titles(o), ['Booking declined']);
  });
});

const wipe = (uid, opts, db = serverDb) => deleteUserData({ db, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {}, notify: shared.sendPushToUser, now: () => clock.now }, uid, opts);
const suspend = (x) => run(x.f, 'adminBusinessAction', { businessId: x.id, action: 'suspend' });
const restore = (x) => run(x.f, 'adminBusinessAction', { businessId: x.id, action: 'restore' });

describe('after the appointment', () => {
  test('the half-hourly sweep takes a finished appointment off the calendar and leaves a coming one', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm');
    const path = `dogs/${o}/reminders/booking_${bookingId}`;
    await server.runSweep(clock.now); assert.ok(await read(path), 'still ahead');
    await later(3 * 24 * HOUR, async (now) => { await server.runSweep(now); });
    assert.equal(await read(path), undefined);
    const b = await read(`bookings/${bookingId}`); assert.deepEqual([b.status, b.reminderId], ['confirmed', null]);
  });
  test('a reminder the owner made repeat stays after the appointment', async () => {
    const { x, o, bookingId } = await requested('Dana', '14:00'); await act(x.m, bookingId, 'confirm');
    const path = `dogs/${o}/reminders/booking_${bookingId}`;
    await seed(path, { ...(await read(path)), recurrenceDays: 42 });
    await later(3 * 24 * HOUR, async (now) => { await server.runSweep(now); });
    assert.equal((await read(path))?.recurrenceDays, 42); assert.equal((await read(`bookings/${bookingId}`)).reminderId, null);
  });
});

describe('account deletion', () => {
  const through = (over) => new Proxy(serverDb, { get: (t, p) => (p in over ? over[p] : typeof t[p] === 'function' ? t[p].bind(t) : t[p]) });
  test('a failed booking step stops an owner’s deletion, so it can be run again', async () => {
    const { x, o, bookingId } = await requested('Dana'); pushes.length = 0;
    const broken = through({ collection: (name) => { if (name === 'bookings') throw new Error('unavailable'); return serverDb.collection(name); } });
    await assert.rejects(wipe(o, {}, broken), /unavailable/);
    assert.ok(await read(`bookings/${bookingId}`)); assert.ok(await read(`dogs/${o}`), 'the account’s data is still there');
    await wipe(o); assert.equal(await read(`bookings/${bookingId}`), undefined); assert.deepEqual(titles(x.m), ['Mochi’s booking was cancelled']);
  });
  test('a failure part way through a manager’s deletion stops it, and the next run finishes', async () => {
    const { x, o } = await requested('Dana'); pushes.length = 0; const path = `businessManagers/${x.m}`;
    const broken = through({ doc: (at) => (at !== path ? serverDb.doc(at) : { get: () => serverDb.doc(at).get(), delete: async () => { throw new Error('unavailable'); } }) });
    await assert.rejects(wipe(x.m, {}, broken), /unavailable/);
    assert.ok(await read(path)); assert.deepEqual(titles(o), ['Your booking request was cancelled']);
    await wipe(x.m); assert.equal(await read(path), undefined); assert.equal((await read(`businesses/${x.id}`)).status, 'suspended');
    assert.equal(titles(o).length, 1, 'told once');
  });
  test('deleting an owner removes their bookings and reminder and tells the business', async () => {
    const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm'); pushes.length = 0;
    const preview = await wipe(o, { dryRun: true }); assert.equal(preview.bookings, 1); assert.equal((await read(`bookings/${bookingId}`)).status, 'confirmed'); assert.equal(pushes.length, 0);
    await wipe(o); assert.equal(await read(`bookings/${bookingId}`), undefined); assert.equal(await read(`dogs/${o}/reminders/booking_${bookingId}`), undefined);
    assert.deepEqual(pushes.map((p) => p.uid), [x.m]);
  });
  test('a household member leaving takes their bookings, and the reminder off the other dog', async () => {
    const x = await live(); const o = await owner(); const h = `h_${randomUUID()}`; await seed(`dogs/${o}`, { ...(await read(`dogs/${o}`)), householdMemberIds: [h] });
    const { bookingId } = await ask(h, x, { dogId: o, localTime: '13:00', teamMemberId: who(x, 'Dana') }); await act(x.m, bookingId, 'confirm');
    await booking(`${h}-past`, x.id, { ownerUid: h, dogId: o, status: 'confirmed', startsAtMs: clock.now - HOUR });
    await booking(`${h}-declined`, x.id, { ownerUid: h, dogId: o, status: 'declined' });
    assert.ok(await read(`dogs/${o}/reminders/booking_${bookingId}`)); pushes.length = 0;
    assert.equal((await wipe(h)).bookings, 3);
    assert.equal(await read(`bookings/${bookingId}`), undefined); assert.equal(await read(`bookings/${h}-past`), undefined);
    assert.equal(await read(`dogs/${o}/reminders/booking_${bookingId}`), undefined); assert.ok(await read(`dogs/${o}`), 'the dog itself stays');
    assert.deepEqual(titles(x.m), ['Mochi’s booking was cancelled']);      // only the one still ahead
  });
  test('deleting a manager suspends the business, cancels open requests and tells those owners', async () => {
    const { x, o, bookingId } = await requested('Dana'); const kept = await ask(await owner(), x, { localTime: '11:30', teamMemberId: who(x, 'Luis') }); await act(x.m, kept.bookingId, 'confirm');
    pushes.length = 0; const report = await wipe(x.m); const b = await read(`businesses/${x.id}`);
    assert.equal(report.businessesSuspended, 1); assert.equal(b.status, 'suspended'); assert.equal(await read(`businessManagers/${x.m}`), undefined); assert.equal(await read(`businesses/${x.id}/private/signup`), undefined);
    assert.equal((await read(`spots/${x.b.spotId}`)).businessId, null); assert.equal((await read(`bookings/${bookingId}`)).status, 'cancelled');
    assert.equal((await read(`bookings/${kept.bookingId}`)).status, 'confirmed'); assert.deepEqual(pushes.map((p) => p.uid), [o]);
    assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings[0].businessListed, false);
    assert.equal(await read(`businesses/${x.id}/private/diary`), undefined);
    assert.deepEqual([b.phone, b.addressLine, b.about, b.team], ['', '', '', []]);
    assert.equal((await read(`bookings/${kept.bookingId}`)).businessPhone, '555-0100', 'owners keep the number');
  });
  test('a listing nobody approved is sent back, so it can never be published', async () => {
    const f = await founder(); const { m, id } = await newBusiness();
    assert.equal((await wipe(m, { dryRun: true })).businessesSuspended, 0); assert.equal((await read(`businesses/${id}`)).status, 'pending');
    assert.equal((await wipe(m)).businessesSuspended, 0);
    assert.equal((await read(`businesses/${id}`)).status, 'rejected'); assert.equal(await read(`businesses/${id}/private/signup`), undefined);
    await refuses(approve(f, id), 'failed-precondition'); assert.equal((await read(`businesses/${id}`)).phone, '');
  });
  test('a listing already suspended still has its waiting requests cancelled', async () => {
    const { x, o, bookingId } = await requested('Dana'); await seed(`businesses/${x.id}`, { ...(await read(`businesses/${x.id}`)), status: 'suspended' });
    pushes.length = 0; assert.equal((await wipe(x.m)).businessesSuspended, 0);
    assert.equal((await read(`bookings/${bookingId}`)).status, 'cancelled'); assert.deepEqual(titles(o), ['Your booking request was cancelled']);
  });
  test('approve and restore refuse a listing no account manages', async () => {
    const x = await live(); await suspend(x); const p = await newBusiness();
    for (const m of [x.m, p.m]) await serverDb.doc(`businessManagers/${m}`).delete();
    const none = 'No account manages this business, so it can’t be listed.';
    await refuses(restore(x), 'failed-precondition', none); await refuses(approve(x.f, p.id), 'failed-precondition', none);
    assert.equal((await read(`businesses/${x.id}`)).status, 'suspended'); assert.equal((await read(`businesses/${p.id}`)).status, 'pending');
  });
  test('a restore landing while the manager is being deleted does not leave the listing live', async () => {
    const x = await live(); const path = `businessManagers/${x.m}`; let restored;
    assert.equal((await wipe(x.m, { dryRun: true })).businessesSuspended, 1); assert.equal((await read(`businesses/${x.id}`)).status, 'live');
    const db = new Proxy(serverDb, { get: (t, p) => {
      if (p !== 'doc') return typeof t[p] === 'function' ? t[p].bind(t) : t[p];
      return (at) => (at !== path ? t.doc(at) : { get: () => t.doc(at).get(), delete: async () => { restored = await restore(x); return t.doc(at).delete(); } });
    } });
    assert.equal((await wipe(x.m, {}, db)).businessesSuspended, 1);
    assert.equal(restored?.status, 'live', 'the restore got in while the pointer was still there');
    assert.equal((await read(`businesses/${x.id}`)).status, 'suspended'); assert.equal((await read(`spots/${x.b.spotId}`)).businessId, null);
  });
  test('deleting a founder removes the founder record', async () => { const f = await founder(); await wipe(f); assert.equal(await read(`admins/${f}`), undefined); });
});
