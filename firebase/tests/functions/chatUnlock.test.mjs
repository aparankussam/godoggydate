// Paid chat unlocks (dormant while chat is free) against Stripe events that
// arrive out of order, driven through the real stripeWebhook with signed test
// events. Needs the emulators started with the Stripe stub: see ../README.md.
// Skipped without STRIPE_STUB_PORT. These branches never call the Stripe API.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const projectId = process.env.GCLOUD_PROJECT ?? 'demo-godoggydate';
const functionsHost = process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001';
const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const adminSdk = fromFunctions('firebase-admin');
const Stripe = fromFunctions('stripe');
const webhookUrl = `http://${functionsHost}/${projectId}/us-central1/stripeWebhook`;

describe('chat unlocks and out-of-order Stripe events', { skip: !process.env.STRIPE_STUB_PORT && 'STRIPE_STUB_PORT is not set' }, () => {
  let app;
  let db;

  before(() => {
    app = adminSdk.initializeApp({ projectId }, 'chatUnlock');
    db = app.firestore();
  });
  after(async () => { await app?.delete(); });

  async function send(type, object) {
    const body = JSON.stringify({ id: `evt_${randomUUID()}`, object: 'event', type, livemode: false, data: { object } });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_x' });
    const res = await fetch(webhookUrl, { method: 'POST', headers: { 'stripe-signature': signature }, body });
    assert.equal(res.status, 200, await res.text());
  }

  async function match(unlocked, paymentId = null) {
    const matchId = `m-${randomUUID()}`;
    const payer = `p-${randomUUID()}`;
    await db.doc(`matches/${matchId}`).set({
      dog1UserId: payer, dog2UserId: `o-${randomUUID()}`,
      dog1ChatUnlocked: unlocked, dog2ChatUnlocked: false, chatUnlocked: unlocked, paymentId,
    });
    return { matchId, payer, unlocked: async () => (await db.doc(`matches/${matchId}`).get()).get('dog1ChatUnlocked') };
  }

  const intent = (id, m) => ({
    id, object: 'payment_intent', amount: 299, currency: 'usd', last_payment_error: null,
    metadata: { matchId: m.matchId, userId: m.payer },
  });

  test('a failed or cancelled attempt arriving after the payment does not relock chat', async () => {
    const m = await match(true, 'pi_paid');
    await send('payment_intent.payment_failed', intent('pi_paid', m)); // an earlier try on the same payment
    await send('payment_intent.canceled', intent(`pi_${randomUUID()}`, m)); // another, abandoned payment
    assert.equal(await m.unlocked(), true);
  });

  test('a succeeded event arriving after the refund does not unlock again', async () => {
    const m = await match(false);
    const pi = `pi_${randomUUID()}`;
    await db.doc(`payments/${pi}`).set({ status: 'refunded', matchId: m.matchId, userId: m.payer, unlockField: 'dog1ChatUnlocked' });
    await send('payment_intent.succeeded', intent(pi, m));
    assert.equal(await m.unlocked(), false);
  });

  const refund = (pi) => ({ id: `ch_${randomUUID()}`, object: 'charge', payment_intent: pi, refunded: true, amount_refunded: 299 });
  const paid = (m, pi) => db.doc(`payments/${pi}`).set({ status: 'succeeded', matchId: m.matchId, userId: m.payer, unlockField: 'dog1ChatUnlocked' });

  test('refunding a duplicate payment keeps chat open; refunding the one that unlocked it relocks', async () => {
    const m = await match(true, 'pi_kept');
    await db.doc(`matches/${m.matchId}`).set({ unlockPaymentIds: { dog1ChatUnlocked: 'pi_kept' } }, { merge: true });
    const duplicate = `pi_${randomUUID()}`;
    await paid(m, duplicate);
    await paid(m, 'pi_kept');
    await send('charge.refunded', refund(duplicate));
    assert.equal(await m.unlocked(), true);
    assert.equal((await db.doc(`payments/${duplicate}`).get()).get('status'), 'refunded');
    await send('charge.refunded', refund('pi_kept'));
    assert.equal(await m.unlocked(), false);
  });

  test('a payment still unlocks chat', async () => {
    const m = await match(false);
    const pi = `pi_${randomUUID()}`;
    await send('payment_intent.succeeded', intent(pi, m));
    assert.equal(await m.unlocked(), true);
    assert.equal((await db.doc(`matches/${m.matchId}`).get()).get('unlockPaymentIds.dog1ChatUnlocked'), pi);
  });
});
