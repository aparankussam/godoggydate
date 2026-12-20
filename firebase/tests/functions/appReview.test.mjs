// The App Review demo world (shared/appReview.ts) never takes a Founding spot.
// Needs the auth, firestore and functions emulators (project demo-godoggydate)
// and a built firebase/functions, like the other files here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const projectId = 'demo-godoggydate';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const admin = fromFunctions('firebase-admin');
const app = admin.initializeApp({ projectId }, `appReview-${randomUUID()}`);
const db = app.firestore();
after(() => app.delete());

const photo = (uid, n) =>
  `http://127.0.0.1:9199/v0/b/${projectId}.appspot.com/o/${encodeURIComponent(`dogs/${uid}/${uid}/photos/${n}.jpg`)}?alt=media&token=t`;
const finishedDog = (uid) => ({
  name: 'Pretzel', breed: 'Beagle', age: 'adult', sex: 'M', size: 'M', energyLevel: 3,
  temperament: ['Friendly 😊'], playStyles: [], city: 'Barkhaven', state: 'NV',
  photos: [1, 2, 3].map((n) => photo(uid, n)), ownerId: uid,
});

async function numberOf(uid, waitMs) {
  const end = Date.now() + waitMs;
  for (;;) {
    const n = (await db.doc(`dogs/${uid}`).get()).get('foundingPackNumber');
    if (typeof n === 'number' || Date.now() > end) return n ?? null;
    await new Promise((r) => setTimeout(r, 250));
  }
}

test('a finished demo dog gets no Founding number; the same profile on a real account does', async () => {
  const demo = `appreview_dog_${randomUUID().slice(0, 8)}`;
  const real = `real_${randomUUID().slice(0, 8)}`;
  for (const uid of [demo, real]) await app.auth().createUser({ uid });
  const before = (await db.doc('counters/foundingPack').get()).get('count') ?? 0;
  assert.ok(before < 50, 'the free spots in this emulator are used up; restart it');

  await db.doc(`dogs/${demo}`).set(finishedDog(demo));
  await db.doc(`dogs/${real}`).set(finishedDog(real));

  assert.equal(typeof (await numberOf(real, 10_000)), 'number', 'the control dog should be numbered');
  assert.equal(await numberOf(demo, 2_000), null);
  assert.equal((await db.doc(`dogs/${demo}`).get()).exists, true, 'the demo dog must not be removed as an orphan');
});

test('the demo world and real members cannot join each other\'s Pack Days or groups', async () => {
  const { initializeApp: initClient, deleteApp } = await import('firebase/app');
  const { getAuth, connectAuthEmulator, signInWithCustomToken } = await import('firebase/auth');
  const { getFunctions, connectFunctionsEmulator, httpsCallable } = await import('firebase/functions');
  const client = initClient({ projectId, apiKey: 'demo-key' }, `appReview-client-${randomUUID()}`);
  const auth = getAuth(client);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const functions = getFunctions(client, 'us-central1');
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  try {
    const demo = `appreview_dog_${randomUUID().slice(0, 8)}`;
    const real = `real_${randomUUID().slice(0, 8)}`;
    const startsAtMs = Date.now() + 2 * 86_400_000;
    const event = (hostUid) => ({
      hostUid, hostDogName: 'Host', title: 'Walk', format: 'pack-walk', startsAtMs, durationMinutes: 60,
      localDate: '2030-01-01', localTime: '10:00', placeName: 'Park', city: 'Barkhaven', state: 'NV', note: '',
      capacity: 12, attendeeUids: [hostUid], foundingUids: [], status: 'open', official: false,
      foundingHost: false, reminderSent: false, createdAtMs: Date.now(),
    });
    const group = (hostUid) => ({ hostUid, name: 'Walkers', city: 'Barkhaven', state: 'NV', status: 'active', memberUids: [hostUid] });
    for (const uid of [demo, real]) {
      await app.auth().createUser({ uid });
      await db.doc(`dogs/${uid}`).set({ name: 'Pretzel', size: 'M', city: 'Barkhaven', state: 'NV' });
      await db.doc(`packDays/ev_${uid}`).set(event(uid));
      await db.doc(`packGroups/gr_${uid}`).set(group(uid));
    }
    const refused = (promise) => assert.rejects(promise, (e) => e.code === 'functions/not-found');
    const rsvp = (host) => httpsCallable(functions, 'rsvpPackDay')({ eventId: `ev_${host}`, action: 'join', acceptedRules: true });
    const join = (host) => httpsCallable(functions, 'joinPackGroup')({ groupId: `gr_${host}` });

    const guestDemo = `appreview_guest_${randomUUID().slice(0, 8)}`;
    const guestReal = `real_guest_${randomUUID().slice(0, 8)}`;
    for (const uid of [guestDemo, guestReal]) {
      await app.auth().createUser({ uid });
      await db.doc(`dogs/${uid}`).set({ name: 'Guest', size: 'M', city: 'Barkhaven', state: 'NV' });
    }

    await signInWithCustomToken(auth, await app.auth().createCustomToken(guestReal));
    await refused(rsvp(demo));
    await refused(join(demo));
    await rsvp(real); // control: same-world joins still work
    await join(real);

    await signInWithCustomToken(auth, await app.auth().createCustomToken(guestDemo));
    await refused(rsvp(real));
    await refused(join(real));
    await rsvp(demo);
    await join(demo);
  } finally {
    await deleteApp(client);
  }
});

async function notifiedCount(alertId, waitMs = 15_000) {
  const end = Date.now() + waitMs;
  for (;;) {
    const d = (await db.doc(`lostAlerts/${alertId}`).get()).data() ?? {};
    if (typeof d.notifiedRest === 'number' || Date.now() > end) return (d.notifiedFirst ?? NaN) + (d.notifiedRest ?? NaN);
    await new Promise((r) => setTimeout(r, 250));
  }
}

test('a lost alert pinned by distance never reaches the other world', async () => {
  const tag = randomUUID().slice(0, 8);
  const demoOwner = `appreview_lost_${tag}`;
  const realOwner = `real_lost_${tag}`;
  const realNear = `real_near_${tag}`;
  const lat = 30.2711, lng = -97.7437;
  for (const uid of [demoOwner, realOwner, realNear]) await app.auth().createUser({ uid });
  // A town of its own: demo members in Barkhaven from other tests would rightly be told.
  await db.doc(`dogs/${demoOwner}`).set({ name: 'Pretzel', city: `Demo${tag}`, state: 'NV', lat: 39.55, lng: -116.75 });
  await db.doc(`dogs/${realOwner}`).set({ name: 'Rex', city: `Town${tag}`, state: 'TX', lat, lng });
  await db.doc(`dogs/${realNear}`).set({ name: 'Ziggy', city: `Other${tag}`, state: 'TX', lat, lng });
  const alert = (ownerId) => ({ ownerId, status: 'active', lostLat: lat, lostLng: lng, createdAt: new Date() });

  await db.doc(`lostAlerts/demo_${tag}`).set(alert(demoOwner));
  assert.equal(await notifiedCount(`demo_${tag}`), 0, 'the reviewer\'s alert must push to no real member near the pin');

  await db.doc(`lostAlerts/real_${tag}`).set(alert(realOwner));
  assert.ok((await notifiedCount(`real_${tag}`)) >= 1, 'control: a real alert still reaches the real member near the pin');
});
