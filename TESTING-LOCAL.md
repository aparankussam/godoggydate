# Local Testing Guide

This guide is for local testing with:
- Expo dev client + Metro
- iOS Simulator
- Next.js API routes on localhost
- Firebase project `godoggydate`
- Stripe test mode

Before you start, run `npm run audit:runtime-config` from the repo root and make sure your local runtime files all point at the same Firebase project.

## 1. Start Services

### Web API on port 3001

```bash
cd /Users/anandp/Projects/goDoggyDate/godoggydate/web
npm run dev:3001
```

### Metro for Expo dev client

```bash
cd /Users/anandp/Projects/goDoggyDate/godoggydate/mobile
npm run start:dev-client
```

### iOS simulator app

```bash
cd /Users/anandp/Projects/goDoggyDate/godoggydate/mobile
npm run ios
```

Use `localhost`, not LAN IP, for the iOS Simulator.

## 2. Seed Predictable Test Data

### Seed dogs and demo users

Run after Firebase Storage/Firestore are configured:

```bash
cd /Users/anandp/Projects/goDoggyDate/godoggydate
FIREBASE_PROJECT_ID=godoggydate GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/serviceAccountKey.json npx ts-node scripts/seed.ts
```

This creates seeded dog profiles and demo users like:
- `user_seed_0`
- `user_seed_1`
- `user_seed_2`

### Prepare a signed-in tester for guaranteed matches

After you sign in in the mobile app and save your own dog profile, get your Firebase auth UID from Metro logs or app debugging and run:

```bash
cd /Users/anandp/Projects/goDoggyDate/godoggydate
FIREBASE_PROJECT_ID=godoggydate TEST_USER_ID=<your_firebase_uid> node scripts/prepare-dev-user.cjs
```

This seeds reverse likes from:
- `user_seed_0`
- `user_seed_1`
- `user_seed_2`

So swiping right on those seeded dogs creates a deterministic mutual match.

Optional direct locked match shortcut:

```bash
cd /Users/anandp/Projects/goDoggyDate/godoggydate
FIREBASE_PROJECT_ID=godoggydate TEST_USER_ID=<your_firebase_uid> DIRECT_LOCKED_MATCH=true node scripts/prepare-dev-user.cjs
```

## 3. Test User Flow

### Auth + profile

1. Launch the app in the iOS simulator via dev client.
2. Sign in with Google or guest.
3. Save a complete dog profile:
   - at least 3 photos
   - breed
   - age
   - sex
   - size
   - at least 1 play style
   - ZIP or city/state

### Discover

After seeding, Discover should show demo dogs. Good seeded candidates to swipe on:
- `Kaju` (`user_seed_0`)
- `Noodle` (`user_seed_1`)
- `Poppy` (`user_seed_2`)

### Match creation

After running `prepare-dev-user.cjs`, swipe right on one of the seeded dogs above.

Expected result:
- a mutual match is created in `matches/{sorted_uid_pair}`
- it appears in the Matches tab

### Reach payment screen

1. Open the Matches tab
2. Tap the new match
3. The chat should open in locked state
4. You should see `Unlock Chat` and a `Pay $4.99` button

## 4. Stripe Test Payment

Use Stripe test card:

- Card number: `4242 4242 4242 4242`
- Any future expiry date
- Any CVC
- Any ZIP/postal code

## 5. Expected Success Result

After successful payment:
- PaymentSheet completes successfully
- Stripe webhook receives `payment_intent.succeeded`
- Firebase Function `stripeWebhook` updates:
  - `matches/{matchId}.dog1ChatUnlocked = true` or `dog2ChatUnlocked = true`
  - `matches/{matchId}.chatUnlocked = true`
  - `paymentId`
  - `unlockedAt`
- Reopening or refreshing the chat should show the message composer instead of the paywall

## 6. Webhook Requirement

Mobile unlock completion depends on the Firebase Function webhook, not only the Next.js route.

You still need working Stripe Functions config and webhook forwarding/deployment for true end-to-end unlock verification.

### Minimum webhook verification

Set Firebase Functions Stripe secrets:

```bash
cd /Users/anandp/Projects/goDoggyDate/godoggydate
firebase functions:secrets:set STRIPE_SECRET_KEY
firebase functions:secrets:set STRIPE_WEBHOOK_SECRET
firebase deploy --only functions
```

Forward Stripe test events to the deployed function:

```bash
stripe listen --forward-to https://us-central1-godoggydate.cloudfunctions.net/stripeWebhook
```

If you test on a physical device instead of iOS Simulator, replace `localhost` in `mobile/.env` with your Mac's LAN IP for the web API base URL and restart Metro + the native app.

## 7. Two test members against the Firebase emulators (web + iPhone)

Both apps can run end to end against the local emulators with seeded test
members, so nothing touches the real `godoggydate` project, real accounts or Stripe.

Emulator mode is **off by default**. It turns on only with
`NEXT_PUBLIC_USE_EMULATORS=1` (web) or `EXPO_PUBLIC_USE_EMULATORS=1` (iPhone), and
then only for project id `demo-godoggydate`: any other project id throws at start-up.
In that mode Auth, Firestore, Functions (us-central1) and Storage all point at the
emulators, and the sign-in screens show an **Emulator test sign-in** box
(email/password). With the flag unset, a production web build strips that box and
the emulator wiring out of the bundle.

All commands run from the repo root. Java is needed for the Firestore emulator
(`export PATH=/opt/homebrew/opt/openjdk/bin:$PATH`).

1. Start the emulators (ports from `firebase.json`: auth 9099, firestore 8080,
   functions 5001, storage 9199, UI 4000):

   ```bash
   (cd firebase/functions && npm run build)
   STRIPE_SECRET_KEY=sk_test_x STRIPE_WEBHOOK_SECRET=whsec_x OPS_ALERT_WEBHOOK_URL=http://127.0.0.1:9/sink \
     firebase emulators:start --only auth,firestore,storage,functions --project demo-godoggydate
   ```

   This loads the real `firestore.rules`, `storage.rules` and every callable and
   Firestore-triggered function. Scheduled functions are not run.

2. Seed (in another terminal). It **wipes** the emulators' accounts and documents
   first, then creates three members in Austin, TX (accounts 10 days old, complete
   dog profiles with photos in the Storage emulator, each with a fake Google login so
   post photos can upload), a fourth member with no dog (`newbie@example.com`),
   Neighbarkhood posts covering every type (walks with start times, Sniff Spots
   requests), place tags (a counted place and New spots), a lost-dog alert and a
   Pack Day. Build `firebase/functions` first: the seed reuses its rule helpers. It refuses to run without all three
   emulator hosts or with any project other than `demo-godoggydate`:

   ```bash
   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
   FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 node scripts/seed-emulator.cjs
   ```

   It prints the test logins (`maple@example.com`, `biscuit@example.com`,
   `pepper@example.com`, `newbie@example.com`). Their passwords live only in `scripts/seed-emulator.cjs`.

3. Website (http://localhost:3002). The script sets every env var it needs, and they
   override anything in `web/.env.local`; the server's Admin SDK also stays on the
   emulators in this mode:

   ```bash
   npm --prefix web run dev:emulators
   ```

   Open `/app/pack?view=feed`, tap **Sign in**, tick the 18+ box, and use the
   **Emulator test sign-in** box. (`next build` breaks a running `next dev`: restart
   it after building.)

4. iPhone app in the Simulator. If you already have a GoDoggyDate dev-client build
   installed, only Metro is needed:

   ```bash
   npm --prefix mobile run start:emulators -- --port 8082
   xcrun simctl openurl booted "godoggydate://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8082"
   ```

   Otherwise build and launch one (needs CocoaPods; starts Metro itself):

   ```bash
   npm --prefix mobile run ios:emulators
   ```

   On the welcome screen tick the 18+ box, scroll down to **Emulator test sign-in**
   and sign in. The Simulator shares the Mac's network, so `localhost` reaches the
   emulators. In this mode the app's web/API base URL is `http://localhost:3002`
   (run step 3 for payment or AI routes; they will not have keys). Metro caches the
   inlined env, so `start:emulators` always runs with `--clear`; when going back to
   normal mode, start Metro with `--clear` too.

5. Check data at http://127.0.0.1:4000 (Emulator UI), e.g. a Neighbarkhood answer
   lands in `cityPosts/<id>/cityResponses/<uid>` and bumps `responseCounts`.

Things that do not work this way: AI features (no Gemini/Anthropic key), payments
(no Stripe keys), push notifications, Google/Apple sign-in on iPhone, and
social-card images when the emoji CDN is blocked.
