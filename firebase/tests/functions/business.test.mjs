// Callable tests for firebase/functions/src/business.ts. Needs the auth and
// firestore emulators (project demo-godoggydate) and a built firebase/functions.
// The callables run in this process with a fake Apple, a fake clock and recorded
// pushes. Fresh random ids per test; never cleared.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp } from 'firebase/app';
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
const server = { ...makeBusinessFunctions({ ...shared, verifyPlace, linkSpot: spotFns.linkBusinessSpot, managerEmail: async (uid) => `${uid}@example.com` }) };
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
