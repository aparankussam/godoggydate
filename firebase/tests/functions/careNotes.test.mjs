// Account deletion takes the private care notes with it. Calls the built
// deleteUserData directly, so it needs only the firestore emulator (project
// demo-godoggydate) and a built firebase/functions.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const admin = fromFunctions('firebase-admin');
const app = admin.initializeApp({ projectId: 'demo-godoggydate' }, 'careNotes');
const db = app.firestore();
const { deleteUserData } = fromFunctions('./lib/accountCleanup.js');

after(() => app.delete());

test('deleting an account deletes its care notes, and a dry run does not', async () => {
  const uid = randomUUID();
  const sheet = db.doc(`dogs/${uid}/careNotes/sheet`);
  // Numbered, so onDogProfileFounding leaves it be: a dog with no sign-in account is deleted as an orphan, which raced this test.
  await db.doc(`dogs/${uid}`).set({ name: 'Mochi', foundingPackNumber: 1 });
  await sheet.set({ vet: 'Dr. K, 555-0100' });
  const deps = { db, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {} };
  await deleteUserData(deps, uid, { dryRun: true });
  assert.equal((await sheet.get()).exists, true);
  await deleteUserData(deps, uid);
  assert.equal((await sheet.get()).exists, false);
});
