// Tests for ../../firestore.rules, run against an already running Firestore
// emulator under a throwaway project id (demo-rules-test), so no app data is
// touched. See README.md in this folder.
//
//   cd firebase/tests && npm ci && npm test
//
// The emulator is found through FIRESTORE_EMULATOR_HOST (default 127.0.0.1:8080).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, deleteField, setLogLevel, writeBatch, serverTimestamp, query, where, collectionGroup, orderBy, limit, getCountFromServer } from 'firebase/firestore';

setLogLevel('error');

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
const rules = readFileSync(process.env.FIRESTORE_RULES_PATH || new URL('../../firestore.rules', import.meta.url), 'utf8');

let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-rules-test',
    firestore: { rules, host, port: Number(port) },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

// ── Who is calling ────────────────────────────────────────────────────────────
const as = (uid, provider) =>
  testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: provider, identities: {} } }).firestore();
const google = (uid) => as(uid, 'google.com');
const apple = (uid) => as(uid, 'apple.com');
const guest = (uid) => as(uid, 'anonymous');
const password = (uid) => as(uid, 'password');
const custom = (uid) => as(uid, 'custom'); // a server-minted custom token (App Review demo)
const signedOut = () => testEnv.unauthenticatedContext().firestore();

/** Seed documents with the rules switched off. */
async function seed(write) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => write(ctx.firestore()));
}

const PHOTO = 'https://firebasestorage.googleapis.com/v0/b/b.appspot.com/o/dogs%2Fu%2Fu%2Fphotos%2F1_a.jpg?alt=media&token=t';

/** A dog as the web and iPhone forms save it (real onboarding output, nulls included). */
function dogDoc(uid, overrides = {}) {
  return {
    name: 'Waffles',
    breed: 'Corgi Mix',
    age: 'adult',
    sex: 'F',
    size: 'S',
    energyLevel: 60,
    temperament: ['Playful 🎮'],
    playStyles: ['wrestling 🤼'],
    notGoodWith: [],
    behaviorFlags: [],
    photos: [PHOTO, PHOTO, PHOTO],
    prompts: [{ prompt: "My dog's personality in 3 words:", answer: 'Professional sock thief.' }],
    city: 'Ann Arbor',
    state: 'MI',
    location: 'Ann Arbor, MI',
    lat: 42.28,
    lng: -83.74,
    vaccinated: true,
    rabiesExpiry: null,
    adoptionDate: null,
    birthYear: null,
    birthMonth: null,
    birthDay: null,
    coverPhotoIndex: null,
    coverFocusX: null,
    coverFocusY: null,
    ownerId: uid,
    createdAt: 1795273613005,
    updatedAt: 1795273613267,
    ...overrides,
  };
}

const text = (n) => 'x'.repeat(n);

/** The largest profile the rules accept: every field they check, each at its cap. */
function largestDog(uid, place = {}) {
  const chips = () => Array(12).fill(text(60));
  return dogDoc(uid, {
    name: text(60), breed: text(80), bio: text(1000), healthNotes: text(1000), age: text(20), sex: text(20), size: text(20),
    rabiesExpiry: '2027-06-01', adoptionDate: '2021-08-01', bestFriendMatchId: text(200), vaccinated: false, publicPage: true, memorialSince: '2026-01-01',
    energyLevel: 90, birthYear: 2021, birthMonth: 5, birthDay: 14, coverPhotoIndex: 2, coverFocusX: 40, coverFocusY: 60,
    temperament: chips(), playStyles: chips(), notGoodWith: chips(), behaviorFlags: chips(),
    goodWith: chips(), boundaries: chips(), allergies: chips(), specialNeeds: chips(),
    photos: Array(6).fill(PHOTO), prompts: Array(6).fill({ prompt: text(200), answer: text(300) }),
    ...place,
  });
}

// ── dogs: who may create one ──────────────────────────────────────────────────
describe('dogs/{uid} create', () => {
  it('an anonymous guest cannot create a dog, not even a hollow one', async () => {
    await assertFails(setDoc(doc(guest('g1'), 'dogs/g1'), { name: 'x' }));
    await assertFails(setDoc(doc(guest('g1'), 'dogs/g1'), dogDoc('g1')));
  });

  it('a Google account can create its own complete dog', async () => {
    await assertSucceeds(setDoc(doc(google('u1'), 'dogs/u1'), dogDoc('u1')));
  });

  it('an Apple account can create its own dog', async () => {
    await assertSucceeds(setDoc(doc(apple('u2'), 'dogs/u2'), dogDoc('u2')));
  });

  it('other sign-in providers (password, custom) cannot', async () => {
    await assertFails(setDoc(doc(password('u3'), 'dogs/u3'), dogDoc('u3')));
    await assertFails(setDoc(doc(as('u4', 'custom'), 'dogs/u4'), dogDoc('u4')));
  });

  it('nobody signed out can', async () => {
    await assertFails(setDoc(doc(signedOut(), 'dogs/u5'), dogDoc('u5')));
  });

  it("an account can only create the dog with its own id", async () => {
    await assertFails(setDoc(doc(google('u1'), 'dogs/someone-else'), dogDoc('u1')));
  });

  it('a hollow doc is allowed by the rules (the Founding number is what needs a finished profile)', async () => {
    await assertSucceeds(setDoc(doc(google('u6'), 'dogs/u6'), { name: 'x' }));
  });

  it('server-only fields cannot be set at creation', async () => {
    for (const field of [
      { foundingPackNumber: 1 },
      { trustScore: 1 },
      { ratingCount: 9 },
      { meetAgainRate: 1 },
      { ai: { vibe: 'x' } },
      { householdMemberIds: ['a'] },
      { householdMemberNames: { a: 'x' } },
    ]) {
      await assertFails(setDoc(doc(google('u7'), 'dogs/u7'), dogDoc('u7', field)));
    }
  });
});

// ── dogs: size and shape caps ─────────────────────────────────────────────────
describe('App Review demo accounts', () => {
  const R = 'appreview_reviewer';

  it('only a custom-token account with the appreview_ prefix counts as a real account', async () => {
    await assertSucceeds(setDoc(doc(custom(R), `dogs/${R}`), dogDoc(R)));
    await assertFails(setDoc(doc(custom('u9'), 'dogs/u9'), dogDoc('u9')));
    await assertFails(setDoc(doc(password('appreview_y'), 'dogs/appreview_y'), dogDoc('appreview_y')));
  });

  it('demo and real accounts never swipe on each other', async () => {
    const decision = (target) => ({ action: 'like', targetUserId: target, timestamp: new Date() });
    await assertSucceeds(setDoc(doc(custom(R), `swipes/${R}/decisions/appreview_dog1`), decision('appreview_dog1')));
    await assertFails(setDoc(doc(custom(R), `swipes/${R}/decisions/u2`), decision('u2')));
    await assertFails(setDoc(doc(google('u1'), 'swipes/u1/decisions/appreview_dog1'), decision('appreview_dog1')));
    await assertSucceeds(setDoc(doc(google('u1'), 'swipes/u1/decisions/u2'), decision('u2')));
  });

  it("a demo dog can't leave the demo town, but the rest of the profile can change", async () => {
    const town = { city: 'Barkhaven', state: 'NV', location: 'Barkhaven, NV', lat: 39.55, lng: -116.75 };
    await seed(async (db) => {
      await setDoc(doc(db, `dogs/${R}`), dogDoc(R, town));
      await setDoc(doc(db, 'dogs/u1'), dogDoc('u1', town));
    });
    await assertSucceeds(updateDoc(doc(custom(R), `dogs/${R}`), { bio: 'Loves the park.' }));
    await assertFails(updateDoc(doc(custom(R), `dogs/${R}`), { city: 'Austin' }));
    await assertFails(updateDoc(doc(custom(R), `dogs/${R}`), { lat: 30.27 }));
    await assertFails(updateDoc(doc(custom(R), `dogs/${R}`), { location: 'Austin, TX' }));
    await assertSucceeds(updateDoc(doc(google('u1'), 'dogs/u1'), { city: 'Austin', state: 'TX', lat: 30.27 }));
    // The demo town's name is reserved for demo accounts, in any case or spacing.
    await assertFails(updateDoc(doc(google('u1'), 'dogs/u1'), { city: ' BARKHAVEN ' }));
    await assertFails(setDoc(doc(google('u2'), 'dogs/u2'), dogDoc('u2', { city: 'Barkhaven', state: 'NV' })));
    await assertSucceeds(setDoc(doc(google('u2'), 'dogs/u2'), dogDoc('u2', { city: 'Barkhavenville', state: 'NV' })));
  });

  // Regression: the profile editor writes every field of its form. Over the
  // sparse dog the demo sign-in seeds, that changes every group of the shape
  // check, and with the demo-only checks on top it ran past the rules'
  // 1,000-expression budget, so the reviewer could not save a profile edit.
  it('the demo account can save the whole profile editor, place kept', async () => {
    const town = { city: 'Barkhaven', state: 'NV', location: 'Barkhaven, NV', lat: 39.55, lng: -116.75 };
    const seeded = { name: 'Pretzel', breed: 'Dachshund mix', age: 'adult', sex: 'M', size: 'M', energyLevel: 60, temperament: ['Playful', 'Gentle'], playStyles: ['Chaser'],
      photos: [PHOTO, PHOTO, PHOTO], bio: 'Demo profile for App Review.', coverFocusX: 50, coverFocusY: 50, coverFocusAutoUrl: PHOTO, publicPage: false, ...town, ownerId: R, createdAt: 1, updatedAt: 2 };
    await seed(async (db) => {
      await setDoc(doc(db, `dogs/${R}`), seeded);
      await setDoc(doc(db, `users/${R}/private/dogProfile`), town);
    });
    const save = (dog) => {
      const db = custom(R);
      const batch = writeBatch(db);
      batch.set(doc(db, `dogs/${R}`), dog, { merge: true });
      batch.set(doc(db, `users/${R}/private/dogProfile`), town, { merge: true });
      return batch.commit();
    };
    // A big save is still held to the demo town and away from the server-only fields.
    await assertFails(save(largestDog(R, { ...town, city: 'Austin' })));
    await assertFails(save(largestDog(R, { ...town, lng: -97.74 })));
    await assertFails(save({ ...largestDog(R, town), trustScore: 1 }));
    await assertSucceeds(save(largestDog(R, town)));
  });

  it('the demo account can blank a location key it never had, on a full save', async () => {
    const town = { city: 'Barkhaven', state: 'NV' };
    await seed((db) => setDoc(doc(db, `dogs/${R}`), { name: 'Pretzel', ownerId: R, ...town }));
    await assertSucceeds(setDoc(doc(custom(R), `dogs/${R}`), largestDog(R, { ...town, location: null, lat: null, lng: null }), { merge: true }));
  });

  it('the demo account can create the largest profile the rules accept', async () => {
    const town = { city: 'Barkhaven', state: 'NV', location: 'Barkhaven, NV', lat: 39.55, lng: -116.75 };
    await assertSucceeds(setDoc(doc(custom(R), `dogs/${R}`), largestDog(R, town)));
  });
});

describe('dogs/{uid} size and shape', () => {
  const create = (overrides) => setDoc(doc(google('u1'), 'dogs/u1'), dogDoc('u1', overrides));

  it('text fields stop at their caps (name 60, breed 80, city 80, bio and notes 1000)', async () => {
    await assertSucceeds(create({ name: text(60), breed: text(80), city: text(80), bio: text(1000), healthNotes: text(1000) }));
    await testEnv.clearFirestore();
    await assertFails(create({ name: text(61) }));
    await assertFails(create({ breed: text(81) }));
    await assertFails(create({ city: text(81) }));
    await assertFails(create({ bio: text(1001) }));
    await assertFails(create({ healthNotes: text(1001) }));
    await assertFails(create({ location: text(161) }));
    await assertFails(create({ state: text(41) }));
  });

  it('a 900 KB bio is refused', async () => {
    await assertFails(create({ bio: text(900 * 1024) }));
  });

  it('a name that is not a string is refused', async () => {
    await assertFails(create({ name: { nested: 'map' } }));
    await assertFails(create({ name: 12345 }));
  });

  it('numbers and booleans must be numbers and booleans', async () => {
    await assertFails(create({ energyLevel: 'high' }));
    await assertFails(create({ lat: '42' }));
    await assertFails(create({ vaccinated: 'yes' }));
    await assertFails(create({ publicPage: 'no' }));
  });

  // Per-URL checks (string, 1000 chars) moved to onDogProfileWriteModerate,
  // which drops bad entries: per-entry checks here cost too much of the rules'
  // 1,000-expression budget on a full profile.
  it('photos: at most 6, 6000 characters in all', async () => {
    await assertSucceeds(create({ photos: Array(6).fill(PHOTO) }));
    await testEnv.clearFirestore();
    await assertFails(create({ photos: Array(7).fill(PHOTO) }));
    await assertFails(create({ photos: [PHOTO, text(6000)] }));
    await assertFails(create({ photos: 'https://evil.example/x.png' }));
    await assertSucceeds(create({ photos: [PHOTO, '_placeholder_', '_placeholder_'] }));
  });

  // Regression: the per-field helper version ran out of the 1,000-expression
  // budget on a full profile, refusing every save and sign-up.
  it('a full profile at its limits fits the rules expression budget', async () => {
    const answer = () => ({ prompt: 'My dog is happiest when…', answer: text(300) });
    await assertSucceeds(create({
      bio: text(1000),
      healthNotes: text(1000),
      photos: Array(6).fill(PHOTO),
      prompts: [answer(), answer(), answer()],
      temperament: ['Playful', 'Gentle', 'Curious'],
      playStyles: ['Chaser', 'Wrestler'],
      goodWith: ['Kids'],
      allergies: ['Chicken'],
      publicPage: true,
      coverPhotoIndex: 0,
      coverFocusX: 70,
      coverFocusY: 50,
    }));
  });

  // The same budget for the largest profile the rules accept, and for one edit
  // that changes every group of it (the costliest check there is: every group
  // is asked about, then run).
  it('the largest profile the rules accept can be created, and saved over a small one', async () => {
    await assertSucceeds(setDoc(doc(google('u1'), 'dogs/u1'), largestDog('u1')));
    await seed(async (db) => {
      await setDoc(doc(db, 'dogs/u2'), { ...dogDoc('u2'), foundingPackNumber: 7, trustScore: 0.9 });
      await setDoc(doc(db, 'users/u2/private/dogProfile'), { city: 'Ann Arbor', state: 'MI', location: 'Ann Arbor, MI' });
    });
    const dallas = { city: 'Dallas', state: 'TX', location: 'Dallas, TX', lat: 32.78, lng: -96.8 };
    const save = (dog) => {
      const db = google('u2');
      const batch = writeBatch(db);
      batch.set(doc(db, 'dogs/u2'), dog, { merge: true });
      batch.set(doc(db, 'users/u2/private/dogProfile'), { city: 'Dallas', state: 'TX', location: 'Dallas, TX' }, { merge: true });
      return batch.commit();
    };
    await assertFails(save({ ...largestDog('u2', dallas), trustScore: 1 }));
    await assertFails(save({ ...largestDog('u2', dallas), name: text(61) }));
    await assertSucceeds(save(largestDog('u2', dallas)));
  });

  it('the short text fields stop at their caps (age, sex and size 20, dates 32, best friend 200, owner 128)', async () => {
    for (const over of [{ age: text(21) }, { sex: text(21) }, { size: text(21) }, { rabiesExpiry: text(33) }, { adoptionDate: text(33) },
      { memorialSince: text(33) }, { bestFriendMatchId: text(201) }, { ownerId: text(129) }]) {
      await assertFails(create(over));
    }
    await assertSucceeds(create({ age: text(20), sex: text(20), size: text(20), rabiesExpiry: text(32), adoptionDate: text(32),
      memorialSince: text(32), bestFriendMatchId: text(200), ownerId: text(128) }));
  });

  it('every text field must be text, every number a number, every list a list', async () => {
    for (const wrong of [{ breed: 7 }, { bio: ['a'] }, { healthNotes: { a: 'b' } }, { city: 5 }, { state: true }, { location: 3 }, { age: 3 }, { sex: ['F'] }, { size: { s: 1 } },
      { ownerId: 1 }, { rabiesExpiry: 20270601 }, { adoptionDate: 2021 }, { bestFriendMatchId: ['m'] }, { memorialSince: 2026 },
      { birthYear: '2021' }, { birthMonth: [5] }, { birthDay: true }, { coverPhotoIndex: '0' }, { coverFocusX: true }, { coverFocusY: '50' }, { lng: '-83' }, { energyLevel: true },
      { goodWith: 'Kids' }, { boundaries: { a: 'b' } }, { allergies: 5 }, { specialNeeds: true }, { notGoodWith: 'Cats' }, { playStyles: { a: 1 } }, { behaviorFlags: 3 },
      { photos: { 0: PHOTO } }, { prompts: { prompt: 'Q', answer: 'a' } }, { prompts: 'Q' }]) {
      await assertFails(create(wrong));
    }
  });

  it('a field the form leaves empty saves as null', async () => {
    await assertSucceeds(create({ bio: null, healthNotes: null, bestFriendMatchId: null, memorialSince: null, publicPage: null, vaccinated: null, energyLevel: null,
      lat: null, lng: null, city: null, state: null, location: null, temperament: null, playStyles: null, notGoodWith: null, behaviorFlags: null,
      goodWith: null, boundaries: null, allergies: null, specialNeeds: null, photos: null, prompts: null }));
  });

  it('text may hold line breaks and emoji', async () => {
    await assertSucceeds(create({ name: 'Sir Waffles\nthe Third', location: 'Ann Arbor,\nMI', breed: '🐶'.repeat(30), bio: 'Line one.\n\nLine two. 🦴' }));
  });

  it('the older chip lists follow the same caps (goodWith, boundaries, allergies, specialNeeds)', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `chip ${i}`);
    await assertSucceeds(create({ goodWith: twelve, boundaries: twelve, allergies: twelve, specialNeeds: twelve }));
    await testEnv.clearFirestore();
    for (const field of ['goodWith', 'boundaries', 'allergies', 'specialNeeds']) {
      await assertFails(create({ [field]: [...twelve, 'one more'] }));
      await assertFails(create({ [field]: [text(721)] }));
    }
  });

  it('chip lists: at most 12 entries (temperament, playStyles, notGoodWith, behaviorFlags)', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `chip ${i}`);
    await assertSucceeds(create({ temperament: twelve, playStyles: twelve, notGoodWith: twelve, behaviorFlags: twelve }));
    await testEnv.clearFirestore();
    const thirteen = [...twelve, 'one more'];
    for (const field of ['temperament', 'playStyles', 'notGoodWith', 'behaviorFlags']) {
      await assertFails(create({ [field]: thirteen }));
    }
    await assertFails(create({ temperament: [text(5000)] }));
    await assertFails(create({ temperament: 'Playful' }));
  });

  it('prompts: answers up to 300 characters, at most 6 prompts', async () => {
    const entry = (answer) => ({ prompt: 'Q', answer });
    await assertSucceeds(create({ prompts: [entry(text(300))] }));
    await testEnv.clearFirestore();
    await assertFails(create({ prompts: [entry(text(301))] }));
    await assertFails(create({ prompts: Array(7).fill(entry('a')) }));
    await assertFails(create({ prompts: [entry('ok'), entry('ok'), entry(text(301))] }));
    await assertFails(create({ prompts: ['not a map'] }));
  });

  it('a document with an absurd number of keys is refused', async () => {
    const many = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`k${i}`, 1]));
    await assertFails(create(many));
  });

  it('the profile fields the form limits allow (PROFILE_TEXT_LIMITS) all pass', async () => {
    await assertSucceeds(create({ name: text(50), breed: text(60), city: text(60), prompts: [{ prompt: 'Q', answer: text(300) }] }));
  });

  it('a field a newer app version adds is not refused (no whitelist)', async () => {
    await assertSucceeds(create({ publicPage: false, somethingNew: 'ok' }));
  });
});

// ── dogs: updates, reads, deletes ─────────────────────────────────────────────
describe('dogs/{uid} update, read, delete', () => {
  beforeEach(async () => {
    await seed((db) => setDoc(doc(db, 'dogs/u1'), { ...dogDoc('u1'), foundingPackNumber: 7, trustScore: 0.9, ratingCount: 3 }));
  });

  it('the owner can edit their profile, including the cover photo and public-page switch', async () => {
    const db = google('u1');
    await assertSucceeds(updateDoc(doc(db, 'dogs/u1'), { bio: 'Loves fetch', updatedAt: 2 }));
    await assertSucceeds(updateDoc(doc(db, 'dogs/u1'), { coverPhotoIndex: 1, coverFocusX: 50, coverFocusY: 40 }));
    await assertSucceeds(updateDoc(doc(db, 'dogs/u1'), { publicPage: false }));
    await assertSucceeds(updateDoc(doc(db, 'dogs/u1'), { bestFriendMatchId: null }));
  });

  it('an edit cannot slip a wrong type into any part of the profile', async () => {
    const db = google('u1');
    for (const bad of [{ breed: 7 }, { age: 7 }, { energyLevel: 'high' }, { vaccinated: 'yes' }, { temperament: 'Calm' }, { photos: PHOTO }, { prompts: 'hi' }]) {
      await assertFails(updateDoc(doc(db, 'dogs/u1'), bad));
    }
  });

  it('server-only fields cannot be changed, removed or forged by the owner', async () => {
    const db = google('u1');
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { foundingPackNumber: 1 }));
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { trustScore: deleteField() }));
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { trustScore: 1 }));
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { ratingCount: 100 }));
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { ai: { x: 1 } }));
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { householdMemberIds: ['mallory'] }));
  });

  it('an update cannot push a field over its cap', async () => {
    const db = google('u1');
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { bio: text(900 * 1024) }));
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { photos: Array(7).fill(PHOTO) }));
    await assertFails(updateDoc(doc(db, 'dogs/u1'), { name: text(61) }));
  });

  it("nobody else can edit or delete someone's dog", async () => {
    await assertFails(updateDoc(doc(google('u2'), 'dogs/u1'), { bio: 'hacked' }));
    await assertFails(deleteDoc(doc(google('u2'), 'dogs/u1')));
    await assertFails(updateDoc(doc(guest('g1'), 'dogs/u1'), { bio: 'hacked' }));
  });

  it('any signed-in account can read a dog, a signed-out visitor cannot', async () => {
    await assertSucceeds(getDoc(doc(google('u2'), 'dogs/u1')));
    await assertSucceeds(getDoc(doc(guest('g1'), 'dogs/u1')));
    await assertFails(getDoc(doc(signedOut(), 'dogs/u1')));
  });

  it('nobody deletes a dog from an app, the owner included (it would reset the trust score)', async () => {
    await assertFails(deleteDoc(doc(google('u1'), 'dogs/u1')));
  });
});

// ── users, private docs, entitlements ─────────────────────────────────────────
describe('users/{uid} and private docs', () => {
  it('the owner writes the terms acceptance, a guest too', async () => {
    const terms = { termsVersion: '2026-11', ageConfirmed18: true };
    await assertSucceeds(setDoc(doc(google('u1'), 'users/u1'), terms, { merge: true }));
    await assertSucceeds(setDoc(doc(guest('g1'), 'users/g1'), terms, { merge: true }));
    await assertFails(setDoc(doc(google('u1'), 'users/u1'), { termsVersion: text(41) }, { merge: true }));
    await assertFails(setDoc(doc(google('u1'), 'users/u1'), { ageConfirmed18: 'yes' }, { merge: true }));
  });

  it("nobody reads or writes someone else's user doc", async () => {
    await seed((db) => setDoc(doc(db, 'users/u1'), { termsVersion: '2026-11' }));
    await assertFails(getDoc(doc(google('u2'), 'users/u1')));
    await assertFails(setDoc(doc(google('u2'), 'users/u1'), { termsVersion: 'x' }));
    await assertFails(deleteDoc(doc(google('u1'), 'users/u1')));
  });

  it("the private location doc is the owner's alone and is size-limited", async () => {
    const mine = google('u1');
    await assertSucceeds(setDoc(doc(mine, 'users/u1/private/dogProfile'), { zip: '48104', city: 'Ann Arbor', state: 'MI', lat: 42.28, lng: -83.74 }, { merge: true }));
    await assertFails(setDoc(doc(mine, 'users/u1/private/dogProfile'), { zip: '1234567890123' }, { merge: true }));
    await assertFails(setDoc(doc(mine, 'users/u1/private/dogProfile'), { city: text(81) }, { merge: true }));
    await assertFails(setDoc(doc(mine, 'users/u1/private/dogProfile'), { lat: 'x' }, { merge: true }));
    await assertFails(getDoc(doc(google('u2'), 'users/u1/private/dogProfile')));
    await assertFails(setDoc(doc(google('u2'), 'users/u1/private/dogProfile'), { zip: '00000' }));
  });

  it('AI consent: only the owner, only a yes stamped with the server time', async () => {
    const mine = google('u1');
    const ref = (db) => doc(db, 'users/u1/private/aiConsent');
    await assertSucceeds(setDoc(ref(mine), { allowed: true, provider: 'Google Gemini', at: serverTimestamp() }));
    await assertFails(setDoc(ref(mine), { allowed: false, provider: 'Google Gemini', at: serverTimestamp() }));
    await assertFails(setDoc(ref(mine), { allowed: true, provider: 'Google Gemini', at: new Date(0) }));
    await assertFails(setDoc(ref(mine), { allowed: true, provider: 'Google Gemini', at: serverTimestamp(), extra: 1 }));
    await assertFails(setDoc(ref(google('u2')), { allowed: true, provider: 'Google Gemini', at: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ref(mine)));
  });

  it('push tokens: up to 50 per kind', async () => {
    const mine = google('u1');
    const tokens = (n) => Array.from({ length: n }, (_, i) => `token-${i}`);
    await assertSucceeds(setDoc(doc(mine, 'users/u1/private/push'), { fcmWebTokens: tokens(50), expoPushTokens: tokens(2) }, { merge: true }));
    await assertFails(setDoc(doc(mine, 'users/u1/private/push'), { fcmWebTokens: tokens(51) }, { merge: true }));
  });

  it('entitlements (Founding Member, Pro, lifetime chat) cannot be written or deleted by anyone', async () => {
    await seed((db) => setDoc(doc(db, 'users/u1/private/entitlements'), { lifetimeChatUnlocks: false, foundingNumber: 3 }));
    for (const db of [google('u1'), google('u2'), guest('g1')]) {
      await assertFails(setDoc(doc(db, 'users/u1/private/entitlements'), { lifetimeChatUnlocks: true }, { merge: true }));
      await assertFails(updateDoc(doc(db, 'users/u1/private/entitlements'), { foundingNumber: 1 }));
      await assertFails(deleteDoc(doc(db, 'users/u1/private/entitlements')));
    }
    await assertFails(setDoc(doc(google('u9'), 'users/u9/private/entitlements'), { lifetimeChatUnlocks: true, source: 'founding_member' }));
  });

  it('the owner can read their own entitlements, nobody else can', async () => {
    await seed((db) => setDoc(doc(db, 'users/u1/private/entitlements'), { lifetimeChatUnlocks: true }));
    await assertSucceeds(getDoc(doc(google('u1'), 'users/u1/private/entitlements')));
    await assertFails(getDoc(doc(google('u2'), 'users/u1/private/entitlements')));
  });

  it('the founding counter is public to read and closed to writes', async () => {
    await seed((db) => setDoc(doc(db, 'counters/foundingPack'), { count: 4 }));
    await assertSucceeds(getDoc(doc(signedOut(), 'counters/foundingPack')));
    await assertFails(setDoc(doc(google('u1'), 'counters/foundingPack'), { count: 0 }));
    await assertFails(setDoc(doc(google('u1'), 'counters/foundingPack'), { count: 4 }, { merge: true }));
  });

  it('payments, unlocks, stripe events, invites and ZIP density are server-only', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'payments/p1'), { userId: 'u1', status: 'succeeded' });
      await setDoc(doc(db, 'matchUnlocks/m1'), { userId: 'u1' });
      await setDoc(doc(db, 'stripeEvents/e1'), { type: 'x' });
      await setDoc(doc(db, 'householdInvites/ABC123'), { dogId: 'u1' });
      await setDoc(doc(db, 'zipDensity/48104'), { count: 3 });
      await setDoc(doc(db, 'moderationLog/l1'), { kind: 'x' });
      await setDoc(doc(db, 'opsThrottle/t1'), { scope: 'x' });
    });
    await assertSucceeds(getDoc(doc(google('u1'), 'payments/p1'))); // the payer reads their own record
    await assertFails(getDoc(doc(google('u2'), 'payments/p1')));
    for (const path of ['matchUnlocks/m1', 'stripeEvents/e1', 'householdInvites/ABC123', 'zipDensity/48104', 'moderationLog/l1', 'opsThrottle/t1']) {
      await assertFails(getDoc(doc(google('u1'), path)));
      await assertFails(setDoc(doc(google('u1'), path), { x: 1 }));
    }
    await assertFails(setDoc(doc(google('u1'), 'payments/p2'), { userId: 'u1', status: 'succeeded' }));
  });
});

// ── matches and messages ──────────────────────────────────────────────────────
describe('matches and messages', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'matches/a_b'), {
        dog1UserId: 'a', dog2UserId: 'b', dog1Id: 'a', dog2Id: 'b',
        chatUnlocked: false, dog1ChatUnlocked: false, dog2ChatUnlocked: false, chatFreeZone: true,
      });
    });
  });

  const message = (overrides = {}) => ({ text: 'hello', fromUserId: 'a', senderId: 'a', isSystem: false, read: false, createdAt: serverTimestamp(), ...overrides });

  it('a message carries the server time, and the match preview is a fixed label from its sender', async () => {
    await assertFails(send(google('a'), message({ createdAt: new Date(Date.now() + 86400000) })));
    await assertSucceeds(updateDoc(doc(google('a'), 'matches/a_b'), { lastMessage: 'New message', lastMessageFromUid: 'a', lastMessageTime: serverTimestamp() }));
    await assertFails(updateDoc(doc(google('a'), 'matches/a_b'), { lastMessage: 'you are an idiot' }));
    await assertFails(updateDoc(doc(google('a'), 'matches/a_b'), { lastMessage: 'New message', lastMessageFromUid: 'b' }));
    const nextYear = new Date(Date.now() + 365 * 86400000);
    await assertFails(updateDoc(doc(google('a'), 'matches/a_b'), { lastMessageTime: nextYear }));
    await assertFails(updateDoc(doc(google('a'), 'matches/a_b'), { dog2LastReadAt: nextYear }));
    await assertSucceeds(updateDoc(doc(google('a'), 'matches/a_b'), { dog1LastReadAt: serverTimestamp() }));
  });
  const send = (db, data) => setDoc(doc(db, 'matches/a_b/messages/m1'), data);

  it('a party sends a normal message and a valid playdate card', async () => {
    await assertSucceeds(send(google('a'), message()));
    await assertSucceeds(setDoc(doc(google('a'), 'matches/a_b/messages/m2'), message({
      type: 'playdate_proposal',
      playdate: { date: '2026-12-01', time: '10:30', place: 'Dog park' },
    })));
  });

  it('message text stops at 1000 characters', async () => {
    await assertSucceeds(send(google('a'), message({ text: text(1000) })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/m3'), message({ text: text(1001) })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/m4'), message({ text: text(900 * 1024) })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/m5'), message({ text: 42 })));
  });

  it('a playdate card has only date, time and place, each at most 200 characters', async () => {
    const card = (playdate, id) => setDoc(doc(google('a'), `matches/a_b/messages/${id}`), message({ type: 'playdate_proposal', playdate }));
    await assertSucceeds(card({ date: text(200), time: text(200), place: text(200) }, 'p1'));
    await assertFails(card({ date: '2026-12-01', time: '10:30', place: text(201) }, 'p2'));
    await assertFails(card({ date: text(201), place: 'x' }, 'p3'));
    await assertFails(card({ date: '2026-12-01', place: 'x', extra: 'nope' }, 'p4'));
    await assertFails(card('a string', 'p5'));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/p6'), message({ type: 'something_else' })));
  });

  it('a message cannot claim to be a system banner or come from someone else', async () => {
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/s1'), message({ isSystem: true })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/s2'), message({ fromUserId: 'b' })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/s3'), message({ senderId: text(129) })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b/messages/s4'), message({ surprise: 'field' })));
  });

  it('only the two people in a match read or write its thread', async () => {
    await seed((db) => setDoc(doc(db, 'matches/a_b/messages/old'), message()));
    await assertSucceeds(getDoc(doc(google('b'), 'matches/a_b/messages/old')));
    await assertFails(getDoc(doc(google('mallory'), 'matches/a_b/messages/old')));
    await assertFails(getDocs(collection(google('mallory'), 'matches/a_b/messages')));
    await assertFails(getDoc(doc(guest('g1'), 'matches/a_b/messages/old')));
    await assertFails(setDoc(doc(google('mallory'), 'matches/a_b/messages/x'), message({ fromUserId: 'mallory' })));
    await assertFails(getDoc(doc(google('mallory'), 'matches/a_b')));
    await assertFails(updateDoc(doc(google('mallory'), 'matches/a_b'), { lastMessage: 'x' }));
  });

  it('messages cannot be edited or deleted afterwards', async () => {
    await seed((db) => setDoc(doc(db, 'matches/a_b/messages/old'), message()));
    await assertFails(updateDoc(doc(google('a'), 'matches/a_b/messages/old'), { text: 'changed' }));
    await assertFails(deleteDoc(doc(google('a'), 'matches/a_b/messages/old')));
  });

  it('a block in either direction stops new messages', async () => {
    await seed((db) => setDoc(doc(db, 'blocks/b/blocked/a'), { targetUserId: 'a' }));
    await assertFails(send(google('a'), message()));
    await assertFails(setDoc(doc(google('b'), 'matches/a_b/messages/m9'), message({ fromUserId: 'b', senderId: 'b' })));
  });
});

describe('match creation', () => {
  // What both apps write after a mutual WOOF (mobile/lib/matching.ts, web/lib/matching.ts).
  const match = (over = {}) => ({
    dog1Id: 'a', dog2Id: 'b', dog1UserId: 'a', dog2UserId: 'b',
    chatUnlocked: false, dog1ChatUnlocked: false, dog2ChatUnlocked: false,
    createdAt: serverTimestamp(), lastMessage: null, lastMessageTime: null, lastMessageFromUid: null,
    dog1LastReadAt: null, dog2LastReadAt: null, ...over,
  });
  beforeEach(() => seed(async (db) => {
    await setDoc(doc(db, 'swipes/a/decisions/b'), { action: 'like', targetUserId: 'b' });
    await setDoc(doc(db, 'swipes/b/decisions/a'), { action: 'like', targetUserId: 'a' });
  }));

  it('starts with an empty preview, empty read markers and the server time', async () => {
    const nextYear = new Date(Date.now() + 365 * 86400000);
    await assertFails(setDoc(doc(google('a'), 'matches/a_b'), match({ lastMessage: 'New message' })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b'), match({ lastMessageTime: nextYear })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b'), match({ lastMessageFromUid: 'a' })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b'), match({ dog2LastReadAt: nextYear })));
    await assertFails(setDoc(doc(google('a'), 'matches/a_b'), match({ createdAt: nextYear })));
    await assertSucceeds(setDoc(doc(google('a'), 'matches/a_b'), match()));
  });
});

// ── swipes, blocks, ratings, reports, reminders ───────────────────────────────
describe('swipes', () => {
  it('a valid decision is written by its owner only', async () => {
    const decision = { action: 'like', targetUserId: 'b', timestamp: new Date() };
    await assertSucceeds(setDoc(doc(google('a'), 'swipes/a/decisions/b'), decision));
    await assertSucceeds(setDoc(doc(google('a'), 'swipes/a/decisions/c'), { ...decision, targetDogId: 'c', targetUserId: 'c' }, { merge: true }));
    await assertFails(setDoc(doc(google('mallory'), 'swipes/a/decisions/b'), decision));
  });

  it('only the known fields, a real action and a bounded id are accepted', async () => {
    const decision = { action: 'like', targetUserId: 'b', timestamp: new Date() };
    await assertFails(setDoc(doc(google('a'), 'swipes/a/decisions/b'), { ...decision, action: 'superlike' }));
    await assertFails(setDoc(doc(google('a'), 'swipes/a/decisions/b'), { ...decision, bio: text(900 * 1024) }));
    await assertFails(setDoc(doc(google('a'), 'swipes/a/decisions/b'), { ...decision, targetUserId: text(129) }));
    await assertFails(setDoc(doc(google('a'), 'swipes/a/decisions/b'), { action: 'like', timestamp: new Date() }));
  });

  it("decisions are private: others can't list them, and can only read a like that targets them", async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'swipes/a/decisions/b'), { action: 'like', targetUserId: 'b' });
      await setDoc(doc(db, 'swipes/a/decisions/c'), { action: 'pass', targetUserId: 'c' });
    });
    await assertSucceeds(getDoc(doc(google('b'), 'swipes/a/decisions/b')));
    await assertFails(getDoc(doc(google('c'), 'swipes/a/decisions/c'))); // a pass stays private
    await assertFails(getDoc(doc(google('mallory'), 'swipes/a/decisions/b')));
    await assertFails(getDocs(collection(google('b'), 'swipes/a/decisions')));
    await assertSucceeds(getDocs(collection(google('a'), 'swipes/a/decisions')));
    // Only your own pass can be taken back; a like never.
    await assertFails(deleteDoc(doc(google('mallory'), 'swipes/a/decisions/c')));
    await assertFails(deleteDoc(doc(google('a'), 'swipes/a/decisions/b')));
    await assertSucceeds(deleteDoc(doc(google('a'), 'swipes/a/decisions/c')));
  });
});

describe('blocks', () => {
  it('the owner blocks and unblocks; only { targetUserId, createdAt } is accepted', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'blocks/a/blocked/b'), { targetUserId: 'b', createdAt: new Date() }));
    await assertFails(setDoc(doc(google('a'), 'blocks/a/blocked/c'), { targetUserId: 'c', createdAt: new Date(), note: text(900 * 1024) }));
    await assertFails(setDoc(doc(google('a'), 'blocks/a/blocked/d'), { targetUserId: 'someone-else', createdAt: new Date() }));
    await assertFails(setDoc(doc(google('mallory'), 'blocks/a/blocked/e'), { targetUserId: 'e' }));
    await assertSucceeds(deleteDoc(doc(google('a'), 'blocks/a/blocked/b')));
  });

  it('blocking someone already blocked succeeds, with the same shape only', async () => {
    const block = (over = {}) => setDoc(doc(google('a'), 'blocks/a/blocked/b'), { targetUserId: 'b', createdAt: new Date(), ...over });
    await assertSucceeds(block());
    await assertSucceeds(block());
    await assertFails(block({ targetUserId: 'someone-else' }));
    await assertFails(block({ note: 'x' }));
    await assertFails(setDoc(doc(google('mallory'), 'blocks/a/blocked/b'), { targetUserId: 'b', createdAt: new Date() }));
  });

  it("nobody reads another person's block list", async () => {
    await seed((db) => setDoc(doc(db, 'blocks/a/blocked/b'), { targetUserId: 'b' }));
    await assertFails(getDoc(doc(google('b'), 'blocks/a/blocked/b')));
    await assertFails(getDocs(collection(google('b'), 'blocks/a/blocked')));
  });

  it('the blockedBy index is written by the server only', async () => {
    await assertFails(setDoc(doc(google('a'), 'blocks/b/blockedBy/a'), { createdAt: new Date() }));
  });
});

describe('ratings', () => {
  beforeEach(async () => {
    await seed((db) => setDoc(doc(db, 'matches/a_b'), { dog1UserId: 'a', dog2UserId: 'b', dog1Id: 'a', dog2Id: 'b' }));
  });
  const rating = (overrides = {}) => ({ raterId: 'a', matchId: 'a_b', dogId: 'b', stars: 5, wouldMeetAgain: true, createdAt: serverTimestamp(), ...overrides });

  it('the date is the server time, so a future date cannot outweigh real ratings', async () => {
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating({ createdAt: new Date(Date.now() + 365 * 86400000) })));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating({ createdAt: new Date() })));
    await assertSucceeds(setDoc(doc(google('a'), 'ratings/a_a_b'), rating()));
  });

  it('a blocked member cannot rate the blocker\'s dog, either way round', async () => {
    await seed((db) => setDoc(doc(db, 'blocks/b/blocked/a'), { targetUserId: 'a', createdAt: new Date() }));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating()));
  });

  it('a member who blocked someone cannot rate that person\'s dog either', async () => {
    await seed((db) => setDoc(doc(db, 'blocks/a/blocked/b'), { targetUserId: 'b', createdAt: new Date() }));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating()));
  });

  it('a party rates the other dog once, with 1 to 5 stars', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'ratings/a_a_b'), rating()));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b2'), rating({ matchId: 'a_b2' }))); // wrong match id for the doc id
    await assertFails(setDoc(doc(google('b'), 'ratings/b_a_b'), rating({ raterId: 'b', dogId: 'b' }))); // rating yourself
  });

  it('stars outside 1 to 5, non-integers and padded documents are refused', async () => {
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating({ stars: 6 })));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating({ stars: 0 })));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating({ stars: 4.5 })));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating({ wouldMeetAgain: 'yes' })));
    const padded = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${i}`, 1]));
    await assertFails(setDoc(doc(google('a'), 'ratings/a_a_b'), rating(padded)));
  });

  it('someone outside the match cannot rate it, and ratings are private to the rater', async () => {
    await assertFails(setDoc(doc(google('mallory'), 'ratings/mallory_a_b'), rating({ raterId: 'mallory' })));
    await seed((db) => setDoc(doc(db, 'ratings/a_a_b'), rating({ createdAt: new Date() })));
    await assertSucceeds(getDoc(doc(google('a'), 'ratings/a_a_b')));
    await assertFails(getDoc(doc(google('b'), 'ratings/a_a_b')));
    await assertFails(updateDoc(doc(google('a'), 'ratings/a_a_b'), { stars: 1 }));
  });
});

describe('reports', () => {
  const report = (overrides = {}) => ({ reporterId: 'a', targetUserId: 'b', reason: 'spam', source: 'profile', createdAt: new Date(), ...overrides });

  it('accepts a report from a lost-dog alert, with a capped alert id', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'reports/l1'), report({ source: 'lost', lostAlertId: 'x1', messageId: 's1' })));
    await assertFails(setDoc(doc(google('a'), 'reports/l2'), report({ source: 'lost', lostAlertId: text(129) })));
  });

  it('anyone signed in can report, with their own id', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'reports/r1'), report()));
    await assertSucceeds(setDoc(doc(guest('g1'), 'reports/r2'), report({ reporterId: 'g1' })));
    await assertSucceeds(setDoc(doc(google('a'), 'reports/r3'), report({ matchId: 'a_b', eventId: 'e1' })));
    await assertFails(setDoc(doc(google('a'), 'reports/r4'), report({ reporterId: 'someone-else' })));
    await assertFails(setDoc(doc(signedOut(), 'reports/r5'), report()));
  });

  it('reason and free text are capped', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'reports/r1'), report({ reason: text(100), text: text(1000) })));
    await assertFails(setDoc(doc(google('a'), 'reports/r2'), report({ reason: text(101) })));
    await assertFails(setDoc(doc(google('a'), 'reports/r3'), report({ text: text(1001) })));
    await assertFails(setDoc(doc(google('a'), 'reports/r4'), report({ text: text(900 * 1024) })));
    await assertFails(setDoc(doc(google('a'), 'reports/r5'), report({ targetUserId: text(129) })));
    await assertFails(setDoc(doc(google('a'), 'reports/r6'), report({ source: text(61) })));
    await assertFails(setDoc(doc(google('a'), 'reports/r7'), { reporterId: 'a', reason: 'spam' })); // no target
  });

  it('a place report carries a long id in placeId; the old shape still works', async () => {
    const place = (over) => report({ targetUserId: 'place', source: 'place', ...over });
    await assertSucceeds(setDoc(doc(google('a'), 'reports/p1'), place({ placeId: text(300) })));
    await assertFails(setDoc(doc(google('a'), 'reports/p2'), place({ placeId: text(301) })));
    await assertFails(setDoc(doc(google('a'), 'reports/p3'), place({ placeId: 7 })));
    await assertSucceeds(setDoc(doc(google('a'), 'reports/p4'), report({ targetUserId: 'austin-tx__vet__patel', source: 'place' })));
  });

  it('reports are never readable, editable or deletable from a client', async () => {
    await seed((db) => setDoc(doc(db, 'reports/r1'), report()));
    await assertFails(getDoc(doc(google('a'), 'reports/r1')));
    await assertFails(updateDoc(doc(google('a'), 'reports/r1'), { reason: 'other' }));
    await assertFails(deleteDoc(doc(google('a'), 'reports/r1')));
  });
});

describe('sniff spots (spots, spotAliases, spotVotes, spotDisputes)', () => {
  const readable = [
    'spots/s1', 'spotAliases/vet__I1', 'spotVotes/a__s1', 'spotVotes/a__s1/replies/r1', 'spotVotes/a__s1/upvotes/b',
  ];
  const seedAll = () => seed(async (db) => {
    for (const path of [...readable, 'spotDisputes/d1']) await setDoc(doc(db, path), { uid: 'a', spotId: 's1', wags: 0 });
  });

  it('members read spots, aliases, votes, replies and upvotes; nobody writes them', async () => {
    await seedAll();
    for (const path of readable) {
      await assertSucceeds(getDoc(doc(google('b'), path)));
      await assertFails(getDoc(doc(signedOut(), path)));
      // Not even the member the doc is about.
      await assertFails(updateDoc(doc(google('a'), path), { wags: 99 }));
      await assertFails(deleteDoc(doc(google('a'), path)));
      await assertFails(setDoc(doc(google('a'), `${path}x`), { uid: 'a' }));
    }
  });

  it('the app queries work: a city poll, a spot’s howls and their replies', async () => {
    await seedAll();
    await assertSucceeds(getDocs(query(collection(google('b'), 'spots'), where('category', '==', 'vet'), where('cityKeys', 'array-contains', 'austin-tx'), orderBy('score', 'desc'))));
    await assertSucceeds(getDocs(query(collection(google('b'), 'spotVotes'), where('spotId', '==', 's1'))));
    await assertSucceeds(getDocs(collection(google('b'), 'spotVotes/a__s1/replies')));
  });

  it('a member reads only their own upvote, there or not', async () => {
    await seedAll();
    await assertSucceeds(getDoc(doc(google('b'), 'spotVotes/a__s1/upvotes/b')));
    await assertSucceeds(getDoc(doc(google('c'), 'spotVotes/a__s1/upvotes/c')));
    await assertFails(getDoc(doc(google('a'), 'spotVotes/a__s1/upvotes/b')));
    await assertFails(getDocs(collection(google('a'), 'spotVotes/a__s1/upvotes')));
  });

  it('disputes are unreadable and unwritable, even to the filer', async () => {
    await seedAll();
    await assertFails(getDoc(doc(google('a'), 'spotDisputes/d1')));
    await assertFails(updateDoc(doc(google('a'), 'spotDisputes/d1'), { status: 'x' }));
    await assertFails(deleteDoc(doc(google('a'), 'spotDisputes/d1')));
    await assertFails(getDocs(query(collection(google('a'), 'spotDisputes'), where('uid', '==', 'a'))));
    await assertFails(setDoc(doc(google('a'), 'spotDisputes/d2'), { uid: 'a' }));
  });

  it('howls and replies are reported through reports/, with a capped vote id', async () => {
    const report = (over) => ({ reporterId: 'a', targetUserId: 'b', reason: 'spam', source: 'howlReply', voteId: 'b__s1', messageId: 'r1', createdAt: new Date(), ...over });
    await assertSucceeds(setDoc(doc(google('a'), 'reports/h1'), report()));
    await assertFails(setDoc(doc(google('a'), 'reports/h2'), report({ voteId: text(129) })));
    await assertFails(setDoc(doc(google('a'), 'reports/h3'), report({ voteId: 7 })));
  });
});

describe('where we go (placeTags, places, newSpots, placeAsks)', () => {
  const tag = { ownerId: 'a', placeId: 'austin-tx__vet__dr-patel', category: 'vet', name: 'Dr. Patel', cityKey: 'austin-tx' };

  it('an owner reads and removes only their own tag; nobody creates or edits one', async () => {
    await seed((db) => setDoc(doc(db, 'placeTags/a__p1'), tag));
    await assertSucceeds(getDoc(doc(google('a'), 'placeTags/a__p1')));
    await assertFails(getDoc(doc(google('b'), 'placeTags/a__p1')));
    await assertFails(getDocs(collection(google('b'), 'placeTags')));
    await assertFails(setDoc(doc(google('a'), 'placeTags/a__p2'), tag));
    await assertFails(updateDoc(doc(google('a'), 'placeTags/a__p1'), { name: 'Other' }));
    await assertFails(deleteDoc(doc(google('b'), 'placeTags/a__p1')));
    await assertSucceeds(deleteDoc(doc(google('a'), 'placeTags/a__p1')));
  });

  it('places and placeAsks are readable by members and never writable', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'places/p1'), { name: 'Dr. Patel', ownerCount: 3 });
      await setDoc(doc(db, 'placeAsks/a__vet'), { askerUid: 'a', category: 'vet' });
    });
    for (const path of ['places/p1', 'placeAsks/a__vet']) {
      await assertSucceeds(getDoc(doc(google('b'), path)));
      await assertFails(getDoc(doc(signedOut(), path)));
      await assertFails(updateDoc(doc(google('a'), path), { ownerCount: 99 }));
      await assertFails(deleteDoc(doc(google('a'), path)));
    }
    await assertFails(setDoc(doc(google('a'), 'places/p2'), { name: 'X', ownerCount: 50 }));
    await assertFails(setDoc(doc(google('a'), 'placeAsks/a__groomer'), { askerUid: 'a' }));
  });

  it('newSpots are readable by members, queryable by city, and never writable', async () => {
    await seed((db) => setDoc(doc(db, 'newSpots/x'), { name: 'Suds', category: 'groomer', city: 'Austin', state: 'TX', cityKey: 'austin-tx' }));
    await assertSucceeds(getDoc(doc(google('b'), 'newSpots/x')));
    await assertSucceeds(getDocs(query(collection(google('b'), 'newSpots'), where('cityKey', '==', 'austin-tx'))));
    await assertFails(getDoc(doc(signedOut(), 'newSpots/x')));
    await assertFails(getDocs(query(collection(signedOut(), 'newSpots'), where('cityKey', '==', 'austin-tx'))));
    await assertFails(setDoc(doc(google('a'), 'newSpots/y'), { name: 'Mine', cityKey: 'austin-tx' }));
    await assertFails(updateDoc(doc(google('a'), 'newSpots/x'), { name: 'Other' }));
    await assertFails(deleteDoc(doc(google('a'), 'newSpots/x')));
  });
});

describe('care notes (household)', () => {
  const path = 'dogs/a/careNotes/sheet';
  const limits = { feeding: 500, walks: 500, meds: 500, vet: 300, other: 800 };

  beforeEach(async () => {
    await seed((db) => setDoc(doc(db, 'dogs/a'), { name: 'A', householdMemberIds: ['sitter'] }));
  });

  it('the owner writes; the owner and a household member read; nobody else', async () => {
    await assertSucceeds(setDoc(doc(google('a'), path), { feeding: '1 cup' }));
    await assertSucceeds(setDoc(doc(apple('a'), path), {}));
    await assertSucceeds(getDoc(doc(google('a'), path)));
    await assertSucceeds(getDoc(doc(google('sitter'), path)));
    await assertFails(setDoc(doc(google('sitter'), path), { feeding: '2 cups' }));
    await assertFails(deleteDoc(doc(google('sitter'), path)));
    for (const db of [google('mallory'), guest('mallory'), signedOut()]) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), { feeding: 'x' }));
      await assertFails(deleteDoc(doc(db, path)));
    }
    await assertFails(getDocs(collection(google('mallory'), 'dogs/a/careNotes')));
    await assertFails(getDocs(collectionGroup(google('mallory'), 'careNotes')));
    await assertSucceeds(deleteDoc(doc(google('a'), path)));
  });

  it('a member loses access on leaving the household', async () => {
    await assertSucceeds(setDoc(doc(google('a'), path), { vet: 'Dr. K' }));
    await seed((db) => updateDoc(doc(db, 'dogs/a'), { householdMemberIds: [] }));
    await assertFails(getDoc(doc(google('sitter'), path)));
  });

  it('accepts each field at its limit and refuses one over, other types, fields and documents', async () => {
    const full = Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, text(max)]));
    await assertSucceeds(setDoc(doc(google('a'), path), full));
    for (const [key, max] of Object.entries(limits)) {
      await assertFails(setDoc(doc(google('a'), path), { [key]: text(max + 1) }));
      await assertFails(updateDoc(doc(google('a'), path), { [key]: ['x'] }));
    }
    await assertFails(setDoc(doc(google('a'), path), { gateCode: '1234' }));
    await assertFails(setDoc(doc(google('a'), 'dogs/a/careNotes/second'), { feeding: 'x' }));
  });
});

describe('dog reminders (household)', () => {
  beforeEach(async () => {
    await seed((db) => setDoc(doc(db, 'dogs/a'), { name: 'A', householdMemberIds: ['sitter'] }));
  });

  it('the owner and a household member read and write, nobody else does', async () => {
    const reminder = { label: 'Heartworm', type: 'heartworm', dueDate: new Date(), createdAt: new Date() };
    await assertSucceeds(setDoc(doc(google('a'), 'dogs/a/reminders/r1'), reminder));
    await assertSucceeds(setDoc(doc(google('sitter'), 'dogs/a/reminders/r2'), reminder));
    await assertSucceeds(getDoc(doc(google('sitter'), 'dogs/a/reminders/r1')));
    await assertFails(setDoc(doc(google('mallory'), 'dogs/a/reminders/r3'), reminder));
    await assertFails(getDoc(doc(google('mallory'), 'dogs/a/reminders/r1')));
    await assertSucceeds(deleteDoc(doc(google('sitter'), 'dogs/a/reminders/r2')));
  });

  it('a reminder label stops at 200 characters', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'dogs/a/reminders/r1'), { label: text(200), type: 'vet', dueDate: new Date() }));
    await assertFails(setDoc(doc(google('a'), 'dogs/a/reminders/r2'), { label: text(201), type: 'vet', dueDate: new Date() }));
    await assertFails(setDoc(doc(google('a'), 'dogs/a/reminders/r3'), { label: text(900 * 1024), type: 'vet', dueDate: new Date() }));
  });

  const old = { label: 'Heartworm', type: 'heartworm', dueDate: new Date(), recurrenceDays: 30, createdAt: new Date() };
  const full = {
    ...old, time: '09:00', location: 'Vet', repeat: { every: 365, unit: 'week' }, recurrenceDays: 2555,
    anchorDay: 31, timeZone: 'America/New_York',
  };
  /** Pads a reminder to exactly n keys. */
  const keys = (n) => ({ ...old, ...Object.fromEntries(Array.from({ length: n - Object.keys(old).length }, (_, i) => [`k${i}`, 1])) });
  const write = (data) => setDoc(doc(google('a'), 'dogs/a/reminders/r1'), data);

  it('accepts the old and new reminder shapes, cleared fields and 20 keys', async () => {
    await assertSucceeds(write(old));
    await assertSucceeds(write(full));
    await assertSucceeds(write({ ...old, repeat: null, recurrenceDays: null, anchorDay: null, location: null }));
    await assertSucceeds(write(keys(20)));
  });

  it('an old app can mark a new-shape reminder done', async () => {
    await assertSucceeds(write(full));
    await assertSucceeds(updateDoc(doc(google('sitter'), 'dogs/a/reminders/r1'), {
      dueDate: new Date(), lastCompletedAt: serverTimestamp(), notifiedAt: null, currentStreak: 1,
    }));
  });

  it('refuses a malformed repeat, anchorDay or timeZone, and 21 keys', async () => {
    const bad = [
      ...[
        { every: 0, unit: 'day' }, { every: 366, unit: 'day' }, { every: 1.5, unit: 'day' },
        { every: 1, unit: 'hour' }, { every: 1 }, { every: 1, unit: 'day', x: 1 }, 'monthly',
      ].map((repeat) => ({ ...full, repeat })),
      ...[0, 32, '1'].map((anchorDay) => ({ ...full, anchorDay })),
      { ...full, timeZone: text(65) },
      keys(21),
    ];
    for (const data of bad) await assertFails(write(data));
  });
});

// ── Pack Days are written by the server only ──────────────────────────────────
describe('packDays', () => {
  it('signed-in members read them; nobody writes from a client', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), { title: 'Walk', hostUid: 'a' }));
    await assertSucceeds(getDoc(doc(google('b'), 'packDays/e1')));
    await assertFails(getDoc(doc(signedOut(), 'packDays/e1')));
    await assertFails(setDoc(doc(google('a'), 'packDays/e2'), { title: 'Mine', hostUid: 'a' }));
    await assertFails(updateDoc(doc(google('a'), 'packDays/e1'), { official: true }));
  });
});

// ── Pack Day check-ins ────────────────────────────────────────────────────────
describe('packDays/{id}/checkins', () => {
  const MIN = 60_000;
  const seedEvent = (startsInMin, extra = {}) =>
    seed(async (db) => {
      await setDoc(doc(db, 'packDays/e1'), {
        hostUid: 'host', status: 'open', attendeeUids: ['host', 'a'],
        startsAtMs: Date.now() + startsInMin * MIN, durationMinutes: 60, ...extra,
      });
      await setDoc(doc(db, 'dogs/a'), { name: 'Luna', householdMemberIds: ['hh'] });
    });
  const mine = (uid, dogId, over = {}) => ({ uid, dogId, at: serverTimestamp(), method: 'qr', ...over });
  const path = (uid) => `packDays/e1/checkins/${uid}`;

  it('an RSVP\'d attendee checks in once the window is open, and members can read', async () => {
    await seedEvent(10);
    await assertSucceeds(setDoc(doc(google('a'), path('a')), mine('a', 'a')));
    await assertSucceeds(setDoc(doc(google('host'), path('host')), mine('host', 'host', { method: 'location' })));
    await assertSucceeds(getDocs(collection(google('b'), 'packDays/e1/checkins')));
    await assertFails(getDocs(collection(signedOut(), 'packDays/e1/checkins')));
  });

  it('refuses someone who did not RSVP, or checking in as someone else', async () => {
    await seedEvent(10);
    await assertFails(setDoc(doc(google('b'), path('b')), mine('b', 'b')));
    await assertFails(setDoc(doc(google('b'), path('a')), mine('a', 'a')));
    await assertFails(setDoc(doc(google('b'), path('b')), mine('b', 'a')));
  });

  it('a household member may check in for the dog; a stranger may not', async () => {
    await seedEvent(10);
    await assertSucceeds(setDoc(doc(google('hh'), path('hh')), mine('hh', 'a')));
    await assertFails(setDoc(doc(google('x'), path('x')), mine('x', 'a')));
  });

  it('only inside the window: 30 minutes before the start until it ends', async () => {
    await seedEvent(45);
    await assertFails(setDoc(doc(google('a'), path('a')), mine('a', 'a')));
    await seedEvent(-90);
    await assertFails(setDoc(doc(google('a'), path('a')), mine('a', 'a')));
    await seedEvent(10, { status: 'cancelled' });
    await assertFails(setDoc(doc(google('a'), path('a')), mine('a', 'a')));
  });

  it('exact shape only, server time, no update or delete', async () => {
    await seedEvent(10);
    await assertFails(setDoc(doc(google('a'), path('a')), mine('a', 'a', { method: 'telepathy' })));
    await assertFails(setDoc(doc(google('a'), path('a')), mine('a', 'a', { at: new Date(0) })));
    await assertFails(setDoc(doc(google('a'), path('a')), mine('a', 'a', { extra: 1 })));
    await assertSucceeds(setDoc(doc(google('a'), path('a')), mine('a', 'a')));
    await assertFails(updateDoc(doc(google('a'), path('a')), { method: 'location' }));
    await assertFails(setDoc(doc(google('a'), path('a')), mine('a', 'a')));
    await assertFails(deleteDoc(doc(google('a'), path('a'))));
  });
});

// ── Lost dog alert ────────────────────────────────────────────────────────────
describe('lost dog alert', () => {
  const alertDoc = (uid, over = {}) => ({
    ownerId: uid, dogId: uid, dogName: 'Waffles', breed: 'Corgi Mix', size: 'S', markings: 'White chest',
    photoUrl: PHOTO, microchipped: true, medicines: ['Needs Apoquel daily'], city: 'Ann Arbor', state: 'MI',
    status: 'active', createdAt: serverTimestamp(), ...over,
  });
  /** What the app writes: the alert and the one-active pointer in one batch. */
  async function openAlert(db, uid, alertId, over = {}) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'lostAlerts', alertId), alertDoc(uid, over));
    batch.set(doc(db, 'lostActive', uid), { alertId, createdAt: serverTimestamp() });
    await batch.commit();
  }
  async function closeAlert(db, uid, alertId) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'lostAlerts', alertId), { status: 'found', foundAt: serverTimestamp() });
    batch.delete(doc(db, 'lostActive', uid));
    await batch.commit();
  }
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'dogs/a'), { name: 'Waffles' });
      await setDoc(doc(db, 'dogs/b'), { name: 'Biscuit' });
    });
  });

  it('an owner opens an alert for their own dog', async () => {
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc'));
  });

  it('refuses a second active alert, but allows one after the first is found', async () => {
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc'));
    await assertFails(openAlert(google('a'), 'a', 'alert2abc'));
    await assertSucceeds(closeAlert(google('a'), 'a', 'alert1abc'));
    await assertSucceeds(openAlert(google('a'), 'a', 'alert2abc'));
  });

  it('refuses an alert without the pointer, or for someone else\'s dog', async () => {
    await assertFails(setDoc(doc(google('a'), 'lostAlerts/alert1abc'), alertDoc('a')));
    await assertFails(openAlert(google('b'), 'b', 'alert9abc', { ownerId: 'a', dogId: 'a' }));
    await assertFails(openAlert(google('b'), 'b', 'alert9abc', { dogId: 'a' }));
  });

  it('refuses guests, signed-out callers and a dog that does not exist', async () => {
    await assertFails(openAlert(guest('a'), 'a', 'alert1abc'));
    await assertFails(openAlert(google('nodog'), 'nodog', 'alert1abc'));
    await assertFails(setDoc(doc(signedOut(), 'lostAlerts/alert1abc'), alertDoc('a')));
  });

  it('refuses extra fields (a phone or address cannot ride along) and oversized text', async () => {
    await assertFails(openAlert(google('a'), 'a', 'alert1abc', { ownerPhone: '555 010 0199' }));
    await assertFails(openAlert(google('a'), 'a', 'alert1abc', { markings: text(201) }));
    await assertFails(openAlert(google('a'), 'a', 'alert1abc', { status: 'found' }));
    await assertFails(openAlert(google('a'), 'a', 'alert1abc', { createdAt: new Date(0) }));
  });

  it('the pointer cannot be deleted while the alert is still active', async () => {
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc'));
    await assertFails(deleteDoc(doc(google('a'), 'lostActive/a')));
  });

  it('only the owner closes an alert, and only status and foundAt change', async () => {
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc'));
    await assertFails(updateDoc(doc(google('b'), 'lostAlerts/alert1abc'), { status: 'found', foundAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(google('a'), 'lostAlerts/alert1abc'), { status: 'found', foundAt: serverTimestamp(), dogName: 'Other' }));
    await assertFails(updateDoc(doc(google('a'), 'lostAlerts/alert1abc'), { markings: 'changed' }));
    await assertSucceeds(updateDoc(doc(google('a'), 'lostAlerts/alert1abc'), { lastSeen: 'By the creek' }));
    await assertSucceeds(closeAlert(google('a'), 'a', 'alert1abc'));
    await assertFails(deleteDoc(doc(google('a'), 'lostAlerts/alert1abc')));
  });

  it('signed-in members read an alert; the public (signed out) does not', async () => {
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc'));
    await assertSucceeds(getDoc(doc(google('b'), 'lostAlerts/alert1abc')));
    await assertFails(getDoc(doc(signedOut(), 'lostAlerts/alert1abc')));
  });

  it('takes where the dog went missing as a plain lat/lng pin', async () => {
    await assertFails(openAlert(google('a'), 'a', 'alert1abc', { lostLat: 'near the park', lostLng: -83.1 }));
    await assertFails(openAlert(google('a'), 'a', 'alert1abc', { lostLat: 120, lostLng: -83.1 }));
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc', { lostLat: 42.6, lostLng: -83.15 }));
  });

  /** A household member raising the alert for the owner's dog: the alert and the owner's pointer. */
  async function openAlertFor(db, ownerId, alertId, raisedBy) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'lostAlerts', alertId), alertDoc(ownerId, raisedBy ? { raisedBy } : {}));
    batch.set(doc(db, 'lostActive', ownerId), { alertId, createdAt: serverTimestamp() });
    await batch.commit();
  }

  it('a household member (sitter) can raise and close the alert for the dog they mind', async () => {
    await seed((db) => setDoc(doc(db, 'dogs/a'), { name: 'Waffles', householdMemberIds: ['sitter'] }));
    await assertSucceeds(openAlertFor(google('sitter'), 'a', 'alert1abc', 'sitter'));
    await assertSucceeds(closeAlert(google('sitter'), 'a', 'alert1abc'));
  });

  it('nobody outside the household can raise it, and raisedBy must be the caller', async () => {
    await seed((db) => setDoc(doc(db, 'dogs/a'), { name: 'Waffles', householdMemberIds: ['sitter'] }));
    await assertFails(openAlertFor(google('b'), 'a', 'alert1abc', 'b'));
    await assertFails(openAlertFor(google('sitter'), 'a', 'alert1abc', 'b'));
    await assertFails(openAlertFor(google('sitter'), 'a', 'alert1abc', undefined));
    await assertFails(openAlert(google('a'), 'a', 'alert1abc', { raisedBy: 'a' }));
  });

  it('"I am helping look": a member adds and removes only their own helper doc, while the alert is open', async () => {
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc'));
    const helper = (db, uid) => doc(db, `lostAlerts/alert1abc/helpers/${uid}`);
    await assertFails(setDoc(helper(google('b'), 'c'), { createdAt: serverTimestamp() }));
    await assertFails(setDoc(helper(google('b'), 'b'), { createdAt: serverTimestamp(), note: 'hi' }));
    await assertSucceeds(setDoc(helper(google('b'), 'b'), { createdAt: serverTimestamp() }));
    await assertSucceeds(getDoc(helper(google('a'), 'b')));
    await assertSucceeds(deleteDoc(helper(google('b'), 'b')));
    await assertSucceeds(closeAlert(google('a'), 'a', 'alert1abc'));
    await assertFails(setDoc(helper(google('b'), 'b'), { createdAt: serverTimestamp() }));
  });

  it('sightings (exact pins, finder contact) are readable by the owner only and never writable', async () => {
    await assertSucceeds(openAlert(google('a'), 'a', 'alert1abc'));
    await seed((db) => setDoc(doc(db, 'lostAlerts/alert1abc/sightings/s1'), { message: 'Seen', lat: 42.28, lng: -83.74 }));
    await assertSucceeds(getDoc(doc(google('a'), 'lostAlerts/alert1abc/sightings/s1')));
    await assertFails(getDoc(doc(google('b'), 'lostAlerts/alert1abc/sightings/s1')));
    await assertFails(getDocs(collection(google('b'), 'lostAlerts/alert1abc/sightings')));
    await assertFails(setDoc(doc(google('b'), 'lostAlerts/alert1abc/sightings/s2'), { message: 'x' }));
    await assertFails(setDoc(doc(google('a'), 'lostAlerts/alert1abc/sightings/s2'), { message: 'x' }));
  });

  it('the lost kit is private to its owner, with bounded fields; rate counters are server-only', async () => {
    const kit = { microchip: '985112345678901', vetPhone: '555 010 0100', markings: 'White chest', photoUrl: PHOTO };
    await assertSucceeds(setDoc(doc(google('a'), 'users/a/private/lostKit'), kit));
    await assertFails(setDoc(doc(google('a'), 'users/a/private/lostKit'), { ...kit, markings: text(201) }));
    await assertFails(getDoc(doc(google('b'), 'users/a/private/lostKit')));
    await assertFails(setDoc(doc(google('b'), 'users/a/private/lostKit'), kit));
    await assertFails(setDoc(doc(google('a'), 'lostRate/x'), { n: 1 }));
    await assertFails(getDoc(doc(google('a'), 'lostRate/x')));
  });
});

// ── Pack Day group chat ───────────────────────────────────────────────────────
// Members are the RSVP list; writes stop 48 hours after the event ENDS (start +
// duration), by the rules' own clock, not just the UI.
describe('packDays/{eventId}/messages', () => {
  const HOUR = 3_600_000;
  const NOW = Date.now();
  /** An event that started `startedHoursAgo` hours ago and ran 1 hour. */
  const event = (startedHoursAgo, extra = {}) => ({
    title: 'Walk', hostUid: 'host', status: 'open', attendeeUids: ['host', 'a', 'b'],
    startsAtMs: NOW - startedHoursAgo * HOUR, durationMinutes: 60, ...extra,
  });
  const msg = (uid, extra = {}) => ({ fromUserId: uid, text: 'hello', kind: 'text', createdAt: serverTimestamp(), ...extra });
  const post = (db, uid, extra, id = 'm1') => setDoc(doc(db, 'packDays/e1/messages', id), msg(uid, extra));

  it('members read and post; non-members and signed-out visitors do neither', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), event(-5)));
    await seed((db) => setDoc(doc(db, 'packDays/e1/messages/old'), { fromUserId: 'a', text: 'hi', kind: 'text' }));
    await assertSucceeds(post(google('a'), 'a'));
    await assertSucceeds(getDoc(doc(google('b'), 'packDays/e1/messages/old')));
    await assertFails(post(google('mallory'), 'mallory'));
    await assertFails(getDoc(doc(google('mallory'), 'packDays/e1/messages/old')));
    await assertFails(getDoc(doc(signedOut(), 'packDays/e1/messages/old')));
  });

  it('a message must be your own, time-stamped by the server, with only known fields', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), event(-5)));
    await assertFails(post(google('a'), 'b'));
    await assertFails(setDoc(doc(google('a'), 'packDays/e1/messages/m2'), msg('a', { createdAt: new Date(NOW - 99 * HOUR) })));
    await assertFails(post(google('a'), 'a', { moderated: false }, 'm3'));
    await assertFails(post(google('a'), 'a', { text: text(501) }, 'm4'));
    await assertFails(post(google('a'), 'a', { text: '' }, 'm5'));
    await assertSucceeds(post(google('a'), 'a', { kind: 'here', text: '' }, 'm6'));
    await assertSucceeds(post(google('a'), 'a', { kind: 'late', text: '' }, 'm7'));
  });

  it('nobody edits or deletes a message, even their own', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), event(-5)));
    await seed((db) => setDoc(doc(db, 'packDays/e1/messages/m1'), { fromUserId: 'a', text: 'hi', kind: 'text' }));
    await assertFails(updateDoc(doc(google('a'), 'packDays/e1/messages/m1'), { text: 'edited' }));
    await assertFails(deleteDoc(doc(google('a'), 'packDays/e1/messages/m1')));
  });

  it('only the host posts the weather check ("headsup")', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), event(-5)));
    await assertSucceeds(post(google('host'), 'host', { kind: 'headsup', text: 'Rain expected, still on?' }));
    await assertFails(post(google('a'), 'a', { kind: 'headsup', text: 'Rain expected, still on?' }, 'm2'));
  });

  it('writes stop 48 hours after the event ends, reads stay open', async () => {
    // Started 49h ago, ended 48h ago: closed.
    await seed((db) => setDoc(doc(db, 'packDays/closed'), event(49)));
    await seed((db) => setDoc(doc(db, 'packDays/closed/messages/m0'), { fromUserId: 'a', text: 'hi', kind: 'text' }));
    // Started 47h ago, ended 46h ago: still writable (album time).
    await seed((db) => setDoc(doc(db, 'packDays/open'), event(47)));
    await assertFails(setDoc(doc(google('a'), 'packDays/closed/messages/m1'), msg('a')));
    await assertSucceeds(getDoc(doc(google('a'), 'packDays/closed/messages/m0')));
    await assertSucceeds(setDoc(doc(google('a'), 'packDays/open/messages/m1'), msg('a')));
  });

  it('a cancelled event is read-only straight away', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), event(-5, { status: 'cancelled' })));
    await assertFails(post(google('a'), 'a'));
  });

  it('a muted member cannot post; a removed member (off the RSVP list) cannot read or post', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), event(-5, { attendeeUids: ['host', 'a'] })));
    await seed((db) => setDoc(doc(db, 'packDays/e1/chatControl/state'), { mutedUids: ['a'], removedUids: ['b'] }));
    await seed((db) => setDoc(doc(db, 'packDays/e1/messages/m0'), { fromUserId: 'host', text: 'hi', kind: 'text' }));
    await assertFails(post(google('a'), 'a'));
    await assertSucceeds(getDoc(doc(google('a'), 'packDays/e1/messages/m0')));
    await assertFails(post(google('b'), 'b'));
    await assertFails(getDoc(doc(google('b'), 'packDays/e1/messages/m0')));
  });

  it('photos need a real URL and an event that has started', async () => {
    const photo = (eventId, uid, bucket = 'godoggydate.firebasestorage.app') =>
      `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/packDays%2F${eventId}%2Fphotos%2F${uid}%2F1.jpg?alt=media&token=t`;
    const url = photo('started', 'a');
    await seed((db) => setDoc(doc(db, 'packDays/started'), event(1)));
    await seed((db) => setDoc(doc(db, 'packDays/future'), event(-5)));
    await assertSucceeds(setDoc(doc(google('a'), 'packDays/started/messages/p1'), msg('a', { kind: 'photo', text: '', photoUrl: url })));
    await assertFails(setDoc(doc(google('a'), 'packDays/started/messages/p2'), msg('a', { kind: 'photo', text: '', photoUrl: 'javascript:1' })));
    await assertFails(setDoc(doc(google('a'), 'packDays/started/messages/p3'), msg('a', { kind: 'photo', text: '' })));
    await assertFails(setDoc(doc(google('a'), 'packDays/started/messages/p4'), msg('a', { kind: 'text', photoUrl: url })));
    await assertFails(setDoc(doc(google('a'), 'packDays/future/messages/p5'), msg('a', { kind: 'photo', text: '', photoUrl: photo('future', 'a') })));
    // Only this project's bucket, this event's album and the sender's own folder.
    const bad = [
      'https://example.com/x.jpg',
      photo('started', 'a', 'attacker.appspot.com'),
      photo('future', 'a'),
      photo('started', 'b'),
      `https://example.com/?u=${url}`,
      url.replace('%2F1.jpg', '%2F..%2F1.jpg'),
    ];
    for (const [i, photoUrl] of bad.entries()) {
      await assertFails(setDoc(doc(google('a'), `packDays/started/messages/bad${i}`), msg('a', { kind: 'photo', text: '', photoUrl })));
    }
  });

  it('chatControl is readable by members and writable by no client (host tools are a callable)', async () => {
    await seed((db) => setDoc(doc(db, 'packDays/e1'), event(-5)));
    await seed((db) => setDoc(doc(db, 'packDays/e1/chatControl/state'), { pinned: null }));
    await assertSucceeds(getDoc(doc(google('a'), 'packDays/e1/chatControl/state')));
    await assertFails(getDoc(doc(google('mallory'), 'packDays/e1/chatControl/state')));
    await assertFails(setDoc(doc(google('host'), 'packDays/e1/chatControl/state'), { mutedUids: ['a'] }));
  });

  it('a report can name the single chat message it is about', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'reports/r1'), {
      reporterId: 'a', targetUserId: 'b', reason: 'inappropriate', source: 'packday', eventId: 'e1', messageId: 'm1',
    }));
    await assertFails(setDoc(doc(google('a'), 'reports/r2'), {
      reporterId: 'a', targetUserId: 'b', reason: 'inappropriate', source: 'packday', eventId: 'e1', messageId: text(200),
    }));
  });
});

// ── City feed posts: live reads only, server writes only ──────────────────────
describe('cityPosts', () => {
  const live = () => ({ authorUid: 'a', city: 'Ann Arbor', template: 'ask', text: 'Vet?', expiresAtMs: Date.now() + 3600_000 });

  it('signed-in members read posts (expiry is a query filter); signed-out cannot', async () => {
    await seed((db) => setDoc(doc(db, 'cityPosts/p1'), live()));
    await assertSucceeds(getDoc(doc(google('b'), 'cityPosts/p1')));
    await assertFails(getDoc(doc(signedOut(), 'cityPosts/p1')));
    await assertSucceeds(getDocs(query(collection(google('b'), 'cityPosts'), where('city', '==', 'Ann Arbor'), where('expiresAtMs', '>', Date.now()))));
  });

  it('nobody writes posts, counters or digest markers from a client', async () => {
    await assertFails(setDoc(doc(google('a'), 'cityPosts/p3'), live()));
    await seed((db) => setDoc(doc(db, 'cityPosts/p1'), live()));
    await assertFails(updateDoc(doc(google('a'), 'cityPosts/p1'), { expiresAtMs: Date.now() + 99 * 3600_000 }));
    await assertFails(deleteDoc(doc(google('b'), 'cityPosts/p1')));
    await assertFails(setDoc(doc(google('a'), 'pushCounters/a_2026-01-01'), { count: 0 }));
    await assertFails(getDoc(doc(google('a'), 'pushCounters/a_2026-01-01')));
    await assertFails(setDoc(doc(google('a'), 'cityFeedDigests/x'), {}));
  });

  it('a report can name the post it is about', async () => {
    await assertSucceeds(setDoc(doc(google('a'), 'reports/rp1'), {
      reporterId: 'a', targetUserId: 'b', reason: 'spam', source: 'cityfeed', postId: 'p1',
    }));
    await assertSucceeds(setDoc(doc(google('a'), 'reports/rp2'), {
      reporterId: 'a', targetUserId: 'b', reason: 'spam', source: 'cityfeed', postId: 'p1', messageId: 'r1',
    }));
  });

  it('Past posts and their replies: only the author reads, nobody writes', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'cityPastPosts/q1'), { ...live(), expiresAtMs: 1 });
      await setDoc(doc(db, 'cityPastPosts/q1/cityReplies/r1'), { uid: 'c', text: 'Hi', createdAtMs: 1 });
    });
    const posts = (db) => collection(db, 'cityPastPosts');
    const replies = (db) => query(collection(db, 'cityPastPosts/q1/cityReplies'), orderBy('createdAtMs', 'asc'), limit(100));
    await assertSucceeds(getDoc(doc(google('a'), 'cityPastPosts/q1')));
    await assertSucceeds(getDocs(query(posts(google('a')), where('authorUid', '==', 'a'))));
    await assertSucceeds(getDocs(replies(google('a'))));
    for (const db of [google('b'), signedOut()]) {
      await assertFails(getDoc(doc(db, 'cityPastPosts/q1')));
      await assertFails(getDocs(query(posts(db), where('authorUid', '==', 'a'))));
      await assertFails(getDocs(posts(db)));
      await assertFails(getDocs(replies(db)));
    }
    await assertFails(setDoc(doc(google('a'), 'cityPastPosts/q2'), live()));
    await assertFails(updateDoc(doc(google('a'), 'cityPastPosts/q1'), { text: 'edited' }));
    await assertFails(deleteDoc(doc(google('a'), 'cityPastPosts/q1')));
    await assertFails(deleteDoc(doc(google('a'), 'cityPastPosts/q1/cityReplies/r1')));
  });

  const answer = (uid, visibility) => ({ uid, kind: 'k', visibility, postId: 'p1', postAuthorUid: 'a', createdAtMs: Date.now() });
  const mine = (db, uid) => doc(db, `cityPosts/p1/cityResponses/${uid}`);
  const answers = (db) => collection(db, 'cityPosts/p1/cityResponses');
  const seedAnswers = () => seed(async (db) => {
    await setDoc(doc(db, 'cityPosts/p1'), live());
    await setDoc(mine(db, 'c'), answer('c', 'everyone'));
    await setDoc(mine(db, 'd'), answer('d', 'author'));
    await setDoc(mine(db, 'e'), answer('e', 'none'));
  });
  const forAuthor = (db, uid) => query(answers(db), where('postAuthorUid', '==', uid), where('visibility', '==', 'author'));
  const ids = async (q) => (await assertSucceeds(getDocs(q))).docs.map((d) => d.id);

  it('answers: public ones are open to members; private ones are not', async () => {
    await seedAnswers();
    assert.deepEqual(await ids(query(answers(google('b')), where('visibility', '==', 'everyone'))), ['c']);
    await assertSucceeds(getDoc(mine(google('b'), 'c')));
    await assertFails(getDoc(mine(google('b'), 'd')));
    await assertFails(getDoc(mine(google('b'), 'e')));
    await assertFails(getDocs(answers(google('b'))));
  });

  it('answers: a member always gets their own, even before answering', async () => {
    await seedAnswers();
    await assertSucceeds(getDoc(mine(google('d'), 'd')));
    await assertSucceeds(getDoc(mine(google('e'), 'e')));
    const none = await assertSucceeds(getDoc(mine(google('b'), 'b')));
    assert.equal(none.exists(), false);
    await assertFails(getDoc(mine(google('b'), 'nobody')));
  });

  it("answers: the post author lists the 'author' ones and nobody else can", async () => {
    await seedAnswers();
    assert.deepEqual(await ids(forAuthor(google('a'), 'a')), ['d']);
    await assertSucceeds(getDoc(mine(google('a'), 'd')));
    await assertFails(getDoc(mine(google('a'), 'e')));
    await assertFails(getDocs(forAuthor(google('b'), 'a')));
    await assertFails(getDocs(query(answers(google('b')), where('visibility', '==', 'author'))));
  });

  it('answers: signed-out cannot read and no client writes', async () => {
    await seedAnswers();
    await assertFails(getDoc(mine(signedOut(), 'c')));
    await assertFails(getDocs(query(answers(signedOut()), where('visibility', '==', 'everyone'))));
    for (const uid of ['a', 'b', 'c']) {
      await assertFails(setDoc(mine(google(uid), uid === 'c' ? 'f' : uid), answer(uid, 'everyone')));
      await assertFails(updateDoc(mine(google(uid), 'c'), { visibility: 'none' }));
      await assertFails(deleteDoc(mine(google(uid), 'c')));
    }
    await assertFails(setDoc(mine(google('c'), 'c'), answer('c', 'everyone')));
  });
  it('the feed, tile count and Mine post queries', async () => {
    await seed((db) => setDoc(doc(db, 'cityPosts/p1'), { ...live(), createdAtMs: 1, activityAtMs: 1 }));
    const posts = collection(google('b'), 'cityPosts');
    const city = where('city', '==', 'Ann Arbor');
    const ask = where('template', '==', 'ask');
    const alive = where('expiresAtMs', '>', Date.now());
    for (const q of [
      query(posts, city, orderBy('activityAtMs', 'desc'), limit(20)),
      query(posts, city, ask, orderBy('createdAtMs', 'desc'), limit(20)),
      query(posts, city, where('authorUid', 'in', ['a', 'x'])),
      query(posts, where('authorUid', '==', 'a')),
    ]) assert.deepEqual(await ids(q), ['p1']);
    for (const q of [query(posts, city, alive), query(posts, city, ask, alive), query(posts, city, ask, where('createdAtMs', '>', 0))]) {
      assert.equal((await assertSucceeds(getCountFromServer(q))).data().count, 1);
    }
  });

  const reply = (uid) => ({ uid, dogName: 'Mochi', text: 'See you there', postId: 'p1', createdAtMs: Date.now() });
  const replyAt = (db, id) => doc(db, `cityPosts/p1/cityReplies/${id}`);
  const seedReply = () => seed(async (db) => {
    await setDoc(doc(db, 'cityPosts/p1'), live());
    await setDoc(replyAt(db, 'r1'), reply('c'));
  });

  it('replies: members read them; signed-out cannot', async () => {
    await seedReply();
    const list = (db) => query(collection(db, 'cityPosts/p1/cityReplies'), orderBy('createdAtMs', 'asc'), limit(100));
    assert.deepEqual(await ids(list(google('b'))), ['r1']);
    await assertSucceeds(getDoc(replyAt(google('b'), 'r1')));
    await assertFails(getDocs(list(signedOut())));
    await assertFails(getDoc(replyAt(signedOut(), 'r1')));
  });

  it('replies: no client writes, not even the replier or the poster', async () => {
    await seedReply();
    for (const uid of ['a', 'b', 'c']) {
      await assertFails(setDoc(replyAt(google(uid), `new-${uid}`), reply(uid)));
      await assertFails(updateDoc(replyAt(google(uid), 'r1'), { text: 'edited' }));
      await assertFails(deleteDoc(replyAt(google(uid), 'r1')));
    }
  });

  const acrossReplies = (db, uid) => getDocs(query(collectionGroup(db, 'cityReplies'),
    where('uid', '==', uid), orderBy('createdAtMs', 'desc'), limit(100)));

  it('Mine: a member lists their own replies across posts', async () => {
    await seedReply();
    assert.equal((await assertSucceeds(acrossReplies(google('c'), 'c'))).size, 1);
  });

  it('Mine: nobody lists another member’s replies or the whole group', async () => {
    await seedReply();
    await assertFails(acrossReplies(google('b'), 'c'));
    await assertFails(getDocs(collectionGroup(google('b'), 'cityReplies')));
    await assertFails(acrossReplies(signedOut(), 'c'));
  });

  const across = (db, uid) => query(collectionGroup(db, 'cityResponses'), where('uid', '==', uid), limit(50));

  it('Mine: a member lists their own answers across posts, whatever the visibility', async () => {
    await seedAnswers();
    await seed((db) => setDoc(doc(db, 'cityPosts/p2/cityResponses/d'), { ...answer('d', 'none'), postId: 'p2' }));
    for (const uid of ['c', 'd', 'e']) await assertSucceeds(getDocs(across(google(uid), uid)));
    assert.equal((await getDocs(across(google('d'), 'd'))).size, 2);
    assert.equal((await assertSucceeds(getDocs(across(google('b'), 'b')))).size, 0);
  });

  it("Mine: nobody lists another member's answers or the whole group", async () => {
    await seedAnswers();
    await assertFails(getDocs(across(google('d'), 'c')));
    await assertFails(getDocs(across(google('a'), 'd'))); // the post author included
    await assertFails(getDocs(across(signedOut(), 'c')));
    await assertFails(getDocs(collectionGroup(google('d'), 'cityResponses')));
    await assertFails(getDocs(query(collectionGroup(google('d'), 'cityResponses'), where('visibility', '==', 'everyone'))));
  });

  it('daily quotas are closed to clients, even their owner', async () => {
    await seed((db) => setDoc(doc(db, 'cityQuotas/b_2026-11-29'), { uid: 'b', day: '2026-11-29', replies: 1, answers: 0 }));
    const own = doc(google('b'), 'cityQuotas/b_2026-11-29');
    await assertFails(getDoc(own));
    await assertFails(getDocs(query(collection(google('b'), 'cityQuotas'), where('uid', '==', 'b'))));
    await assertFails(setDoc(own, { replies: 0 }));
    await assertFails(deleteDoc(own));
  });
});

// ── Pack groups are written by the server only ────────────────────────────────
describe('cityChats', () => {
  const seedChat = () => seed(async (db) => {
    await setDoc(doc(db, 'cityChats/c1'), { postId: 'p1', memberUids: ['a', 'm'], endedAtMs: 0, expiresAtMs: Date.now() + 3600_000 });
    await setDoc(doc(db, 'cityChats/c1/messages/x1'), { uid: 'a', dogName: 'Otis', text: 'Hi', createdAtMs: 1 });
  });

  it('only the two members read the chat and its messages', async () => {
    await seedChat();
    await assertSucceeds(getDoc(doc(google('m'), 'cityChats/c1')));
    await assertSucceeds(getDocs(collection(google('m'), 'cityChats/c1/messages')));
    await assertFails(getDoc(doc(google('z'), 'cityChats/c1')));
    await assertFails(getDocs(collection(google('z'), 'cityChats/c1/messages')));
    await assertFails(getDoc(doc(signedOut(), 'cityChats/c1')));
  });

  it('a member lists only their own chats', async () => {
    await seedChat();
    await assertSucceeds(getDocs(query(collection(google('m'), 'cityChats'), where('memberUids', 'array-contains', 'm'))));
    await assertFails(getDocs(query(collection(google('m'), 'cityChats'), where('memberUids', 'array-contains', 'a'))));
  });

  it('no client writes a chat or a message', async () => {
    await seedChat();
    await assertFails(setDoc(doc(google('a'), 'cityChats/c2'), { postId: 'p1', memberUids: ['a', 'm'] }));
    await assertFails(updateDoc(doc(google('a'), 'cityChats/c1'), { endedAtMs: 0 }));
    await assertFails(deleteDoc(doc(google('a'), 'cityChats/c1')));
    await assertFails(setDoc(doc(google('a'), 'cityChats/c1/messages/x2'), { uid: 'a', text: 'Hi', createdAtMs: 2 }));
    await assertFails(updateDoc(doc(google('a'), 'cityChats/c1/messages/x1'), { text: 'Edited' }));
    await assertFails(deleteDoc(doc(google('m'), 'cityChats/c1/messages/x1')));
  });

  it('a report can name the private chat it is about', async () => {
    const report = (chatId) => ({ reporterId: 'a', targetUserId: 'm', reason: 'spam', source: 'cityChat', chatId });
    await assertSucceeds(setDoc(doc(google('a'), 'reports/rc1'), report('c1')));
    await assertFails(setDoc(doc(google('a'), 'reports/rc2'), report(text(129))));
  });
});

describe('packGroups', () => {
  it('signed-in members read them; nobody writes from a client', async () => {
    await seed((db) => setDoc(doc(db, 'packGroups/g1'), { name: 'Riverside Sunday Pack', hostUid: 'a', memberUids: ['a'] }));
    await assertSucceeds(getDoc(doc(google('b'), 'packGroups/g1')));
    await assertFails(getDoc(doc(signedOut(), 'packGroups/g1')));
    await assertFails(setDoc(doc(google('b'), 'packGroups/g2'), { name: 'Mine', hostUid: 'b', memberUids: ['b'] }));
    // Not even the host can edit directly, or add themselves to someone else's list.
    await assertFails(updateDoc(doc(google('a'), 'packGroups/g1'), { status: 'paused' }));
    await assertFails(updateDoc(doc(google('b'), 'packGroups/g1'), { memberUids: ['a', 'b'] }));
    await assertFails(deleteDoc(doc(google('a'), 'packGroups/g1')));
  });

  it('has no group chat yet (default deny)', async () => {
    await assertFails(setDoc(doc(google('a'), 'packGroups/g1/messages/m1'), { text: 'hi' }));
  });
});

// ── Business booking: businesses, bookings, admins ───────────────────────────
describe('business booking', () => {
  // A listing holds no account id. Who manages it is businessManagers/{uid}: { businessId }, one per account.
  const biz = (status, over = {}) => ({ name: 'Paws Test Grooming', status, ...over });
  beforeEach(() => seed(async (db) => {
    await setDoc(doc(db, 'businesses/live1'), biz('live')); await setDoc(doc(db, 'businesses/pend1'), biz('pending'));
    await setDoc(doc(db, 'businesses/pend2'), biz('pending')); await setDoc(doc(db, 'businesses/susp1'), biz('suspended'));
    await setDoc(doc(db, 'businesses/rej1'), biz('rejected')); await setDoc(doc(db, 'businesses/pend1/private/signup'), { name: 'Dana' });
    for (const [uid, businessId] of [['m', 'pend1'], ['ms', 'susp1'], ['mr', 'rej1'], ['ml', 'live1']]) await setDoc(doc(db, `businessManagers/${uid}`), { businessId, createdAtMs: 1 });
    await setDoc(doc(db, 'bookings/b1'), { businessId: 'live1', ownerUid: 'o', dogId: 'o' }); await setDoc(doc(db, 'admins/f'), { grantedAtMs: 1 });
  }));
  it('a member reads a live business and can list the live ones, and nothing else', async () => {
    await assertSucceeds(getDoc(doc(google('o'), 'businesses/live1'))); await assertFails(getDoc(doc(google('o'), 'businesses/pend1')));
    await assertFails(getDoc(doc(signedOut(), 'businesses/live1')));
    const live = await assertSucceeds(getDocs(query(collection(google('o'), 'businesses'), where('status', '==', 'live'))));
    assert.deepEqual(live.docs.map((d) => d.id), ['live1']);
    await assertFails(getDocs(query(collection(signedOut(), 'businesses'), where('status', '==', 'live'))));
    // The collection holds pending businesses, so an unfiltered list is refused.
    await assertFails(getDocs(collection(google('o'), 'businesses')));
    await assertFails(getDocs(query(collection(google('o'), 'businesses'), where('status', '==', 'pending'))));
  });
  it('a manager reads their own business, whatever its status, and no other', async () => {
    for (const [who, id] of [['m', 'pend1'], ['ms', 'susp1'], ['mr', 'rej1'], ['ml', 'live1']]) await assertSucceeds(getDoc(doc(google(who), `businesses/${id}`)));
    // A pointer to business X does not open business Y.
    await assertFails(getDoc(doc(google('m'), 'businesses/pend2'))); await assertFails(getDoc(doc(google('m'), 'businesses/susp1')));
    await assertFails(getDoc(doc(google('ms'), 'businesses/pend1')));
    await assertFails(getDocs(query(collection(google('m'), 'businesses'), where('status', '==', 'pending'))));
  });
  it('an account with no pointer cannot read a pending, suspended or rejected business', async () => {
    for (const id of ['pend1', 'susp1', 'rej1']) await assertFails(getDoc(doc(google('nobody'), `businesses/${id}`)));
    await assertFails(getDoc(doc(signedOut(), 'businesses/pend1')));
  });
  it('a pointer is readable by its own account only, and written by nobody', async () => {
    await assertSucceeds(getDoc(doc(google('m'), 'businessManagers/m')));
    await assertFails(getDoc(doc(google('o'), 'businessManagers/m'))); await assertFails(getDoc(doc(signedOut(), 'businessManagers/m')));
    await assertFails(getDocs(collection(google('o'), 'businessManagers'))); await assertFails(getDocs(collection(google('m'), 'businessManagers')));
    await assertFails(getDocs(query(collection(google('m'), 'businessManagers'), where('businessId', '==', 'pend1'))));
    // Not even to claim a business, or to change or drop your own pointer.
    await assertFails(setDoc(doc(google('o'), 'businessManagers/o'), { businessId: 'pend1', createdAtMs: 1 }));
    await assertFails(setDoc(doc(google('m'), 'businessManagers/m'), { businessId: 'pend2', createdAtMs: 1 }));
    await assertFails(updateDoc(doc(google('m'), 'businessManagers/m'), { businessId: 'pend2' })); await assertFails(deleteDoc(doc(google('m'), 'businessManagers/m')));
  });
  it('nobody reads bookings, admins or the sign-up record from a client', async () => {
    for (const who of ['o', 'm', 'f']) for (const path of ['bookings/b1', 'admins/f', 'businesses/pend1/private/signup'])
      await assertFails(getDoc(doc(google(who), path)));
    await assertFails(getDocs(query(collection(google('o'), 'bookings'), where('ownerUid', '==', 'o'))));
  });
  it('nobody writes any of them from a client', async () => {
    await assertFails(updateDoc(doc(google('m'), 'businesses/pend1'), { status: 'live' }));
    await assertFails(setDoc(doc(google('m'), 'businesses/new1'), biz('live')));
    await assertFails(setDoc(doc(google('o'), 'bookings/b2'), { ownerUid: 'o' })); await assertFails(updateDoc(doc(google('o'), 'bookings/b1'), { status: 'confirmed' }));
    await assertFails(setDoc(doc(google('o'), 'admins/o'), { grantedAtMs: 1 })); await assertFails(deleteDoc(doc(google('f'), 'admins/f')));
  });
});
