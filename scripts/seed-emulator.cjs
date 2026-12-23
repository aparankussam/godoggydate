#!/usr/bin/env node
// scripts/seed-emulator.cjs
// Seeds the LOCAL Firebase emulators with three test members in Austin, TX, so
// both apps can be tested end to end without touching real data. See
// TESTING-LOCAL.md ("Two test members against the emulators").
//
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//   FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=demo-godoggydate \
//     node scripts/seed-emulator.cjs
//
// Sniff Spots gets made-up businesses (firebase/functions/src/emulatorApple.ts)
// with votes, howls, replies and upvotes. Without an Apple key the Functions
// emulator answers their names; on the web without NEXT_PUBLIC_MAPKIT_TOKEN,
// suggest one by typing its name, e.g. "FAKE Test Vet Unsuggested".
//
// It WIPES the emulators' Auth accounts and Firestore documents first, so every
// run starts from the same state. SEED_MANY_WALKS=1 adds walks until Austin has
// 35, more than one page, for checking the Walkies tab counts. It refuses to run unless all three emulator
// hosts are set and the project is demo-godoggydate (a "demo-" project can't
// reach real Google services) and every host is loopback, so it can never write
// to the live project.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PROJECT_ID = 'demo-godoggydate';
const BUCKET = `${PROJECT_ID}.appspot.com`;
const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || PROJECT_ID;
const { FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST, FIREBASE_STORAGE_EMULATOR_HOST } = process.env;

const isLoopback = (host) => /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host || '');
if (![FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST, FIREBASE_STORAGE_EMULATOR_HOST].every(isLoopback) || projectId !== PROJECT_ID) {
  console.error(
    `Refusing to seed: set FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST and FIREBASE_STORAGE_EMULATOR_HOST to loopback host:port, and use project ${PROJECT_ID} (got "${projectId}").`,
  );
  process.exit(1);
}
process.env.GCLOUD_PROJECT = PROJECT_ID; // so firebase-admin never picks up another project

const admin = require('firebase-admin');
// The server's own copies of the shared rules (built by `cd firebase/functions && npm run build`).
const { postExpiresAtMs, localDateOf } = require('../firebase/functions/lib/cityFeedRules.js');
const { placeCityKey, placeIdFor } = require('../firebase/functions/lib/placeKeys.js');
const { FAKE_BUSINESSES } = require('../firebase/functions/lib/emulatorApple.js');
const { hasWords, spotVoteId, tally } = require('../firebase/functions/lib/spotRules.js');

admin.initializeApp({ projectId: PROJECT_ID, storageBucket: BUCKET });
const db = admin.firestore();
const { Timestamp } = admin.firestore;

// Test-only passwords. They exist only here and in the Auth emulator.
const MEMBERS = [
  { uid: 'test_maple', email: 'maple@example.com', password: 'maple-emulator-pass', name: 'Maple', breed: 'Golden Retriever', sex: 'F', size: 'L', age: 'adult', energyLevel: 70, lat: 30.2672, lng: -97.7431, zip: '78701' },
  { uid: 'test_biscuit', email: 'biscuit@example.com', password: 'biscuit-emulator-pass', name: 'Biscuit', breed: 'Corgi', sex: 'M', size: 'M', age: 'puppy', energyLevel: 80, lat: 30.2849, lng: -97.7341, zip: '78705' },
  { uid: 'test_pepper', email: 'pepper@example.com', password: 'pepper-emulator-pass', name: 'Pepper', breed: 'Mini Schnauzer', sex: 'F', size: 'S', age: 'senior', energyLevel: 40, lat: 30.2500, lng: -97.7500, zip: '78704' },
];
const CITY = 'Austin';
const STATE = 'TX';
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const TERMS_VERSION = '2026-11'; // mobile/lib/account.ts and web/components/AuthModal.tsx
// Signed in but no dog yet: for the finish-your-profile gates.
const NEWBIE = { uid: 'test_newbie', email: 'newbie@example.com', password: 'newbie-emulator-pass' };

// Walks start at a fixed hour today (or tomorrow if that hour has passed) and the day after.
function walkStart(now, daysAhead, hour) {
  const d = new Date(now);
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= now + 2 * HOUR_MS) d.setDate(d.getDate() + 1);
  const startsAtMs = d.getTime();
  return { startsAtMs, localDate: localDateOf(startsAtMs), localTime: `${String(hour).padStart(2, '0')}:00` };
}

// [template, author, text, place, extra fields]. At most 3 counted posts each (maxLivePerAuthor).
const POSTS = (now) => [
  ['ask', 'test_biscuit', 'Any vets nearby open on Sundays?', ''],
  // Place requests from older builds (askPlaceRec); new builds hide them.
  ['recommend', 'test_maple', 'Looking for a good groomer in Austin — anyone have a rec?', '', { category: 'groomer', fromAsk: true }],
  ['recommend', 'test_biscuit', 'Looking for a good park in Austin — anyone have a rec? Somewhere with water.', '', { category: 'park', fromAsk: true }],
  ['free_lend', 'test_maple', 'Spare crate, medium size, free to a good home.', ''],
  ['free_lend', 'test_pepper', 'Lending a dog stroller for older pups.', ''],
  ['walk_buddy', 'test_biscuit', 'Morning loop, all paces welcome.', 'Lady Bird Lake', walkStart(now, 1, 7)],
  ['walk_buddy', 'test_maple', 'Evening sniff walk, slow pace.', 'Zilker Park', walkStart(now, 0, 19)],
  ['found_dog', 'test_pepper', 'Small brown terrier, red collar, no tag. Safe with me.', 'East 6th St'],
  ['heads_up', 'test_maple', 'Coyote spotted at dusk near the creek.', 'Barton Creek'],
  ['sitter_swap', 'test_pepper', 'Need a sitter for Pepper next weekend, happy to swap.', '', { swap: 'need' }],
  ['sitter_swap', 'test_biscuit', 'Can watch a small dog on weekday evenings.', '', { swap: 'offer' }],
];

// More walks than one page holds (POSTS_PAGE_SIZE). Their author has no account,
// so the test members stay under maxLivePerAuthor.
const MANY_WALKS = (now, already) => Array.from({ length: 35 - already }, (_, i) => [
  'walk_buddy', 'test_walker', `Seeded walk ${i + 1}`, 'Zilker Park', walkStart(now, i % 5, 8 + (i % 12)),
]);

// [owner, category, name]: Zilker Park has 3 owners (a count); the others are New spots.
const PLACE_TAGS = [
  ['test_maple', 'park', 'Zilker Park'], ['test_biscuit', 'park', 'Zilker Park'], ['test_pepper', 'park', 'Zilker Park'],
  ['test_maple', 'park', 'Red Bud Isle'],
  ['test_biscuit', 'groomer', 'Wag Wash South Lamar'],
  ['test_pepper', 'vet', 'Barton Vet Clinic'],
];

// [fake business, votes]; a vote is [member, wag|growl, howl, extra]. Six vets, so
// the poll has a "See all"; the "Unsuggested" fakes are left for suggesting.
const SPOT_VOTES = [
  ['FAKE Test Vet One', [
    ['test_biscuit', 'wag', 'Very patient with a wiggly puppy.', { repliers: [['test_pepper', 'Same for our senior girl.']], upvoters: ['test_pepper', 'test_maple'] }],
    ['test_pepper', 'wag', 'Short waits.', { edit: 'Waited an hour this time.' }],
  ]],
  ['FAKE Test Vet Two', [['test_biscuit', 'wag', 'Open on Sundays.'], ['test_pepper', 'growl', 'Pricey for a nail trim.']]],
  ['FAKE Test Vet Three', [['test_pepper', 'wag', '']]],
  ['FAKE Test Vet Four', [['test_biscuit', 'growl', 'Hard to get an appointment.']]],
  ['FAKE Test Vet Five', [['test_maple', 'wag', 'Gentle with nervous dogs.']]],
  ['FAKE Test Vet Six', []],
  ['FAKE Test Groomer', [['test_maple', 'wag', 'Great bath, no fuss.'], ['test_biscuit', 'wag', '']]],
  ['FAKE Test Park', [['test_pepper', 'wag', 'Shady paths and water bowls.']]],
  ['FAKE Test Trainer', [['test_biscuit', 'growl', 'Class was too crowded.']]],
];

/** Spots, aliases, votes, replies and upvotes shaped as the callables in functions/src/spots.ts write them. */
function seedSpots(batch, cityKey, photosByUid, dogName, now) {
  const voter = (uid) => ({ uid, dogName: dogName(uid), photoUrl: photosByUid[uid][0] });
  SPOT_VOTES.forEach(([name, votes], i) => {
    const { category, ids } = FAKE_BUSINESSES.find((b) => b.name === name);
    const spotId = `seed_spot_${String(i + 1).padStart(2, '0')}`;
    const createdAtMs = now - (SPOT_VOTES.length - i) * DAY_MS;
    let totals = { wags: 0, growls: 0, score: 0 };
    votes.forEach(([uid, vote, howl, { edit, repliers = [], upvoters = [] } = {}], j) => {
      totals = tally(totals, null, vote);
      const ref = db.doc(`spotVotes/${spotVoteId(uid, spotId)}`);
      const atMs = createdAtMs + (j + 1) * HOUR_MS;
      batch.set(ref, {
        ...voter(uid), spotId, vote, howl, edits: edit ? [{ text: edit, vote, atMs: atMs + HOUR_MS }] : [],
        upvotes: upvoters.length, replyCount: repliers.length, createdAtMs: atMs,
      });
      repliers.forEach(([by, text], k) => batch.set(ref.collection('replies').doc(`seed_reply_${k + 1}`), { ...voter(by), text, createdAtMs: atMs + HOUR_MS }));
      upvoters.forEach((by) => batch.set(ref.collection('upvotes').doc(by), { uid: by, createdAtMs: atMs }));
    });
    batch.set(db.doc(`spots/${spotId}`), { id: spotId, category, placeIds: ids, cityKeys: [cityKey], ...totals,
      howls: votes.filter(([, , howl, more]) => hasWords({ howl, edits: more?.edit ? [more.edit] : [] })).length, createdAtMs,
    });
    ids.forEach((id) => batch.set(db.doc(`spotAliases/${category}__${encodeURIComponent(id)}`), { spotId }));
  });
}

function emulatorUrl(host, pathname) {
  return `http://${host}${pathname}`;
}

async function wipe() {
  const fsRes = await fetch(emulatorUrl(FIRESTORE_EMULATOR_HOST, `/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`), { method: 'DELETE' });
  const authRes = await fetch(emulatorUrl(FIREBASE_AUTH_EMULATOR_HOST, `/emulator/v1/projects/${PROJECT_ID}/accounts`), { method: 'DELETE' });
  if (!fsRes.ok || !authRes.ok) throw new Error(`Could not reset the emulators (firestore ${fsRes.status}, auth ${authRes.status})`);
}

/** Three photos per dog in the Storage emulator, with download tokens like getDownloadURL makes. */
async function uploadPhotos(uid) {
  const image = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'images', 'kaju-profile.jpg'));
  const bucket = admin.storage().bucket();
  const urls = [];
  for (let i = 1; i <= 3; i++) {
    const object = `dogs/${uid}/photos/seed_${i}.jpg`;
    const token = crypto.randomUUID();
    await bucket.file(object).save(image, { contentType: 'image/jpeg', metadata: { metadata: { firebaseStorageDownloadTokens: token } } });
    urls.push(emulatorUrl(FIREBASE_STORAGE_EMULATOR_HOST, `/v0/b/${BUCKET}/o/${encodeURIComponent(object)}?alt=media&token=${token}`));
  }
  return urls;
}

async function seedMember(m, now) {
  // importUsers is the only way to set creationTime: accounts must be older than
  // 3 days to post (CITY_FEED_LIMITS.minAccountAgeDays).
  const created = new Date(now - 10 * DAY_MS).toUTCString();
  const result = await admin.auth().importUsers([{
    uid: m.uid, email: m.email, emailVerified: true, displayName: `${m.name}'s human`,
    metadata: { creationTime: created, lastSignInTime: created },
  }]);
  if (result.failureCount) throw result.errors[0].error;
  await admin.auth().updateUser(m.uid, { password: m.password });
  // A fake Google login too: storage.rules let only Google/Apple sign-ins upload
  // post photos, and the emulator's Google sign-in page offers this account.
  await admin.auth().updateUser(m.uid, { providerToLink: { providerId: 'google.com', uid: `google_${m.uid}`, email: m.email, displayName: `${m.name}'s human` } });

  const photos = await uploadPhotos(m.uid);
  const round = (v) => Math.round(v * 100) / 100;
  await db.doc(`dogs/${m.uid}`).set({
    name: m.name, breed: m.breed, sex: m.sex, size: m.size, age: m.age, energyLevel: m.energyLevel,
    fixed: true, purebred: false, vaccinated: true, mode: 'playdate',
    photos, temperament: ['Friendly 😊'], playStyles: ['explorer 👃'],
    goodWith: ['all dogs'], notGoodWith: [], boundaries: [], allergies: [], specialNeeds: [], behaviorFlags: [],
    bio: `${m.name} is a test dog for the local emulators.`,
    location: `${CITY}, ${STATE}`, city: CITY, state: STATE, lat: round(m.lat), lng: round(m.lng),
    ownerId: m.uid, createdAt: now - 10 * DAY_MS, updatedAt: now,
  });
  await db.doc(`users/${m.uid}/private/dogProfile`).set({
    location: `${CITY}, ${STATE}`, city: CITY, state: STATE, zip: m.zip, lat: m.lat, lng: m.lng,
  });
  await db.doc(`users/${m.uid}`).set({
    termsAcceptedAt: Timestamp.fromMillis(now - 10 * DAY_MS), termsVersion: TERMS_VERSION, ageConfirmed18: true,
  }, { merge: true });
  return photos;
}

async function main() {
  const now = Date.now();
  await wipe();
  const photosByUid = {};
  for (const m of MEMBERS) photosByUid[m.uid] = await seedMember(m, now);
  const dogName = (uid) => MEMBERS.find((m) => m.uid === uid)?.name ?? 'Walker';

  const created = new Date(now - 10 * DAY_MS).toUTCString();
  const newbie = await admin.auth().importUsers([{
    uid: NEWBIE.uid, email: NEWBIE.email, emailVerified: true, metadata: { creationTime: created, lastSignInTime: created },
  }]);
  if (newbie.failureCount) throw newbie.errors[0].error;
  await admin.auth().updateUser(NEWBIE.uid, { password: NEWBIE.password });
  // The same fake Google login the members get: firestore.rules let only a
  // Google or Apple sign-in create a dog, which is this account's whole job.
  await admin.auth().updateUser(NEWBIE.uid, { providerToLink: { providerId: 'google.com', uid: `google_${NEWBIE.uid}`, email: NEWBIE.email, displayName: 'Newbie human' } });

  const batch = db.batch();
  batch.set(db.doc(`users/${NEWBIE.uid}`), { termsAcceptedAt: Timestamp.fromMillis(now - 10 * DAY_MS), termsVersion: TERMS_VERSION, ageConfirmed18: true });
  const posts = POSTS(now);
  if (process.env.SEED_MANY_WALKS === '1') posts.push(...MANY_WALKS(now, posts.filter(([template]) => template === 'walk_buddy').length));
  posts.forEach(([template, uid, text, place, extra = {}], i) => {
    const createdAtMs = now - (i + 1) * HOUR_MS;
    batch.set(db.doc(`cityPosts/seed_${String(i + 1).padStart(2, '0')}_${template}`), {
      authorUid: uid, authorDogName: dogName(uid), city: CITY, state: STATE, template, text, place, ...extra,
      claimed: false, createdAtMs, activityAtMs: createdAtMs, expiresAtMs: postExpiresAtMs(template, createdAtMs, extra.startsAtMs),
    });
  });
  // Tags as tagPlace writes them (with shareNew, as stage 5 builds send); the
  // functions emulator's onPlaceTagWritten then builds places/ and newSpots/.
  const cityKey = placeCityKey(CITY, STATE);
  PLACE_TAGS.forEach(([uid, category, name], i) => {
    const placeId = placeIdFor(cityKey, category, name);
    batch.set(db.doc(`placeTags/${uid}__${placeId}`), {
      ownerId: uid, placeId, category, name, city: CITY, state: STATE, cityKey, shareNew: true, createdAtMs: now - i * HOUR_MS,
    });
  });

  seedSpots(batch, cityKey, photosByUid, dogName, now);

  // A Pack Day tomorrow at 9:00, hosted by Maple; Biscuit is going.
  const start = new Date(now + DAY_MS);
  start.setHours(9, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  batch.set(db.doc('packDays/seed_packday'), {
    hostUid: 'test_maple', hostDogName: 'Maple', title: 'Morning Pack Walk', format: 'pack-walk',
    startsAtMs: start.getTime(), durationMinutes: 60,
    localDate: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`, localTime: '09:00',
    placeName: 'Zilker Park', city: CITY, state: STATE, note: 'Meet by the big oak.', capacity: 12,
    attendeeUids: ['test_maple', 'test_biscuit'], status: 'open', official: false,
  });
  await batch.commit();

  // Pepper's lost alert (same fields the app writes; onLostAlertCreated fills in the rest).
  const alertRef = db.collection('lostAlerts').doc('seedLostPepper');
  await db.batch()
    .set(alertRef, {
      ownerId: 'test_pepper', dogId: 'test_pepper', dogName: 'Pepper', breed: 'Mini Schnauzer', size: 'S',
      markings: 'Grey beard, blue harness', photoUrl: photosByUid.test_pepper[0], microchipped: true, medicines: [],
      lastSeen: 'Near South Congress', city: CITY, state: STATE, status: 'active', createdAt: Timestamp.now(),
    })
    .set(db.doc('lostActive/test_pepper'), { alertId: alertRef.id })
    .commit();

  console.log(`Seeded ${MEMBERS.length} members (+ ${NEWBIE.email} with no dog), ${posts.length} cityPosts, ${PLACE_TAGS.length} place tags, ${SPOT_VOTES.length} Sniff Spots, 1 Pack Day and 1 lost alert in ${CITY}, ${STATE}.`);
  for (const m of [...MEMBERS, NEWBIE]) console.log(`  ${m.email} / ${m.password}`);
}

main().then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
