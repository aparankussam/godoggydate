// Subscriber member numbers (#151–1000), driven through the real stripeWebhook
// with signed test events. Needs the auth, firestore and functions emulators
// (project demo-godoggydate) started with the Stripe stub: see ../README.md.
// Skipped without STRIPE_STUB_PORT.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
const projectId = process.env.GCLOUD_PROJECT ?? 'demo-godoggydate';
const functionsHost = process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001';
const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const adminSdk = fromFunctions('firebase-admin');
const Stripe = fromFunctions('stripe');

const port = process.env.STRIPE_STUB_PORT;
const webhookUrl = `http://${functionsHost}/${projectId}/us-central1/stripeWebhook`;
const secret = 'whsec_x';
const subscriptions = new Map();
const stripeApi = createServer((req, res) => {
  const sub = subscriptions.get(req.url.split('?')[0].split('/').pop());
  res.writeHead(sub ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify(sub ?? { error: { message: 'no such subscription' } }));
});

describe('subscriber member numbers', { skip: !port && 'STRIPE_STUB_PORT is not set' }, () => {
  let app;
  let db;
  let counter;

  before(async () => {
    app = adminSdk.initializeApp({ projectId }, 'memberNumber');
    db = app.firestore();
    counter = db.doc('counters/foundingPack');
    await new Promise((resolve) => stripeApi.listen(Number(port), '127.0.0.1', resolve));
  });
  after(async () => {
    stripeApi.closeAllConnections();
    stripeApi.close();
    await app?.delete();
  });

  async function member(status = 'active') {
    const uid = `sub-${randomUUID()}`;
    await app.auth().createUser({ uid });
    const sub = {
      id: `sub_${randomUUID()}`,
      object: 'subscription',
      status,
      customer: 'cus_test',
      current_period_end: Math.floor(Date.now() / 1000) + 3600,
      metadata: { firebaseUid: uid },
      items: { data: [{ price: { recurring: { interval: 'year' } } }] },
    };
    subscriptions.set(sub.id, sub);
    return { uid, sub, entitlements: db.doc(`users/${uid}/private/entitlements`) };
  }

  const event = (type, object) => ({ id: `evt_${randomUUID()}`, object: 'event', type, livemode: false, data: { object } });

  async function send(payload) {
    const body = JSON.stringify(payload);
    const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret });
    const res = await fetch(webhookUrl, { method: 'POST', headers: { 'stripe-signature': signature }, body });
    const text = await res.text();
    assert.equal(res.status, 200, text);
    return JSON.parse(text);
  }

  const created = (m) => event('customer.subscription.created', m.sub);
  const numberOf = async (m) => (await m.entitlements.get()).get('memberNumber');
  const count = async () => (await counter.get()).get('count');

  test('an unsigned event is refused', async () => {
    const res = await fetch(webhookUrl, { method: 'POST', headers: { 'stripe-signature': 't=1,v1=nope' }, body: '{}' });
    assert.equal(res.status, 400);
  });

  test('count 150 + active takes #151, once, and keeps it after cancelling', async () => {
    await counter.set({ count: 150 });
    const m = await member();
    const first = created(m);
    await send(first);
    assert.equal(await numberOf(m), 151);
    assert.equal(await count(), 151);

    assert.equal((await send(first)).duplicate, true);
    await send(event('customer.subscription.updated', m.sub));
    assert.equal(await numberOf(m), 151);
    assert.equal(await count(), 151);

    m.sub.status = 'canceled';
    await send(event('customer.subscription.deleted', m.sub));
    const ent = (await m.entitlements.get()).data();
    assert.equal(ent.pro.active, false);
    assert.equal(ent.memberNumber, 151);
    assert.equal(ent.foundingNumber, undefined);
    assert.equal((await db.doc(`dogs/${m.uid}`).get()).exists, false);
    assert.equal(await count(), 151);
  });

  test('a subscription checkout numbers the buyer too', async () => {
    await counter.set({ count: 200 });
    const m = await member();
    await send(event('checkout.session.completed', {
      id: `cs_${randomUUID()}`, object: 'checkout.session', mode: 'subscription',
      client_reference_id: m.uid, subscription: m.sub.id,
    }));
    assert.equal(await numberOf(m), 201);
  });

  test('events arriving together give one number per account', async () => {
    await counter.set({ count: 150 });
    const [a, b] = [await member(), await member()];
    await Promise.all([a, a, b, b].map((m) => send(created(m))));
    assert.deepEqual([await numberOf(a), await numberOf(b)].sort(), [151, 152]);
    assert.equal(await count(), 152);
  });

  for (const [name, start, status, seed] of [
    ['before #150 is reached', 80, 'active'],
    ['after #1000', 1000, 'active'],
    ['on a trial', 150, 'trialing'],
    ['on a past_due subscription', 150, 'past_due'],
    ['to a Founding Member', 150, 'active', { lifetimeChatUnlocks: true, foundingNumber: 7 }],
  ]) {
    test(`no number ${name}`, async () => {
      await counter.set({ count: start });
      const m = await member(status);
      if (seed) await m.entitlements.set(seed);
      await send(created(m));
      assert.equal((await m.entitlements.get()).get('pro.status'), status);
      assert.equal(await numberOf(m), undefined);
      assert.equal(await count(), start);
    });
  }
});
