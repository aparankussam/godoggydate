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
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';

const projectId = 'demo-godoggydate';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const HOUR = 60 * 60 * 1000;
const apps = [];
let env;

// The built functions run in this process too, so scheduled jobs can be fired and
// pushes captured. Pinned to the emulator before firebase-admin loads.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const adminSdk = fromFunctions('firebase-admin');
const serverApp = adminSdk.initializeApp({ projectId }, 'server');
const serverDb = serverApp.firestore();
const pushes = [];
const server = fromFunctions('./lib/cityFeed.js').makeCityFeedFunctions({
  db: serverDb,
  sendLimitedPush: async (uid, payload, kind) => { pushes.push({ uid, ...payload, kind }); return true; },
});
const { deleteUserData } = fromFunctions('./lib/accountCleanup.js');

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
    photos: ['a.jpg', 'b.jpg', 'c.jpg'], name: 'Mochi', breed: 'Corgi', age: '3', sex: 'female',
    size: 'small', energyLevel: 3, temperament: ['friendly'], city, state: 'TX',
  };
}

async function member() {
  const app = initializeApp({ projectId, apiKey: 'demo-key' }, randomUUID());
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const functions = getFunctions(app);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  const { user } = await createUserWithEmailAndPassword(auth, `${randomUUID()}@example.test`, randomUUID());
  await seed(`dogs/${user.uid}`, completeDog('Testville'));
  const call = (name) => async (data) => (await httpsCallable(functions, name)(data)).data;
  return {
    uid: user.uid,
    reply: call('replyCityPost'),
    remove: call('removeCityReply'),
    respond: call('respondCityPost'),
    update: call('updateCityPost'),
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

const day = () => new Date().toISOString().slice(0, 10);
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
    const [author, answerer] = [randomUUID(), randomUUID()];
    await seed(`dogs/${answerer}`, completeDog('Testville'));
    const postId = await livePost(author, { template: 'ask' });
    pushes.length = 0;
    await server.respondCityPost.run({ postId, kind: 'same' }, { auth: { uid: answerer } });
    assert.deepEqual(pushes.map((p) => p.body), ['A neighbor: Same question']);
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
