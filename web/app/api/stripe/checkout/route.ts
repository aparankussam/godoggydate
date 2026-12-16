import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getAdminAuth, getAdminDb } from '../../../../lib/firebaseAdmin';
import { siteUrl } from '../../../../lib/site';
import {
  PRO_CURRENCY,
  PRO_TRIAL_DAYS,
  isEarlyProPrice,
  proPriceCents,
  type ProTier,
} from '../../../../../shared/pro';

// goDoggyDate Pro subscription checkout.
//
// Creates a Stripe Checkout Session for the authenticated user and returns its
// URL (mode 'subscription'). Founding Member is NOT sold here: it is sold only
// through its Payment Link, whose Stripe-side limit caps how many are sold.
// The webhook (firebase/functions stripeWebhook) is the SOLE writer of
// entitlements — this route never writes users/{uid}/private/entitlements.
//
// Env: STRIPE_SECRET_KEY, and one price id per tier:
//   STRIPE_PRO_PRICE_MONTHLY / STRIPE_PRO_PRICE_ANNUAL — recurring Pro prices
// Until member #1000 the early price is charged instead: the amount comes from
// shared/pro.ts, on the same Stripe product, so it needs no Stripe setup and
// the Pro screens (which read the same constants) can't disagree with it.
// Missing config → 503, client hides the CTA (isProConfigured).

function priceIdForTier(tier: ProTier): string | undefined {
  const id =
    tier === 'annual'
      ? process.env.STRIPE_PRO_PRICE_ANNUAL
      : process.env.STRIPE_PRO_PRICE_MONTHLY;
  return id?.trim() || undefined;
}

function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  if (!authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice('Bearer '.length).trim() || null;
}

/** Resolve the post-checkout redirect base. The caller's Origin header is
 *  attacker-controllable, so it is honoured ONLY when it exactly matches the
 *  canonical site or a localhost dev origin (so dev redirects back to dev).
 *  Anything else — a crafted Origin pointing at an attacker's host — is ignored
 *  in favour of siteUrl, so a paying user can never be redirected off-site. */
function resolveOrigin(request: Request): string {
  const origin = request.headers.get('origin')?.trim();
  if (origin) {
    try {
      const url = new URL(origin);
      const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
      if (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        (url.origin === siteUrl || isLocalhost)
      ) {
        return url.origin;
      }
    } catch {
      /* fall through */
    }
  }
  return siteUrl;
}

export async function POST(request: Request) {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecretKey) {
    return NextResponse.json({ error: 'STRIPE_SECRET_KEY is required' }, { status: 500 });
  }

  const bearerToken = extractBearerToken(request);
  if (!bearerToken) {
    return NextResponse.json({ error: 'Missing Firebase ID token' }, { status: 401 });
  }

  let uid: string;
  let email: string | undefined;
  try {
    const decoded = await getAdminAuth().verifyIdToken(bearerToken);
    uid = decoded.uid;
    // An unverified email may belong to someone else: matching on it would link
    // this account to their Stripe customer (cards, invoices, subscriptions).
    email = decoded.email_verified === true ? decoded.email : undefined;
  } catch (error) {
    console.error('pro-checkout auth verification failed', error);
    return NextResponse.json({ error: 'Your sign-in has expired. Please sign out and back in, then try again.' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  // A session created here would not count against the Payment Link's limit,
  // so a founding request is refused outright.
  if (body?.tier === 'founding') {
    return NextResponse.json({ error: 'Founding Member is not available through this route' }, { status: 400 });
  }
  const tier: ProTier = body?.tier === 'annual' ? 'annual' : 'monthly';

  const priceId = priceIdForTier(tier);
  if (!priceId) {
    console.error(`pro-checkout: no price id configured for tier ${tier}`);
    return NextResponse.json({ error: 'goDoggyDate Pro is not configured yet' }, { status: 503 });
  }

  const stripe = new Stripe(stripeSecretKey);
  const origin = resolveOrigin(request);

  try {
    // Same reading of the counter as useFoundingState on the screens. A failed
    // read throws (500) rather than guess: guessing "standard" would charge
    // more than the screen showed.
    const counter = await getAdminDb().doc('counters/foundingPack').get();
    const rawCount = counter.data()?.count as unknown;
    const early = isEarlyProPrice(
      !counter.exists ? 0 : typeof rawCount === 'number' && Number.isFinite(rawCount) ? rawCount : null,
    );
    let lineItem: Stripe.Checkout.SessionCreateParams.LineItem = { price: priceId, quantity: 1 };
    if (early) {
      const standard = await stripe.prices.retrieve(priceId);
      lineItem = {
        quantity: 1,
        price_data: {
          currency: PRO_CURRENCY,
          unit_amount: proPriceCents(tier, true),
          recurring: { interval: tier === 'annual' ? 'year' : 'month' },
          product: typeof standard.product === 'string' ? standard.product : standard.product.id,
        },
      };
    }

    // If the webhook already recorded a Stripe customer for this uid, reuse it
    // so a second checkout doesn't create a duplicate customer record. Its mere
    // presence also means this user has subscribed before — which gates both
    // the trial (below) and the duplicate-subscription guard.
    let existingCustomerId: string | undefined;
    try {
      const entSnap = await getAdminDb().doc(`users/${uid}/private/entitlements`).get();
      const stored = entSnap.exists ? (entSnap.data()?.pro?.stripeCustomerId as unknown) : undefined;
      if (typeof stored === 'string' && stored) existingCustomerId = stored;
    } catch {
      /* non-fatal — just create a fresh customer below */
    }

    // Gather candidate Stripe customers for this user. Entitlements name the
    // customer once the subscription webhook has written it (authoritative). If
    // it hasn't yet — a Founding one-time buyer, or webhook lag — fall back to
    // email. Email can match MULTIPLE customers (Stripe allows duplicate emails,
    // and our own customer_email path can mint more than one), so we collect all
    // and inspect each rather than trusting an arbitrary first hit.
    const candidateCustomerIds: string[] = [];
    if (existingCustomerId) {
      candidateCustomerIds.push(existingCustomerId);
    } else if (email) {
      try {
        const found = await stripe.customers.list({ email, limit: 5 });
        for (const c of found.data) candidateCustomerIds.push(c.id);
      } catch {
        /* non-fatal — proceed as a new customer */
      }
    }

    // Inspect subscription history across every candidate: a live sub anywhere
    // blocks a second (invisibly-billed) one; ANY sub (even canceled) means
    // "has subscribed before" and so disqualifies the trial. A mere customer
    // record with NO subscriptions (the $39 one-time, or an abandoned checkout)
    // must NOT deny the advertised trial or wrongly 409.
    let hasLiveSub = false;
    let hasAnySubHistory = false;
    for (const cid of candidateCustomerIds) {
      try {
        const subs = await stripe.subscriptions.list({ customer: cid, status: 'all', limit: 10 });
        if (subs.data.length > 0) hasAnySubHistory = true;
        if (subs.data.some((s) => s.status === 'active' || s.status === 'trialing' || s.status === 'past_due')) {
          hasLiveSub = true;
        }
      } catch {
        /* non-fatal — a failed lookup shouldn't block checkout */
      }
    }

    if (hasLiveSub) {
      return NextResponse.json(
        { error: 'You already have goDoggyDate Pro. Manage it from your profile.' },
        { status: 409 },
      );
    }

    // Reuse an existing customer so a second checkout doesn't spawn a duplicate;
    // prefer the webhook-authoritative (entitlements) one.
    const reuseCustomerId = existingCustomerId ?? candidateCustomerIds[0];

    // Trial only for a genuinely NEW SUBSCRIBER — no subscription history at all.
    // Gating on mere customer existence would deny the advertised trial to a
    // first-time subscriber who happens to already have a customer record.
    // Stripe does not de-duplicate trials per customer, so this is enforced here.
    const grantTrial = PRO_TRIAL_DAYS > 0 && !hasAnySubHistory;

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [lineItem],
      // client_reference_id + metadata both carry the uid so the webhook can
      // attribute the session to the right user regardless of which field it reads.
      // For subscriptions, subscription_data.metadata also carries the uid so
      // update/delete events (which have no session) can still attribute.
      client_reference_id: uid,
      metadata: { firebaseUid: uid, tier },
      subscription_data: {
        metadata: { firebaseUid: uid, tier },
        ...(grantTrial ? { trial_period_days: PRO_TRIAL_DAYS } : {}),
      },
      ...(reuseCustomerId
        ? { customer: reuseCustomerId }
        : email
          ? { customer_email: email }
          : {}),
      allow_promotion_codes: true,
      success_url: `${origin}/app/profile?pro=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/app/profile?pro=cancel`,
    });

    if (!session.url) {
      return NextResponse.json({ error: 'Stripe did not return a checkout URL' }, { status: 502 });
    }
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error('pro-checkout failed', err);
    return NextResponse.json({ error: 'Could not start checkout. Please try again.' }, { status: 500 });
  }
}
