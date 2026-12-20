// Callable test for createPackGroup. Needs the auth, firestore and functions
// emulators (project demo-godoggydate) and a built firebase/functions.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const admin = fromFunctions('firebase-admin');
const server = admin.initializeApp({ projectId: 'demo-godoggydate' }, 'packGroups');
const db = server.firestore();
const client = initializeApp({ projectId: 'demo-godoggydate', apiKey: 'demo-key' }, 'packGroups');
const auth = getAuth(client);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const functions = getFunctions(client, 'us-central1');
connectFunctionsEmulator(functions, '127.0.0.1', 5001);

after(() => Promise.all([deleteApp(client), server.delete()]));

test('a group sent without a format (as both apps do) is a pack walk, or a small-dog social', async () => {
  const { user } = await createUserWithEmailAndPassword(auth, `${randomUUID()}@example.com`, 'emulator-only-pass');
  await db.doc(`dogs/${user.uid}`).set({ name: 'Mochi', city: 'Austin', state: 'TX' });
  const firstLocalDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const create = async (smallDogsOnly) => {
    const { data } = await httpsCallable(functions, 'createPackGroup')({
      name: 'Sunday walkers', tags: [], smallDogsOnly, frequency: 'weekly', firstLocalDate, localTime: '09:00',
      timeZone: 'UTC', durationMinutes: 60, placeName: 'Zilker Park', note: '', capacity: 8, acceptedRules: true,
    });
    return (await db.doc(`packGroups/${data.groupId}`).get()).data().format;
  };
  assert.equal(await create(false), 'pack-walk');
  assert.equal(await create(true), 'small-dog');
});

test('a member the host removed from a group cannot rejoin through one of its meetups', async () => {
  const pass = 'emulator-only-pass';
  const hostEmail = `${randomUUID()}@example.com`;
  const guestEmail = `${randomUUID()}@example.com`;
  const { user: host } = await createUserWithEmailAndPassword(auth, hostEmail, pass);
  await db.doc(`dogs/${host.uid}`).set({ name: 'Mochi', city: 'Austin', state: 'TX' });
  const firstLocalDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const { data: group } = await httpsCallable(functions, 'createPackGroup')({
    name: 'Sunday walkers', tags: [], smallDogsOnly: false, frequency: 'weekly', firstLocalDate, localTime: '09:00',
    timeZone: 'UTC', durationMinutes: 60, placeName: 'Zilker Park', note: '', capacity: 8, acceptedRules: true,
  });

  const { user: guest } = await createUserWithEmailAndPassword(auth, guestEmail, pass);
  await db.doc(`dogs/${guest.uid}`).set({ name: 'Pepper', city: 'Austin', state: 'TX' });
  const rsvp = () => httpsCallable(functions, 'rsvpPackDay')({ eventId: group.eventId, action: 'join', acceptedRules: true });
  await rsvp();

  await signInWithEmailAndPassword(auth, hostEmail, pass);
  await httpsCallable(functions, 'removePackGroupMember')({ groupId: group.groupId, uid: guest.uid });

  await signInWithEmailAndPassword(auth, guestEmail, pass);
  await assert.rejects(rsvp, (error) => error.code === 'functions/permission-denied');
  const attendees = (await db.doc(`packDays/${group.eventId}`).get()).data().attendeeUids;
  assert.ok(!attendees.includes(guest.uid));
});
