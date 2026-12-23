// Callable tests for firebase/functions/src/cityFeed.ts. Needs the auth,
// firestore and functions emulators (project demo-godoggydate) and a built
// firebase/functions. Fresh random ids per test; the emulator is never cleared.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

const projectId = 'demo-godoggydate';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const HOUR = 60 * 60 * 1000;
const apps = [];
let env;

// The built functions run in this process too, so scheduled jobs can be fired and
// pushes captured. Pinned to the emulator before firebase-admin loads.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const adminSdk = fromFunctions('firebase-admin');
// The default app, so createCityPost's admin.auth() (account age) reaches the auth emulator.
const serverApp = adminSdk.initializeApp({ projectId });
const serverDb = serverApp.firestore();
const pushes = [];
const deletedFiles = [];
const bucketName = 'demo-godoggydate.appspot.com';
const server = fromFunctions('./lib/cityFeed.js').makeCityFeedFunctions({
  db: serverDb,
  sendLimitedPush: async (uid, payload, kind) => { pushes.push({ uid, ...payload, kind }); return true; },
  photoUrlPolicy: () => ({ buckets: [bucketName], allowEmulator: true }),
  bucket: { file: (path) => ({ delete: async () => { deletedFiles.push(path); } }) },
});
const placePushes = [];
const places = fromFunctions('./lib/places.js').makePlaceFunctions({
  db: serverDb,
  sendPushToUser: async (uid, payload) => { placePushes.push({ uid, ...payload }); },
  isBlockedEitherWay: async () => false,
});
const { deleteUserData } = fromFunctions('./lib/accountCleanup.js');
const { keepPostPhotoEvidence } = fromFunctions('./lib/cityFeed.js');
const { deleteCityChat } = fromFunctions('./lib/cityChats.js');

before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host, port: Number(port) } });
});
after(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
  await env?.cleanup();
  await serverApp.delete();
});

/** Runs `fn` against Firestore with rules off and returns its result. */
async function admin(fn) {
  let out;
  await env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore()); });
  return out;
}
const seed = (path, data) => admin((db) => setDoc(doc(db, path), data));
const read = (path) => admin(async (db) => (await getDoc(doc(db, path))).data());
const list = (path) => admin(async (db) => (await getDocs(collection(db, path))).docs.map((d) => ({ id: d.id, ...d.data() })));

function completeDog(city) {
  return {
    // Placeholders, not URLs: onDogProfileWriteModerate strips foreign photo URLs, which raced the tests.
    photos: ['_placeholder_', '_placeholder_', '_placeholder_'], name: 'Mochi', breed: 'Corgi', age: '3', sex: 'female',
    size: 'small', energyLevel: 3, temperament: ['friendly'], city, state: 'TX',
  };
}

async function member() {
  const app = initializeApp({ projectId, apiKey: 'demo-key' }, randomUUID());
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const functions = getFunctions(app);
  const [functionsHost, functionsPort] = (process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001').split(':');
  connectFunctionsEmulator(functions, functionsHost, Number(functionsPort));
  const { user } = await createUserWithEmailAndPassword(auth, `${randomUUID()}@example.test`, randomUUID());
  await seed(`dogs/${user.uid}`, completeDog('Testville'));
  const call = (name) => async (data) => (await httpsCallable(functions, name)(data)).data;
  return {
    uid: user.uid,
    reply: call('replyCityPost'),
    remove: call('removeCityReply'),
    respond: call('respondCityPost'),
    update: call('updateCityPost'),
    pick: call('pickCityPost'),
    chat: call('sendCityChat'),
  };
}

async function livePost(authorUid, over = {}) {
  const id = randomUUID();
  const now = Date.now();
  await seed(`cityPosts/${id}`, {
    authorUid, authorDogName: 'Otis', city: 'Testville', state: 'TX', template: 'walk_buddy', text: 'Walk at 6?',
    place: 'The park', claimed: false, createdAtMs: now - HOUR, activityAtMs: now - HOUR, expiresAtMs: now + 24 * HOUR,
    ...over,
  });
  return id;
}

const chatsOf = (postId) => admin(async (db) =>
  (await getDocs(query(collection(db, 'cityChats'), where('postId', '==', postId)))).docs.map((d) => ({ id: d.id, ...d.data() })));
const as = (uid) => ({ auth: { uid } });

/** A post by "Otis" with one asker ("Mochi") the poster has picked, all run in-process so pushes are captured. */
async function pickedPost(template = 'free_lend', kind = 'want') {
  // Real accounts: onDogProfileFounding deletes dogs whose uid has none.
  const [author, asker] = [(await member()).uid, (await member()).uid];
  await seed(`dogs/${author}`, { ...completeDog('Testville'), name: 'Otis' });
  const postId = await livePost(author, { template, text: 'Dog crate' });
  await server.respondCityPost.run({ postId, kind }, as(asker));
  pushes.length = 0;
  const { chatId } = await server.pickCityPost.run({ postId, uid: asker }, as(author));
  return { author, asker, postId, chatId };
}

const day = () => new Date().toISOString().slice(0, 10);
/** Like fails, for a callable run in-process. */
const refuses = (promise, code, message) =>
  assert.rejects(promise, (e) => { assert.deepEqual([e.code, e.message], [code, message]); return true; });
const fails = (promise, code, message) =>
  assert.rejects(promise, (e) => {
    // The SDK appends the HTTP status, e.g. " [400]".
    assert.deepEqual([e.code, e.message.replace(/ \[\d+\]$/, '')], [`functions/${code}`, message]);
    return true;
  });

describe('city feed replies and answers', () => {
  test('replyCityPost saves a reply, counts it and moves the post up', async () => {
    const [author, replier] = [await member(), await member()];
    const postId = await livePost(author.uid);
    const before = Date.now();
    const { replyId } = await replier.reply({ postId, text: '  See   you there ' });
    const reply = await read(`cityPosts/${postId}/cityReplies/${replyId}`);
    assert.deepEqual(reply, { uid: replier.uid, dogName: 'Mochi', text: 'See you there', postId, createdAtMs: reply.createdAtMs });
    const post = await read(`cityPosts/${postId}`);
    assert.equal(post.replyCount, 1);
    assert.deepEqual(post.lastReply,
      { id: replyId, uid: replier.uid, dogName: 'Mochi', text: 'See you there', createdAtMs: reply.createdAtMs });
    assert.ok(post.activityAtMs >= before);
    assert.equal(post.followersPushedAtMs, undefined); // nobody follows yet
    assert.equal((await read(`cityQuotas/${replier.uid}_${day()}`)).replies, 1);
  });

  test('replyCityPost refuses closed posts, links, blocked members and the 21st reply', async () => {
    const [author, replier, blocked, chatty] = [await member(), await member(), await member(), await member()];
    const postId = await livePost(author.uid);
    const closed = await livePost(author.uid, { claimed: true, closedAtMs: Date.now(), expiresAtMs: Date.now() });
    await fails(replier.reply({ postId: closed, text: 'Hello' }), 'failed-precondition', 'This post has ended.');
    await fails(replier.reply({ postId, text: 'call me 555 123 4567' }), 'invalid-argument',
      'Leave links and contact details out. Neighbors can reach you through a Pack Day or a match.');
    await fails(replier.reply({ postId: randomUUID(), text: 'Hello' }), 'not-found', 'That post is gone.');
    await fails(replier.reply({ postId, text: '   ' }), 'invalid-argument', 'Write a few words first.');
    await seed(`blocks/${author.uid}/blocked/${blocked.uid}`, {});
    await seed(`blocks/${blocked.uid}/blockedBy/${author.uid}`, {});
    await fails(blocked.reply({ postId, text: 'Hello' }), 'failed-precondition', 'You can’t reply to this post.');
    await seed(`cityQuotas/${chatty.uid}_${day()}`, { uid: chatty.uid, day: day(), replies: 20 });
    await fails(chatty.reply({ postId, text: 'Hello' }), 'resource-exhausted', 'You’ve sent 20 replies today. Try again tomorrow.');
    assert.deepEqual(await list(`cityPosts/${postId}/cityReplies`), []);
    assert.deepEqual(await list(`cityPosts/${closed}/cityReplies`), []);
  });

  test('poster is pushed on the first reply, then not again within the hour', async () => {
    const [author, replier] = [await member(), await member()];
    const postId = await livePost(author.uid);
    await author.reply({ postId, text: 'Bring water' });
    assert.equal((await read(`cityPosts/${postId}`)).pushedAtMs, undefined);
    await replier.reply({ postId, text: 'On my way' });
    const first = (await read(`cityPosts/${postId}`)).pushedAtMs;
    assert.ok(first > 0);
    await replier.reply({ postId, text: 'Running late' });
    assert.equal((await read(`cityPosts/${postId}`)).pushedAtMs, first);
  });

  test('the follower push slot is claimed only when someone can be told', async () => {
    const [author, replier, blocked] = [await member(), await member(), await member()];
    const postId = await livePost(author.uid);
    await replier.reply({ postId, text: 'Which gate?' });
    await replier.reply({ postId, text: 'Anyone?' });
    assert.equal((await read(`cityPosts/${postId}`)).followersPushedAtMs, undefined);
    const before = Date.now();
    await author.reply({ postId, text: 'North gate' });
    assert.ok((await read(`cityPosts/${postId}`)).followersPushedAtMs >= before);
    // A follower the replier has blocked doesn't count.
    const other = await livePost(author.uid);
    await seed(`cityPosts/${other}/cityResponses/${blocked.uid}`, { uid: blocked.uid, kind: 'in' });
    await seed(`blocks/${replier.uid}/blocked/${blocked.uid}`, {});
    await replier.reply({ postId: other, text: 'Hello' });
    assert.equal((await read(`cityPosts/${other}`)).followersPushedAtMs, undefined);
  });

  test('removeCityReply: only the poster, and the preview falls back', async () => {
    const [author, replier] = [await member(), await member()];
    const postId = await livePost(author.uid);
    const older = (await replier.reply({ postId, text: 'First' })).replyId;
    const newer = (await replier.reply({ postId, text: 'Second' })).replyId;
    await fails(replier.remove({ postId, replyId: newer }), 'permission-denied', 'Only the poster can remove replies.');
    assert.deepEqual(await author.remove({ postId, replyId: newer }), { ok: true });
    let post = await read(`cityPosts/${postId}`);
    assert.equal(post.replyCount, 1);
    assert.equal(post.lastReply.id, older);
    assert.equal(post.activityAtMs, post.lastReply.createdAtMs);
    await author.remove({ postId, replyId: newer }); // already gone: no second decrement
    assert.equal((await read(`cityPosts/${postId}`)).replyCount, 1);
    await author.remove({ postId, replyId: older });
    post = await read(`cityPosts/${postId}`);
    assert.equal(post.replyCount, 0);
    assert.equal('lastReply' in post, false);
    assert.equal(post.activityAtMs, post.createdAtMs);
    assert.deepEqual(await list(`cityPosts/${postId}/cityReplies`), []);
  });

  test('answers: 61st change of the day refused, removing always allowed', async () => {
    const [author, answerer] = [await member(), await member()];
    const postId = await livePost(author.uid);
    const other = await livePost(author.uid);
    await answerer.respond({ postId: other, kind: 'in' });
    assert.equal((await read(`cityQuotas/${answerer.uid}_${day()}`)).answers, 1);
    await answerer.respond({ postId: other, kind: 'in' }); // unchanged: free
    assert.equal((await read(`cityQuotas/${answerer.uid}_${day()}`)).answers, 1);
    await seed(`cityQuotas/${answerer.uid}_${day()}`, { uid: answerer.uid, day: day(), answers: 60 });
    await fails(answerer.respond({ postId, kind: 'in' }), 'resource-exhausted',
      'You’ve answered a lot today. Try again tomorrow.');
    await answerer.respond({ postId: other, kind: null });
    assert.equal((await read(`cityPosts/${other}`)).responseCounts.in, 0);
  });

  test('an answer marks the post answered and claims the poster push', async () => {
    const [author, answerer] = [await member(), await member()];
    const postId = await livePost(author.uid);
    const before = Date.now();
    await answerer.respond({ postId, kind: 'in' });
    const post = await read(`cityPosts/${postId}`);
    assert.ok(post.answeredAtMs >= before);
    assert.ok(post.pushedAtMs >= before);
  });

  test('the push for an answer nobody may see names no one', async () => {
    // A real account: onDogProfileFounding deletes dogs whose uid has none.
    const [author, answerer] = [randomUUID(), (await member()).uid];
    const postId = await livePost(author, { template: 'ask' });
    pushes.length = 0;
    await server.respondCityPost.run({ postId, kind: 'same' }, { auth: { uid: answerer } });
    assert.deepEqual(pushes.map((p) => p.body), ['A neighbor: Me too']);
  });

  test('a closed post takes a cheer, which pushes nobody', async () => {
    const [author, fan] = [await member(), await member()];
    const postId = await livePost(author.uid, { claimed: true, closedAtMs: Date.now(), expiresAtMs: Date.now() });
    assert.deepEqual(await fan.respond({ postId, kind: 'cheer' }), { counts: { cheer: 1 } });
    assert.equal((await read(`cityPosts/${postId}`)).pushedAtMs, undefined);
  });

  test('might be mine claims its own push slot, not the hourly one', async () => {
    const [author, owner] = [await member(), await member()];
    const postId = await livePost(author.uid, { template: 'found_dog' });
    await owner.respond({ postId, kind: 'mine' });
    assert.equal((await read(`cityPosts/${postId}`)).pushedAtMs, undefined);
    assert.equal((await read(`pushCounters/mine_${postId}_${owner.uid}_${day()}`)).count, 1);
  });
});

describe('city feed endings and cleanup', () => {
  test('endings set the outcome and hide the post from older builds', async () => {
    const [author, other] = [await member(), await member()];
    const ask = await livePost(author.uid, { template: 'ask' });
    await fails(other.update({ postId: ask, action: 'answered' }), 'permission-denied', 'Only the author can change this post.');
    const before = Date.now();
    assert.deepEqual(await author.update({ postId: ask, action: 'answered' }), { ok: true });
    const post = await read(`cityPosts/${ask}`);
    assert.equal(post.outcome, 'answered');
    assert.ok(post.closedAtMs >= before);
    assert.equal(post.claimed, true);
    assert.ok(post.expiresAtMs <= Date.now());
    assert.equal(post.activityAtMs, post.closedAtMs);
    assert.deepEqual(await author.update({ postId: ask, action: 'close' }), { ok: true });
    assert.deepEqual(await read(`cityPosts/${ask}`), post);

    const headsUp = await livePost(author.uid, { template: 'heads_up' });
    await author.update({ postId: headsUp, action: 'all_clear' });
    assert.equal((await read(`cityPosts/${headsUp}`)).outcome, 'all_clear');
    const walk = await livePost(author.uid);
    await fails(author.update({ postId: walk, action: 'answered' }), 'invalid-argument', 'That doesn’t fit this post.');
    await author.update({ postId: walk, action: 'cancel' });
    assert.equal((await read(`cityPosts/${walk}`)).outcome, 'cancelled');
    const expired = await livePost(author.uid, { expiresAtMs: Date.now() - 1 });
    await fails(author.update({ postId: expired, action: 'close' }), 'failed-precondition', 'This post has already ended.');
    await fails(author.update({ postId: walk, action: 'gift' }), 'invalid-argument', 'Invalid request.');
  });

  test('claim from older builds closes the post', async () => {
    const author = await member();
    const postId = await livePost(author.uid, { template: 'free_lend' });
    await author.update({ postId, action: 'claim' });
    assert.equal((await read(`cityPosts/${postId}`)).outcome, 'closed');
  });

  test('a closed post takes a cheer and no new answers', async () => {
    const [author, fan] = [await member(), await member()];
    const postId = await livePost(author.uid, { template: 'ask' });
    await author.update({ postId, action: 'close' });
    assert.equal((await fan.respond({ postId, kind: 'cheer' })).counts.cheer, 1);
    assert.equal((await read(`cityPosts/${postId}`)).responseCounts.cheer, 1);
    await fails(fan.respond({ postId, kind: 'same' }), 'failed-precondition', 'This post has ended.');
    await fails(fan.reply({ postId, text: 'Hello' }), 'failed-precondition', 'This post has ended.');
  });

  test('delete removes replies too', async () => {
    const [author, replier] = [await member(), await member()];
    const postId = await livePost(author.uid);
    await replier.reply({ postId, text: 'See you' });
    await replier.respond({ postId, kind: 'in' });
    await author.update({ postId, action: 'delete' });
    assert.equal(await read(`cityPosts/${postId}`), undefined);
    assert.deepEqual(await list(`cityPosts/${postId}/cityReplies`), []);
    assert.deepEqual(await list(`cityPosts/${postId}/cityResponses`), []);
  });

  test('cancelling a walk tells everyone who is in, once, except blocked members', async () => {
    const [author, going, blocked] = [randomUUID(), randomUUID(), randomUUID()];
    const postId = await livePost(author);
    for (const uid of [going, blocked]) await seed(`cityPosts/${postId}/cityResponses/${uid}`, { uid, kind: 'in' });
    await seed(`blocks/${author}/blockedBy/${blocked}`, {});
    pushes.length = 0;
    for (let i = 0; i < 2; i += 1) await server.updateCityPost.run({ postId, action: 'cancel' }, { auth: { uid: author } });
    assert.deepEqual(pushes, [{
      uid: going, kind: 'reminder', title: 'Walk cancelled', body: 'Otis’s walk at The park is off.',
      data: { type: 'cityPost', postId, link: `https://godoggydate.com/app/pack/post/${postId}` },
    }]);
  });

  test('hourly cleanup: old quotas, ends-tomorrow push once, activity backfill', async () => {
    const author = randomUUID();
    const soon = Date.now() + 23 * HOUR;
    const ending = await livePost(author, { template: 'free_lend', expiresAtMs: soon });
    const wrongKind = await livePost(author, { expiresAtMs: soon });
    const closed = await livePost(author, { template: 'sitter_swap', expiresAtMs: soon, closedAtMs: Date.now() });
    const later = await livePost(author, { template: 'free_lend', expiresAtMs: Date.now() + 30 * HOUR });
    const unfilled = randomUUID();
    await seed(`cityPosts/${unfilled}`, { authorUid: author, template: 'ask', createdAtMs: 5, expiresAtMs: Date.now() + HOUR });
    const undated = randomUUID();
    await seed(`cityPosts/${undated}`, { authorUid: author, template: 'ask', expiresAtMs: Date.now() + HOUR });
    const oldDay = new Date(Date.now() - 3 * 24 * HOUR).toISOString().slice(0, 10);
    await seed(`cityQuotas/${author}_${oldDay}`, { uid: author, day: oldDay, replies: 1 });
    await seed(`cityQuotas/${author}_${day()}`, { uid: author, day: day(), replies: 1 });
    pushes.length = 0;
    await server.cleanupCityFeed.run({}, {});
    await server.cleanupCityFeed.run({}, {});
    assert.deepEqual(pushes.filter((p) => p.uid === author), [{
      uid: author, kind: 'social', title: 'Your post ends tomorrow',
      body: 'Is your Up for Grabs post sorted? Close it, or let it run.',
      data: { type: 'cityPost', postId: ending, link: `https://godoggydate.com/app/pack/post/${ending}` },
    }]);
    assert.ok((await read(`cityPosts/${ending}`)).endingPushedAtMs > 0);
    for (const id of [wrongKind, closed, later]) assert.equal((await read(`cityPosts/${id}`)).endingPushedAtMs, undefined);
    assert.equal((await read(`cityPosts/${unfilled}`)).activityAtMs, 5);
    assert.equal((await read(`cityPosts/${undated}`)).activityAtMs, undefined);
    assert.equal(await read(`cityQuotas/${author}_${oldDay}`), undefined);
    assert.ok(await read(`cityQuotas/${author}_${day()}`));
  });

  test('hourly cleanup moves an ended post to Past without its place, walk time or answers', async () => {
    const author = randomUUID();
    const walk = { startsAtMs: 5, localDate: '2026-12-05', localTime: '09:00', text: 'Sat 9:00 AM', expiresAtMs: Date.now() - 1 };
    const ended = await livePost(author, walk);
    await seed(`cityPosts/${ended}/cityReplies/r1`, { uid: 'm', dogName: 'Mochi', text: 'In', createdAtMs: 1 });
    await seed(`cityPosts/${ended}/cityResponses/m`, { uid: 'm', kind: 'in' });
    const justClosed = await livePost(author, { closedAtMs: Date.now() - HOUR, expiresAtMs: Date.now() - HOUR });
    await server.cleanupCityFeed.run({}, {});
    await server.cleanupCityFeed.run({}, {});
    assert.equal(await read(`cityPosts/${ended}`), undefined);
    assert.deepEqual(await list(`cityPosts/${ended}/cityReplies`), []);
    assert.deepEqual(await list(`cityPosts/${ended}/cityResponses`), []);
    const past = await read(`cityPastPosts/${ended}`);
    assert.deepEqual([past.past, past.place, past.text, past.startsAtMs, past.localDate, past.localTime],
      [true, '', '', undefined, undefined, undefined]);
    assert.deepEqual((await list(`cityPastPosts/${ended}/cityReplies`)).map((r) => r.id), ['r1']);
    assert.deepEqual(await list(`cityPastPosts/${ended}/cityResponses`), []);
    // Neighbors still see a closed post for a day.
    assert.ok(await read(`cityPosts/${justClosed}`));
  });

  test('Past posts go after 30 days, or at once when their author deletes them', async () => {
    const [author, stranger] = [await member(), await member()];
    const [old, recent] = [randomUUID(), randomUUID()];
    for (const [id, age] of [[old, 31], [recent, 29]]) {
      await seed(`cityPastPosts/${id}`, { authorUid: author.uid, past: true, expiresAtMs: Date.now() - age * 24 * HOUR });
      await seed(`cityPastPosts/${id}/cityReplies/r1`, { uid: stranger.uid, text: 'Hi', createdAtMs: 1 });
    }
    await server.cleanupCityFeed.run({}, {});
    assert.equal(await read(`cityPastPosts/${old}`), undefined);
    assert.deepEqual(await list(`cityPastPosts/${old}/cityReplies`), []);
    assert.ok(await read(`cityPastPosts/${recent}`));
    await fails(stranger.update({ postId: recent, action: 'delete' }), 'permission-denied', 'Only the author can change this post.');
    await author.update({ postId: recent, action: 'delete' });
    assert.equal(await read(`cityPastPosts/${recent}`), undefined);
    assert.deepEqual(await list(`cityPastPosts/${recent}/cityReplies`), []);
  });

  test('account deletion removes Past posts, and the leaver’s replies and name on others’', async () => {
    const [leaver, other] = [randomUUID(), randomUUID()];
    const [mine, theirs] = [randomUUID(), randomUUID()];
    await seed(`cityPastPosts/${mine}`, { authorUid: leaver, expiresAtMs: Date.now() });
    await seed(`cityPastPosts/${theirs}`, {
      authorUid: other, expiresAtMs: Date.now(), replyCount: 1, giftedTo: { uid: leaver, dogName: 'Mochi' },
    });
    await seed(`cityPastPosts/${theirs}/cityReplies/r1`, { uid: leaver, text: 'Hi', createdAtMs: 1 });
    const deps = { db: serverDb, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {} };
    await deleteUserData(deps, leaver);
    assert.equal(await read(`cityPastPosts/${mine}`), undefined);
    assert.deepEqual(await list(`cityPastPosts/${theirs}/cityReplies`), []);
    const post = await read(`cityPastPosts/${theirs}`);
    assert.deepEqual([post.replyCount, post.giftedTo], [0, undefined]);
  });

  test('account deletion clears check-ins, helping marks, chat lists and other people’s blocks', async () => {
    const [leaver, other] = [randomUUID(), randomUUID()];
    const [eventId, alertId] = [randomUUID(), randomUUID()];
    await seed(`packDays/${eventId}`, { hostUid: other, attendeeUids: [other], status: 'open' });
    await seed(`packDays/${eventId}/checkins/${leaver}`, { uid: leaver, dogId: leaver, method: 'qr', at: new Date() });
    await seed(`packDays/${eventId}/checkins/${other}`, { uid: other, dogId: other, method: 'qr', at: new Date() });
    await seed(`packDays/${eventId}/chatControl/state`, { mutedUids: [leaver, other], removedUids: [leaver] });
    // Already notified, so onLostAlertCreated leaves it be (with no dog for `other` it deletes the alert, which raced this test).
    await seed(`lostAlerts/${alertId}`, { ownerId: other, status: 'active', notifiedAt: new Date() });
    await seed(`lostAlerts/${alertId}/helpers/${leaver}`, { createdAt: new Date() });
    await seed(`lostAlerts/${alertId}/helpers/${other}`, { createdAt: new Date() });
    await seed(`blocks/${other}/blocked/${leaver}`, { targetUserId: leaver });
    await seed(`blocks/${leaver}/blockedBy/${other}`, { createdAt: new Date() });
    const deps = { db: serverDb, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {} };
    await deleteUserData(deps, leaver, { dryRun: true });
    assert.ok(await read(`packDays/${eventId}/checkins/${leaver}`));
    await deleteUserData(deps, leaver);
    assert.deepEqual((await list(`packDays/${eventId}/checkins`)).map((c) => c.id), [other]);
    const control = await read(`packDays/${eventId}/chatControl/state`);
    assert.deepEqual([control.mutedUids, control.removedUids], [[other], []]);
    assert.deepEqual((await list(`lostAlerts/${alertId}/helpers`)).map((h) => h.id), [other]);
    // Blocks against the leaver stay, in case the same uid signs back in.
    assert.ok(await read(`blocks/${other}/blocked/${leaver}`));
    assert.ok(await read(`blocks/${leaver}/blockedBy/${other}`));
  });

  test('account deletion takes the member’s replies off other posts', async () => {
    const [author, leaver] = [await member(), await member()];
    const postId = await livePost(author.uid);
    const kept = (await author.reply({ postId, text: 'North gate' })).replyId;
    await leaver.reply({ postId, text: 'On my way' });
    const deps = { db: serverDb, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {} };
    await deleteUserData(deps, leaver.uid, { dryRun: true });
    assert.equal((await list(`cityPosts/${postId}/cityReplies`)).length, 2);
    await deleteUserData(deps, leaver.uid);
    assert.deepEqual((await list(`cityPosts/${postId}/cityReplies`)).map((r) => r.id), [kept]);
    const post = await read(`cityPosts/${postId}`);
    assert.equal(post.replyCount, 1);
    assert.equal(post.lastReply.id, kept);
  });

  test('a report on a reply keeps the post and the reply as evidence', async () => {
    const [author, replier] = [await member(), await member()];
    const postId = await livePost(author.uid);
    const { replyId } = await replier.reply({ postId, text: 'Rude words' });
    const reportId = randomUUID();
    await seed(`reports/${reportId}`, {
      reporterId: author.uid, targetUserId: replier.uid, reason: 'spam', source: 'cityfeed', postId, messageId: replyId,
    });
    let evidence;
    for (let i = 0; i < 100 && !evidence; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      evidence = await read(`safetyEvidence/${reportId}`);
    }
    assert.equal(evidence?.cityPost?.text, 'Walk at 6?');
    assert.equal(evidence.cityReply.text, 'Rude words');
    assert.equal(evidence.cityReply.id, replyId);
  });
});

describe('lost dog sighting reports', () => {
  /** An alert with two sightings; a found one, so no notification is sent. */
  async function alertWithSightings() {
    const [owner, alertId, spam, real] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await seed(`lostAlerts/${alertId}`, { ownerId: owner, dogName: 'Pepper', status: 'found' });
    await seed(`lostAlerts/${alertId}/sightings/${spam}`, { message: 'Cheap watches here', createdAt: new Date() });
    await seed(`lostAlerts/${alertId}/sightings/${real}`, { message: 'By the creek at noon', createdAt: new Date() });
    return { owner, alertId, spam, real };
  }
  async function evidenceFor(reportId) {
    let evidence;
    for (let i = 0; i < 100 && !evidence; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      evidence = await read(`safetyEvidence/${reportId}`);
    }
    return evidence;
  }

  test('the owner reporting a sighting keeps a copy and takes it off their list', async () => {
    const a = await alertWithSightings();
    const reportId = randomUUID();
    await seed(`reports/${reportId}`, {
      reporterId: a.owner, targetUserId: `sighting_${a.spam}`, reason: 'spam', source: 'lost', lostAlertId: a.alertId, messageId: a.spam,
    });
    const evidence = await evidenceFor(reportId);
    assert.equal(evidence?.lostSighting?.message, 'Cheap watches here');
    let left = await read(`lostAlerts/${a.alertId}/sightings/${a.spam}`);
    for (let i = 0; i < 50 && left; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      left = await read(`lostAlerts/${a.alertId}/sightings/${a.spam}`);
    }
    assert.equal(left, undefined);
    assert.equal((await read(`lostAlerts/${a.alertId}/sightings/${a.real}`)).message, 'By the creek at noon');
  });

  test('the owner reporting the member who sent a sighting keeps the sighting', async () => {
    const a = await alertWithSightings();
    const reportId = randomUUID();
    await seed(`reports/${reportId}`, {
      reporterId: a.owner, targetUserId: randomUUID(), reason: 'harassment', source: 'lost', lostAlertId: a.alertId, messageId: a.real,
    });
    assert.equal((await evidenceFor(reportId))?.lostSighting?.message, 'By the creek at noon');
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal((await read(`lostAlerts/${a.alertId}/sightings/${a.real}`)).message, 'By the creek at noon');
  });

  test('anyone else reporting a sighting removes nothing', async () => {
    const a = await alertWithSightings();
    const reportId = randomUUID();
    await seed(`reports/${reportId}`, {
      reporterId: randomUUID(), targetUserId: `sighting_${a.spam}`, reason: 'spam', source: 'lost', lostAlertId: a.alertId, messageId: a.spam,
    });
    assert.equal((await evidenceFor(reportId))?.lostSighting?.message, 'Cheap watches here');
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal((await read(`lostAlerts/${a.alertId}/sightings/${a.spam}`)).message, 'Cheap watches here');
  });
});

describe('place reports', () => {
  const longId = `austin-tx__park__${'a'.repeat(180)}`;
  for (const [shape, fields] of [
    ['with placeId', { targetUserId: 'place', placeId: longId }],
    ['from an older build', { targetUserId: 'austin-tx__vet__patel' }],
  ]) {
    test(`a place report ${shape} logs the place`, async () => {
      const reportId = randomUUID();
      await seed(`reports/${reportId}`, { reporterId: randomUUID(), reason: 'inappropriate', source: 'place', ...fields });
      let logged;
      for (let i = 0; i < 100 && !logged; i += 1) {
        await new Promise((r) => setTimeout(r, 200));
        logged = await read(`moderationLog/report_${reportId}`);
      }
      assert.equal(logged?.placeId, fields.placeId ?? fields.targetUserId);
    });
  }
});

describe('picks and private chats', () => {
  const chatData = (chatId) => ({ type: 'cityChat', chatId, link: `https://godoggydate.com/app/pack/chats/${chatId}` });

  test('picking opens a chat and marks the post claimed without a name', async () => {
    const { author, asker, postId, chatId } = await pickedPost();
    const chat = await read(`cityChats/${chatId}`);
    const post = await read(`cityPosts/${postId}`);
    assert.deepEqual(chat.memberUids, [author, asker]);
    assert.deepEqual([chat.postId, chat.template, chat.postText, chat.posterUid, chat.posterDogName, chat.pickedUid, chat.pickedDogName],
      [postId, 'free_lend', 'Dog crate', author, 'Otis', asker, 'Mochi']);
    assert.equal(chat.endedAtMs, 0);
    assert.equal(chat.expiresAtMs - chat.pickedAtMs, 7 * 24 * HOUR);
    assert.equal(chat.postExpiresAtMs, post.expiresAtMs);
    assert.ok(post.pickedAtMs > 0);
    assert.equal(post.chatId, chatId);
    assert.equal(JSON.stringify(post).includes(asker), false);
    assert.deepEqual(pushes, [{
      uid: asker, kind: 'direct', title: 'You’ve been picked',
      body: 'Otis’s human picked you for their Up for Grabs post. Say hi in your private chat. You can also open godoggydate.com.', data: chatData(chatId),
    }]);
  });

  test('pick refusals', async () => {
    const members = [];
    for (let i = 0; i < 6; i += 1) members.push(await member());
    const [author, asker, other, seen, blocker, blockee] = members;
    const postId = await livePost(author.uid, { template: 'free_lend' });
    await asker.respond({ postId, kind: 'want' });
    await fails(other.pick({ postId, uid: asker.uid }), 'permission-denied', 'Only the poster can pick.');
    await fails(author.pick({ postId, uid: author.uid }), 'invalid-argument', 'Pick someone else.');
    const ask = await livePost(author.uid, { template: 'ask' });
    await fails(author.pick({ postId: ask, uid: asker.uid }), 'invalid-argument', 'This post doesn’t take a pick.');
    await fails(author.pick({ postId, uid: other.uid }), 'failed-precondition', 'That neighbor isn’t asking anymore.');
    const found = await livePost(author.uid, { template: 'found_dog' });
    // 'Saw them too' was dropped; answers stored before then stay.
    await seed(`cityPosts/${found}/cityResponses/${seen.uid}`, { uid: seen.uid, kind: 'seen' });
    await fails(author.pick({ postId: found, uid: seen.uid }), 'failed-precondition', 'That neighbor isn’t asking anymore.');
    await blocker.respond({ postId, kind: 'want' });
    await blockee.respond({ postId, kind: 'want' });
    await seed(`blocks/${blocker.uid}/blocked/${author.uid}`, {});
    await seed(`blocks/${author.uid}/blocked/${blockee.uid}`, {});
    for (const m of [blocker, blockee]) {
      await fails(author.pick({ postId, uid: m.uid }), 'failed-precondition', 'You can’t pick this member.');
    }
    const closed = await livePost(author.uid, { template: 'free_lend', claimed: true, closedAtMs: Date.now(), expiresAtMs: Date.now() });
    await seed(`cityPosts/${closed}/cityResponses/${asker.uid}`, { uid: asker.uid, kind: 'want' });
    await fails(author.pick({ postId: closed, uid: asker.uid }), 'failed-precondition', 'This post has ended.');
    assert.deepEqual(await chatsOf(postId), []);
  });

  test('picking the same member twice keeps one chat', async () => {
    const [author, asker] = [await member(), await member()];
    const postId = await livePost(author.uid, { template: 'sitter_swap' });
    await asker.respond({ postId, kind: 'help' });
    const [first, second] = [await author.pick({ postId, uid: asker.uid }), await author.pick({ postId, uid: asker.uid })];
    assert.equal(second.chatId, first.chatId);
    assert.deepEqual((await chatsOf(postId)).map((c) => c.id), [first.chatId]);
  });

  test('pick again ends the earlier chat', async () => {
    const [author, a, b] = [await member(), await member(), await member()];
    const postId = await livePost(author.uid, { template: 'free_lend' });
    await a.respond({ postId, kind: 'want' });
    await b.respond({ postId, kind: 'want' });
    const chatA = (await author.pick({ postId, uid: a.uid })).chatId;
    const chatB = (await author.pick({ postId, uid: b.uid })).chatId;
    assert.notEqual(chatB, chatA);
    const ended = await read(`cityChats/${chatA}`);
    assert.ok(ended.endedAtMs > 0);
    assert.equal(ended.endedReason, 'repicked');
    assert.equal((await read(`cityPosts/${postId}`)).chatId, chatB);
    await fails(a.chat({ chatId: chatA, text: 'hi' }), 'failed-precondition', 'This chat is closed.');
    assert.deepEqual(await list(`cityChats/${chatA}/messages`), []);
  });

  test('a picked post refuses new answers from others', async () => {
    const [author, asker, third] = [await member(), await member(), await member()];
    const postId = await livePost(author.uid, { template: 'free_lend' });
    await asker.respond({ postId, kind: 'want' });
    await author.pick({ postId, uid: asker.uid });
    await fails(third.respond({ postId, kind: 'want' }), 'failed-precondition', 'This one is already taken care of.');
    assert.deepEqual(await asker.respond({ postId, kind: null }), { counts: { want: 0 } });
    assert.ok((await third.reply({ postId, text: 'Is it still there?' })).replyId);
  });

  test('a picked Found a Dog still takes new answers, so the real owner can speak up', async () => {
    const p = await pickedPost('found_dog', 'mine');
    const [owner, witness] = [await member(), await member()];
    assert.deepEqual(await owner.respond({ postId: p.postId, kind: 'mine' }), { counts: { mine: 2 } });
    await fails(witness.respond({ postId: p.postId, kind: 'seen' }), 'failed-precondition', 'That answer doesn’t fit this post.');
    await server.pickCityPost.run({ postId: p.postId, uid: owner.uid }, as(p.author));
  });

  test('chat messages: saved, filtered, pushed once per ten minutes', async () => {
    const { author, asker, chatId } = await pickedPost();
    pushes.length = 0;
    const { messageId } = await server.sendCityChat.run({ chatId, text: ' See you  at 5 ' }, as(author));
    const message = await read(`cityChats/${chatId}/messages/${messageId}`);
    assert.deepEqual(message, { uid: author, dogName: 'Otis', text: 'See you at 5', createdAtMs: message.createdAtMs });
    const chat = await read(`cityChats/${chatId}`);
    assert.deepEqual(chat.lastMessage, { id: messageId, ...message });
    assert.equal(chat.pushedAtMs[asker], message.createdAtMs);
    assert.deepEqual(pushes, [{ uid: asker, kind: 'direct', title: 'New message', body: 'Otis: See you at 5', data: chatData(chatId) }]);
    await server.sendCityChat.run({ chatId, text: 'Bring the leash' }, as(author));
    assert.equal(pushes.length, 1);
    const contact = 'Leave links and contact details out. Neighbors can reach you through a Pack Day or a match.';
    for (const text of ['call me 555 123 4567', 'www.example.com']) {
      await refuses(server.sendCityChat.run({ chatId, text }, as(author)), 'invalid-argument', contact);
    }
    const third = (await member()).uid;
    await refuses(server.sendCityChat.run({ chatId, text: 'Hi' }, as(third)), 'permission-denied', 'This chat isn’t yours.');
    await seed(`cityQuotas/${asker}_${day()}`, { uid: asker, day: day(), chats: 200 });
    await refuses(server.sendCityChat.run({ chatId, text: 'Hi' }, as(asker)), 'resource-exhausted',
      'You’ve sent a lot of messages today. Try again tomorrow.');
    await refuses(server.sendCityChat.run({ chatId: randomUUID(), text: 'Hi' }, as(author)), 'not-found', 'That chat is gone.');
    assert.equal((await list(`cityChats/${chatId}/messages`)).length, 2);
    assert.equal((await read(`cityQuotas/${author}_${day()}`)).chats, 2);
  });

  test('blocked members can’t message', async () => {
    const { author, asker, chatId } = await pickedPost();
    await seed(`blocks/${asker}/blocked/${author}`, {});
    await refuses(server.sendCityChat.run({ chatId, text: 'Hi' }, as(author)), 'failed-precondition', 'You can’t message this member.');
    assert.deepEqual(await list(`cityChats/${chatId}/messages`), []);
  });
});

describe('pick endings, chat cleanup and chat evidence', () => {
  const update = (uid, data) => server.updateCityPost.run(data, as(uid));

  test('pick endings need a live pick', async () => {
    const author = await member();
    const postId = await livePost(author.uid, { template: 'free_lend' });
    await fails(author.update({ postId, action: 'gifted' }), 'failed-precondition', 'Pick someone first.');
    await fails(author.update({ postId, action: 'sorted' }), 'invalid-argument', 'That doesn’t fit this post.');
    const { author: poster, postId: repicked, chatId } = await pickedPost();
    await seed(`cityChats/${chatId}`, { ...(await read(`cityChats/${chatId}`)), endedAtMs: Date.now(), endedReason: 'repicked' });
    await refuses(update(poster, { postId: repicked, action: 'gifted' }), 'failed-precondition', 'Pick someone first.');
    assert.equal((await read(`cityPosts/${repicked}`)).closedAtMs, undefined);
  });

  test('a pick ending from a stale screen is refused; the current chat or none is accepted', async () => {
    const p = await pickedPost();
    const other = (await member()).uid;
    await seed(`cityPosts/${p.postId}/cityResponses/${other}`, { uid: other, kind: 'want' });
    const { chatId } = await server.pickCityPost.run({ postId: p.postId, uid: other }, as(p.author));
    await refuses(update(p.author, { postId: p.postId, action: 'gifted', chatId: p.chatId }), 'failed-precondition',
      'Your pick has changed. Open the post to see who’s picked now.');
    assert.equal((await read(`cityPosts/${p.postId}`)).closedAtMs, undefined);
    assert.equal((await read(`cityChats/${chatId}`)).endedAtMs, 0);
    await update(p.author, { postId: p.postId, action: 'gifted', chatId });
    assert.equal((await read(`cityPosts/${p.postId}`)).giftedTo.uid, other);
    const old = await pickedPost(); // older builds send no chatId
    await update(old.author, { postId: old.postId, action: 'gifted' });
    assert.equal((await read(`cityPosts/${old.postId}`)).outcome, 'gifted');
  });

  test('gifted names the dog, sorted and reunited don’t, and the chat turns read-only', async () => {
    const gift = await pickedPost();
    await update(gift.author, { postId: gift.postId, action: 'gifted' });
    const post = await read(`cityPosts/${gift.postId}`);
    assert.equal(post.outcome, 'gifted');
    assert.deepEqual(post.giftedTo, { uid: gift.asker, dogName: 'Mochi' });
    const chat = await read(`cityChats/${gift.chatId}`);
    assert.ok(chat.endedAtMs > 0);
    assert.equal(chat.endedReason, 'closed');
    await refuses(server.sendCityChat.run({ chatId: gift.chatId, text: 'Thanks!' }, as(gift.asker)), 'failed-precondition', 'This chat is closed.');
    for (const [template, kind, action] of [['sitter_swap', 'help', 'sorted'], ['found_dog', 'mine', 'reunited']]) {
      const p = await pickedPost(template, kind);
      await update(p.author, { postId: p.postId, action });
      const closed = await read(`cityPosts/${p.postId}`);
      assert.equal(closed.outcome, action);
      assert.equal(closed.giftedTo, undefined);
      assert.equal((await read(`cityChats/${p.chatId}`)).endedReason, 'closed');
    }
  });

  test('any ending closes the chat, including claim from older builds', async () => {
    const p = await pickedPost();
    await update(p.author, { postId: p.postId, action: 'claim' });
    assert.equal((await read(`cityPosts/${p.postId}`)).outcome, 'closed');
    assert.ok((await read(`cityChats/${p.chatId}`)).endedAtMs > 0);
  });

  test('delete removes the post’s chats', async () => {
    const p = await pickedPost();
    const other = (await member()).uid;
    await server.respondCityPost.run({ postId: p.postId, kind: null }, as(p.asker)); // still allowed
    await seed(`cityPosts/${p.postId}/cityResponses/${other}`, { uid: other, kind: 'want' });
    await server.sendCityChat.run({ chatId: p.chatId, text: 'Hi' }, as(p.author));
    const second = (await server.pickCityPost.run({ postId: p.postId, uid: other }, as(p.author))).chatId;
    assert.equal((await chatsOf(p.postId)).length, 2);
    await update(p.author, { postId: p.postId, action: 'delete' });
    assert.deepEqual(await chatsOf(p.postId), []);
    for (const id of [p.chatId, second]) assert.deepEqual(await list(`cityChats/${id}/messages`), []);
  });

  test('hourly cleanup removes chats 7 days after the pick', async () => {
    const [old, fresh] = [randomUUID(), randomUUID()];
    const base = { postId: randomUUID(), memberUids: ['a', 'm'], endedAtMs: 0 };
    await seed(`cityChats/${old}`, { ...base, expiresAtMs: Date.now() - 1 });
    await seed(`cityChats/${old}/messages/m1`, { uid: 'a', text: 'Hi', createdAtMs: 1 });
    await seed(`cityChats/${fresh}`, { ...base, expiresAtMs: Date.now() + HOUR });
    await server.cleanupCityFeed.run({}, {});
    assert.equal(await read(`cityChats/${old}`), undefined);
    assert.deepEqual(await list(`cityChats/${old}/messages`), []);
    assert.ok(await read(`cityChats/${fresh}`));
  });

  test('account deletion removes chats and frees the pick', async () => {
    const p = await pickedPost();
    await server.sendCityChat.run({ chatId: p.chatId, text: 'Hi' }, as(p.author));
    const deps = { db: serverDb, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {} };
    await deleteUserData(deps, p.asker, { dryRun: true });
    assert.ok(await read(`cityChats/${p.chatId}`));
    assert.equal((await read(`cityPosts/${p.postId}`)).chatId, p.chatId);
    await deleteUserData(deps, p.asker);
    assert.equal(await read(`cityChats/${p.chatId}`), undefined);
    assert.deepEqual(await list(`cityChats/${p.chatId}/messages`), []);
    const post = await read(`cityPosts/${p.postId}`);
    assert.equal(post.pickedAtMs, 0);
    assert.equal(post.chatId, null);
  });

  test('a report on a private chat keeps the chat as evidence', async () => {
    const p = await pickedPost();
    await server.sendCityChat.run({ chatId: p.chatId, text: 'Rude words' }, as(p.asker));
    const reportId = randomUUID();
    await seed(`reports/${reportId}`, {
      reporterId: p.author, targetUserId: p.asker, reason: 'spam', source: 'cityChat', chatId: p.chatId,
    });
    let evidence;
    for (let i = 0; i < 100 && !evidence; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      evidence = await read(`safetyEvidence/${reportId}`);
    }
    assert.equal(evidence?.cityChat?.chat?.postId, p.postId);
    assert.equal(evidence.cityChat.messages[0].text, 'Rude words');
  });
});

describe('stage 4 security review', () => {
  const contact = 'Leave links and contact details out. Neighbors can reach you through a Pack Day or a match.';
  const deps = { db: serverDb, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {} };

  test('phone numbers however spaced are refused in chats and replies; times pass', async () => {
    const p = await pickedPost();
    for (const text of ['(555) 123-4567', '+44 7911 123456', '5 5 5 1 2 3 4 5 6 7']) {
      await refuses(server.sendCityChat.run({ chatId: p.chatId, text }, as(p.author)), 'invalid-argument', contact);
      await refuses(server.replyCityPost.run({ postId: p.postId, text }, as(p.author)), 'invalid-argument', contact);
    }
    assert.ok((await server.sendCityChat.run({ chatId: p.chatId, text: 'meet 6:00-7:30, June 5 at 10' }, as(p.author))).messageId);
  });

  test('picking someone back opens a new chat without a second push, and picks are capped at 10 a day', async () => {
    const p = await pickedPost();
    const other = (await member()).uid;
    await seed(`cityPosts/${p.postId}/cityResponses/${other}`, { uid: other, kind: 'want' });
    await server.pickCityPost.run({ postId: p.postId, uid: other }, as(p.author));
    pushes.length = 0;
    const again = (await server.pickCityPost.run({ postId: p.postId, uid: p.asker }, as(p.author))).chatId;
    assert.notEqual(again, p.chatId);
    assert.deepEqual(pushes, []);
    assert.equal((await read(`cityQuotas/${p.author}_${day()}`)).picks, 3);
    await seed(`cityQuotas/${p.author}_${day()}`, { uid: p.author, day: day(), picks: 10 });
    assert.equal((await server.pickCityPost.run({ postId: p.postId, uid: p.asker }, as(p.author))).chatId, again); // double tap stays free
    await refuses(server.pickCityPost.run({ postId: p.postId, uid: other }, as(p.author)), 'resource-exhausted',
      'You’ve picked a lot today. Try again tomorrow.');
  });

  test('a report naming someone else’s chat snapshots nothing', async () => {
    const p = await pickedPost();
    await server.sendCityChat.run({ chatId: p.chatId, text: 'Private' }, as(p.asker));
    const outsider = (await member()).uid;
    const reportId = randomUUID();
    await seed(`reports/${reportId}`, { reporterId: outsider, targetUserId: p.asker, reason: 'spam', source: 'cityChat', chatId: p.chatId });
    let evidence;
    for (let i = 0; i < 100 && !evidence; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      evidence = await read(`safetyEvidence/${reportId}`);
    }
    assert.ok(evidence);
    assert.equal(evidence.cityChat, null);
  });

  test('a chat is ended before it is deleted, so a racing send is refused', async () => {
    const p = await pickedPost();
    let refused = false;
    const db = new Proxy(serverDb, {
      get(target, key) {
        if (key !== 'recursiveDelete') { const v = Reflect.get(target, key); return typeof v === 'function' ? v.bind(target) : v; }
        return async (ref) => {
          await refuses(server.sendCityChat.run({ chatId: p.chatId, text: 'Still there?' }, as(p.asker)), 'failed-precondition', 'This chat is closed.');
          refused = true;
          return target.recursiveDelete(ref);
        };
      },
    });
    await deleteCityChat(db, p.chatId);
    assert.equal(refused, true);
    assert.equal(await read(`cityChats/${p.chatId}`), undefined);
  });

  test('account deletion takes the leaver’s dog name off gifted posts', async () => {
    const p = await pickedPost();
    await server.updateCityPost.run({ postId: p.postId, action: 'gifted' }, as(p.author));
    await deleteUserData(deps, p.asker, { dryRun: true });
    assert.equal((await read(`cityPosts/${p.postId}`)).giftedTo.uid, p.asker);
    await deleteUserData(deps, p.asker);
    const post = await read(`cityPosts/${p.postId}`);
    assert.equal(post.giftedTo, undefined);
    assert.equal(post.outcome, 'gifted');
  });

  test('a retried delete still removes chats once the post is gone, and only the poster’s', async () => {
    const p = await pickedPost();
    await admin((db) => deleteDoc(doc(db, `cityPosts/${p.postId}`))); // a delete that stopped half way
    const stranger = (await member()).uid;
    await server.updateCityPost.run({ postId: p.postId, action: 'delete' }, as(stranger));
    assert.equal((await chatsOf(p.postId)).length, 1);
    await server.updateCityPost.run({ postId: p.postId, action: 'delete' }, as(p.author));
    assert.deepEqual(await chatsOf(p.postId), []);
  });
});

/** A member who may post now: their account is new, so they check in at a Pack Day. */
async function poster() {
  const m = await member();
  const eventId = randomUUID();
  await seed(`packDays/${eventId}`, { attendeeUids: [m.uid], status: 'done', city: 'Elsewhere', title: 'Walk' });
  await seed(`packDays/${eventId}/checkins/${m.uid}`, { uid: m.uid });
  return m;
}
const photoUrl = (uid, bucket = bucketName) =>
  `http://127.0.0.1:9199/v0/b/${bucket}/o/cityPosts%2F${uid}%2F1.jpg?alt=media`;
const localParts = (ms) => {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return { localDate: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, localTime: `${p(d.getHours())}:${p(d.getMinutes())}` };
};

describe('stage 5 posting', () => {
  const create = (uid, data) => server.createCityPost.run(data, as(uid));

  test('the App Review account may post on its first day; a new real account still waits', async () => {
    const demo = `appreview_${randomUUID().slice(0, 8)}`;
    await serverApp.auth().createUser({ uid: demo });
    await seed(`dogs/${demo}`, { ...completeDog('Barkhaven'), state: 'NV' });
    const { postId } = await create(demo, { template: 'ask', text: 'Any dog-friendly cafés here?', place: '' });
    assert.equal((await read(`cityPosts/${postId}`)).city, 'Barkhaven');
    const young = await member();
    await refuses(create(young.uid, { template: 'ask', text: 'Any dog-friendly cafés here?', place: '' }), 'failed-precondition',
      'You can post after a few days here, or right after your first Pack Day.');
  });

  test('walk with a start time expires two hours after it starts', async () => {
    const { uid } = await poster();
    const startsAtMs = Date.now() + 3 * HOUR;
    const { postId } = await create(uid, { template: 'walk_buddy', text: '', place: 'Zilker', startsAtMs, ...localParts(startsAtMs) });
    const post = await read(`cityPosts/${postId}`);
    assert.equal(post.startsAtMs, startsAtMs);
    assert.equal(post.localTime, localParts(startsAtMs).localTime);
    assert.equal(post.localDate, localParts(startsAtMs).localDate);
    assert.equal(post.expiresAtMs, startsAtMs + 2 * HOUR);
    // No note: older builds show the day and time as the text.
    const [y, m, d] = localParts(startsAtMs).localDate.split('-').map(Number);
    const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(y, m - 1, d).getDay()];
    const [h, min] = localParts(startsAtMs).localTime.split(':').map(Number);
    assert.equal(post.text, `${weekday} ${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`);
  });

  test('walk refusals', async () => {
    const { uid } = await poster();
    const walk = (startsAtMs, over = {}) =>
      create(uid, { template: 'walk_buddy', text: '', place: 'Zilker', startsAtMs, ...localParts(startsAtMs), ...over });
    await refuses(walk(Date.now() - 60_000), 'invalid-argument', 'Pick a time that hasn’t passed.');
    await refuses(walk(Date.now() + 9 * 24 * HOUR), 'invalid-argument', 'Walks can be planned up to 7 days ahead.');
    await refuses(walk(Date.now() + HOUR, { localTime: '5pm' }), 'invalid-argument', 'Pick a day and a time.');
  });

  test('older builds\' walks', async () => {
    const { uid } = await poster();
    const { postId } = await create(uid, { template: 'walk_buddy', text: 'Walk at 6?', place: 'Zilker' });
    const post = await read(`cityPosts/${postId}`);
    assert.equal(post.expiresAtMs, post.createdAtMs + 24 * HOUR);
    assert.equal('startsAtMs' in post, false);
  });

  test('sitter swap keeps need or offer', async () => {
    const { uid } = await poster();
    const offer = (await create(uid, { template: 'sitter_swap', text: 'Free Friday night', place: '', swap: 'offer' })).postId;
    assert.equal((await read(`cityPosts/${offer}`)).swap, 'offer');
    const plain = (await create(uid, { template: 'sitter_swap', text: 'Need help Sat', place: '' })).postId;
    assert.equal('swap' in (await read(`cityPosts/${plain}`)), false);
  });

  test('photos: own folder only', async () => {
    const [{ uid }, other] = [await poster(), await member()];
    const { postId } = await create(uid, { template: 'free_lend', text: 'Dog crate', place: '', photoUrl: photoUrl(uid) });
    const post = await read(`cityPosts/${postId}`);
    assert.equal(post.photoUrl, photoUrl(uid));
    assert.equal(post.photoPath, `cityPosts/${uid}/1.jpg`);
    await refuses(create(uid, { template: 'ask', text: 'Vet?', place: '', photoUrl: photoUrl(uid) }),
      'invalid-argument', 'Photos go on Up for Grabs and Found a Dog only.');
    const bad = 'That photo didn’t upload properly. Try adding it again.';
    await refuses(create(uid, { template: 'free_lend', text: 'Leash', place: '', photoUrl: photoUrl(other.uid) }), 'invalid-argument', bad);
    await refuses(create(uid, { template: 'free_lend', text: 'Leash', place: '', photoUrl: photoUrl(uid, 'other.appspot.com') }), 'invalid-argument', bad);
    await refuses(create(uid, { template: 'found_dog', text: 'Brown dog', place: 'Elm Park', photoUrl: photoUrl(uid) }),
      'invalid-argument', 'That photo is already on another post. Add it again to use it here.');
    const copies = [];
    const stripped = [];
    const stored = new Set();
    const bucket = {
      file: (path) => ({
        exists: async () => [stored.has(path)],
        copy: async (to) => { copies.push([path, to]); stored.add(to); },
        setMetadata: async (m) => { stripped.push([path, m]); },
      }),
    };
    const evidencePath = `reportEvidence/${postId}/1.jpg`;
    assert.equal(await keepPostPhotoEvidence(bucket, post, postId), evidencePath);
    assert.equal(await keepPostPhotoEvidence(bucket, post, postId), evidencePath);
    assert.deepEqual(copies, [[`cityPosts/${uid}/1.jpg`, evidencePath]]);
    assert.deepEqual(stripped[0], [evidencePath, { metadata: { firebaseStorageDownloadTokens: null } }]);
    assert.equal(await keepPostPhotoEvidence({ file: () => assert.fail('no photo, no copy') }, { template: 'ask' }, 'p2'), null);
    deletedFiles.length = 0;
    await server.updateCityPost.run({ postId, action: 'delete' }, as(uid));
    assert.deepEqual(deletedFiles, [`cityPosts/${uid}/1.jpg`]);
  });

  test('hourly cleanup deletes the photo of an old post', async () => {
    const author = randomUUID();
    const postId = await livePost(author, { template: 'free_lend', expiresAtMs: Date.now() - 31 * 24 * HOUR, photoPath: `cityPosts/${author}/9.jpg` });
    deletedFiles.length = 0;
    await server.cleanupCityFeed.run({}, {});
    assert.ok(deletedFiles.includes(`cityPosts/${author}/9.jpg`));
    assert.equal(await read(`cityPosts/${postId}`), undefined);
  });

  test('walk reminder: once, to the poster and everyone in', async () => {
    const [author, mochi, rex] = [(await member()).uid, (await member()).uid, (await member()).uid];
    await seed(`dogs/${rex}`, { ...completeDog('Testville'), name: 'Rex' });
    const now = Date.now();
    const startsAtMs = now + 40 * 60 * 1000;
    const walk = { place: 'Zilker', localTime: '17:30', localDate: '2026-12-01', startsAtMs, createdAtMs: startsAtMs - 3 * HOUR, expiresAtMs: startsAtMs + 2 * HOUR };
    const postId = await livePost(author, walk);
    for (const uid of [mochi, rex]) await seed(`cityPosts/${postId}/cityResponses/${uid}`, { uid, kind: 'in' });
    await seed(`blocks/${author}/blocked/${rex}`, {});
    const late = await livePost(author, { ...walk, createdAtMs: startsAtMs - 20 * 60 * 1000 });
    const closed = await livePost(author, { ...walk, closedAtMs: now, claimed: true });
    pushes.length = 0;
    await server.remindCityWalks.run({}, {});
    await server.remindCityWalks.run({}, {});
    const mine = pushes.filter((p) => [postId, late, closed].includes(p.data.postId));
    assert.deepEqual(mine.map((p) => p.uid).sort(), [author, mochi].sort());
    const toAuthor = mine.find((p) => p.uid === author);
    assert.deepEqual(toAuthor, {
      uid: author, kind: 'reminder', title: 'Walk in an hour', body: 'Zilker at 5:30 PM. Mochi is in',
      data: { type: 'cityPost', postId, link: `https://godoggydate.com/app/pack/post/${postId}` },
    });
    assert.ok((await read(`cityPosts/${postId}`)).walkRemindedAtMs > 0);
    assert.equal((await read(`cityPosts/${late}`)).walkRemindedAtMs, undefined);
  });

  test('account deletion empties the member’s post photo folder', async () => {
    const leaver = await member();
    const prefixes = [];
    const deps = { db: serverDb, bucket: { deleteFiles: async ({ prefix }) => { prefixes.push(prefix); } }, cleanupPackDays: async () => {} };
    await deleteUserData(deps, leaver.uid);
    assert.ok(prefixes.includes(`cityPosts/${leaver.uid}/`));
  });
});

describe('sniff spots', () => {
  const letters = () => randomUUID().replace(/[^a-f]/g, '').slice(0, 8);
  /** A member in a city of their own, so other runs' tags never reach this test. */
  async function townsfolk(city, makePoster = false) {
    const m = makePoster ? await poster() : await member();
    await seed(`dogs/${m.uid}`, completeDog(city));
    return m;
  }
  const until = async (check) => {
    for (let i = 0; i < 50; i += 1) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail('timed out waiting for onPlaceTagWritten');
  };

  test('a place moves between places and newSpots', async () => {
    const city = `Spotville ${letters()}`;
    const folks = [await townsfolk(city), await townsfolk(city), await townsfolk(city)];
    const name = `Paws ${letters()}`;
    const tag = (m) => places.tagPlace.run({ category: 'groomer', name, shareNew: true }, as(m.uid));
    const { placeId } = await tag(folks[0]);
    const where = async () => [!!(await read(`places/${placeId}`)), !!(await read(`newSpots/${placeId}`))];
    const settle = async (want) => until(async () => JSON.stringify(await where()) === JSON.stringify(want));
    await settle([false, true]);
    const spot = await read(`newSpots/${placeId}`);
    assert.deepEqual(Object.keys(spot).sort(), ['category', 'city', 'cityKey', 'name', 'state']); // no count, link or time
    await tag(folks[1]); await tag(folks[2]);
    await settle([true, false]);
    assert.equal((await read(`places/${placeId}`)).ownerCount, 3);
    await admin((db) => deleteDoc(doc(db, `placeTags/${folks[2].uid}__${placeId}`)));
    await settle([false, true]);
    for (const m of folks.slice(0, 2)) await admin((db) => deleteDoc(doc(db, `placeTags/${m.uid}__${placeId}`)));
    await settle([false, false]);
  });

  test('tags from builds that promised privacy never make a New spot', async () => {
    const city = `Quietville ${letters()}`;
    const [oldBuild, newBuild] = [await townsfolk(city), await townsfolk(city)];
    const name = `Vet ${letters()}`;
    const { placeId } = await places.tagPlace.run({ category: 'vet', name }, as(oldBuild.uid));
    assert.equal((await read(`placeTags/${oldBuild.uid}__${placeId}`)).shareNew, undefined);
    await places.tagPlace.run({ category: 'vet', name, shareNew: true }, as(newBuild.uid));
    assert.equal((await read(`placeTags/${newBuild.uid}__${placeId}`)).shareNew, true);
    // Give both trigger runs time to finish; the older build's tag keeps the place private.
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(await read(`newSpots/${placeId}`), undefined);
    await admin((db) => deleteDoc(doc(db, `placeTags/${oldBuild.uid}__${placeId}`)));
    await until(async () => !!(await read(`newSpots/${placeId}`)));
  });

  test('one live request per category', async () => {
    const m = await townsfolk(`Onceville ${letters()}`);
    await places.askPlaceRec.run({ category: 'trainer' }, as(m.uid));
    await seed(`placeAsks/${m.uid}__trainer`, { askerUid: m.uid, category: 'trainer', createdAtMs: 0 }); // cooldown over
    await refuses(places.askPlaceRec.run({ category: 'trainer' }, as(m.uid)), 'failed-precondition',
      'You already have a request for a trainer up. Neighbors can still answer it.');
    assert.equal((await places.askPlaceRec.run({ category: 'park' }, as(m.uid))).asked, true);
  });

  test('asks don’t count toward the live-post limit', async () => {
    const m = await townsfolk(`Askville ${letters()}`, true);
    await Promise.all(Array.from({ length: 100 }, () => livePost(m.uid, { template: 'ask' })));
    const before = Date.now();
    const { asked, postId } = await places.askPlaceRec.run({ category: 'vet' }, as(m.uid));
    assert.equal(asked, true);
    const post = await read(`cityPosts/${postId}`);
    assert.equal(post.fromAsk, true);
    assert.ok(post.expiresAtMs >= before + 7 * 24 * HOUR && post.expiresAtMs <= Date.now() + 7 * 24 * HOUR);
    assert.equal(post.activityAtMs, post.createdAtMs);
    assert.match(post.text, /^Looking for a good vet in Askville \w+ — anyone have a rec\?$/);
    await refuses(server.createCityPost.run({ template: 'ask', text: 'Vet?', place: '' }, as(m.uid)), 'resource-exhausted',
      'You have 100 live posts. Close one to post again.');
  });

  test('ask detail is filtered and needs posting eligibility', async () => {
    const city = `Detailville ${letters()}`;
    const m = await townsfolk(city, true);
    const { postId } = await places.askPlaceRec.run({ category: 'vet', detail: '  near   downtown please ' }, as(m.uid));
    assert.equal((await read(`cityPosts/${postId}`)).text, `Looking for a good vet in ${city} — anyone have a rec? near downtown please`);
    await refuses(places.askPlaceRec.run({ category: 'groomer', detail: 'call 555 123 4567' }, as(m.uid)), 'invalid-argument',
      'Leave links and contact details out. Neighbors can reach you through a Pack Day or a match.');
    await refuses(places.askPlaceRec.run({ category: 'groomer', detail: 'x'.repeat(201) }, as(m.uid)), 'invalid-argument',
      'Keep the detail to 200 characters.');
    const young = await townsfolk(city);
    await refuses(places.askPlaceRec.run({ category: 'vet', detail: 'near downtown' }, as(young.uid)), 'failed-precondition',
      'You can post after a few days here, or right after your first Pack Day.');
    assert.equal((await places.askPlaceRec.run({ category: 'vet' }, as(young.uid))).asked, true);
  });

  test('the ask push opens the request', async () => {
    const city = `Pushville ${letters()}`;
    const [asker, tagger] = [await townsfolk(city), await townsfolk(city)];
    await places.tagPlace.run({ category: 'vet', name: 'Dr. Patel' }, as(tagger.uid));
    placePushes.length = 0;
    const { postId } = await places.askPlaceRec.run({ category: 'vet' }, as(asker.uid));
    assert.deepEqual(placePushes, [{
      uid: tagger.uid, title: 'A neighbor could use a rec',
      body: `Someone in ${city} is looking for a vet. Tap to tell them where you go.`,
      data: { type: 'cityPost', postId, link: `https://godoggydate.com/app/pack/post/${postId}` },
    }]);
  });

  test('new categories tag and ask; a dog sitter is never a street address', async () => {
    const m = await townsfolk(`Sitterville ${letters()}`);
    for (const category of ['petstore', 'sitter', 'other']) {
      const { placeId } = await places.tagPlace.run({ category, name: `Spot ${letters()}`, shareNew: true }, as(m.uid));
      assert.ok(placeId.includes(`__${category}__`));
    }
    await refuses(places.tagPlace.run({ category: 'sitter', name: 'Sam, 12 Oak Street' }, as(m.uid)), 'invalid-argument',
      'Use the business’s name, not a home address.');
    const { postId } = await places.askPlaceRec.run({ category: 'sitter' }, as(m.uid));
    assert.match((await read(`cityPosts/${postId}`)).text, /^Looking for a good dog sitting business in /);
  });

  test('We go to [place]', async () => {
    const city = `Gotoville ${letters()}`;
    const [asker, vetFan, stranger] = [await townsfolk(city), await townsfolk(city), await townsfolk(city)];
    const { postId } = await places.askPlaceRec.run({ category: 'vet' }, as(asker.uid));
    const vet = (await places.tagPlace.run({ category: 'vet', name: 'Dr. Patel' }, as(vetFan.uid))).placeId;
    const groomer = (await places.tagPlace.run({ category: 'groomer', name: 'Suds' }, as(vetFan.uid))).placeId;
    const { replyId } = await server.replyCityPost.run({ postId, placeId: vet, text: 'ignored' }, as(vetFan.uid));
    const reply = await read(`cityPosts/${postId}/cityReplies/${replyId}`);
    assert.equal(reply.text, 'We go to Dr. Patel');
    assert.equal(reply.placeId, vet);
    assert.equal((await read(`cityPosts/${postId}`)).replyCount, 1);
    await refuses(server.replyCityPost.run({ postId, placeId: vet }, as(stranger.uid)), 'failed-precondition', 'Add that spot first, then answer.');
    await refuses(server.replyCityPost.run({ postId, placeId: groomer }, as(vetFan.uid)), 'invalid-argument', 'That spot isn’t the kind they asked for.');
    const walk = await livePost(asker.uid);
    await refuses(server.replyCityPost.run({ postId: walk, placeId: vet }, as(vetFan.uid)), 'invalid-argument', 'That answer doesn’t fit this post.');
    await refuses(server.replyCityPost.run({ postId, placeId: 'a/b' }, as(vetFan.uid)), 'invalid-argument', 'Invalid request.');
  });
});
