# Beta readiness, 27 Nov 2026

Base commit `0b2309e` (TestFlight build 44 was built from its parent `d756b77`).
Status at 29 Nov: Firestore rules, indexes and functions are deployed. The website updates when this is merged; the iPhone changes need a new EAS build.

## Verdict

| Surface | State |
|---|---|
| Website | Ready after deploy. |
| iPhone | Ready for TestFlight after deploy and a new build, plus a device pass. |
| Android | **Not ready.** Never built; Firebase has no Android app. |
| App Store (public release) | One known review risk: Apple token revocation. |

## What was tested

| Check | Result |
|---|---|
| Web production build, lint, typecheck | Pass (1 existing lint warning) |
| Mobile lint, typecheck, unit tests | Pass |
| iOS and Android JavaScript bundles (`expo export`) | Pass. This is not a native build. |
| Shared unit tests, launch config, brand assets | Pass |
| Functions build | Pass (the functions have no unit tests) |
| Firestore and Storage rules tests | Pass |
| `expo-doctor` | 3 warnings: 11 Expo packages a patch behind; native folders mean `app.config.js` native settings don't sync; `.expo` ignore rule |
| Live site pages, Apple app-site association | Respond. `assetlinks.json` is 404 (Android links) |
| Live functions and Firestore indexes vs repo (before these fixes) | Match. Deployed rules not compared. |
| Web in a browser, local emulators | Sign-in, profile with photos, Discover, match, chat, Pack Days, Playroom, lost kit. After fixes: medicine reminder |
| Account deletion, local emulator | Pass |

### iPhone simulator, 28 Nov

Release build of the changed code on an iPhone 17 Pro simulator, local emulators, with a
temporary test sign-in (removed afterwards).

Passed: new account to profile setup, location prompt with the new text, Discover, same-state
filter, dog details with the owner's About, match, chat, Pupfile, both privacy switches shown
("Public page" off saved), sign-out to welcome, and offline start showing Retry instead of
onboarding. Retry recovery, photo upload and lost-dog screens were not run.

- A local build on Xcode 26.6 fails in `@stripe/stripe-react-native` 0.50.3
  (`STPPaymentStatus` redeclared). It was patched temporarily in `node_modules`. EAS builds
  have succeeded, but a newer EAS Xcode image could hit this.
- The app crashes at launch if `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` is missing. `eas.json`
  sets it for production.
- **App Review risk:** iPhone Settings shows a Pro card with "founding price" wording and
  "Coming soon". Apple often rejects unfinished features and purchase wording. Hide the card
  on iPhone while Pro is off.
- Minor: after a relaunch with every dog already swiped, Discover says "No dogs near you yet".

**Not tested:** a physical device, real Google/Apple sign-in, push, payments, AI features,
Safari, and several fixes in a running app.

## Fixed today

- **Privacy and safety:** push tokens removed on sign-out; account deletion now removes lost
  alerts, sightings, city posts, Pack Day messages and photos; Pack Day chat photos limited
  to our storage; push spam limits (lost alerts, moved Pack Days, place asks, found-dog posts);
  anonymous sighting reports limited by IP; AI routes limited to Google/Apple accounts.
- **Data loss and sign-in:** a failed profile load no longer opens blank onboarding (both
  platforms); guest to existing account sign-in; Stripe retries no longer swallowed.
- **Alignment:** medicine reminder on web; privacy switches on phone; same Discover filter and
  order; sighting contact fields on phone; Pack Day heads-up, check-in QR, "Small dogs only";
  About text and AI label; notification and lost-dog push links.
- **Store config:** clearer iOS permission text; Android storage permissions capped at Android 12,
  overlay permission removed.

## Ship order

1. Commit, open a PR, merge.
2. `firebase deploy --only firestore:indexes --project godoggydate`, wait until built.
3. `firebase deploy --only functions --project godoggydate`
4. `firebase deploy --only firestore:rules --project godoggydate`
5. Deploy the website, then post one Pack Day photo from web and phone.
6. `cd mobile && eas build --platform ios --profile production`, then submit to TestFlight.

## Device pass (two phones or phone plus web, before inviting testers)

- Sign in with Apple and Google; guest, then link to an existing account.
- Profile save, swipe, match, chat, playdate, report, block.
- Push arrives; after sign-out it stops.
- Offline cold start shows Retry, not onboarding.
- Lost dog alert, sighting from a second account, found.
- Medicine alarm: set, sign out, memorial.
- Upload a location-tagged photo to Pack Day chat and a lost alert, download it and check
  the GPS data is gone (suspected, not confirmed).
- Delete an account that used Apple.

## Yours to do: Apple

- **Internal testers** (App Store Connect users, up to 100): no review.
- **External testers:** the first build needs Beta App Review. Submit by about day 3. Add test
  notes (reviewers sign in with Apple; there is no guest mode), contact details and the privacy URL.
- Fill in App Privacy (name, email, photos, location, messages and posts, identifiers,
  usage data, purchases) and the age rating.
- Check the APNs key is in EAS credentials.
- **Before public release:** Sign in with Apple token revocation on account deletion
  (guideline 5.1.1(v)). Needs your `.p8` key, Services ID and Firebase setup, then a code
  change. See `PRODUCTION-LAUNCH-CHECKS.md`.

## Yours to do: Android

1. Google Play developer account.
2. Firebase console: add Android app `com.godoggydate.app`; download `google-services.json`.
3. Code change: add that file and the Google Services Gradle plugin.
4. First `eas build --platform android`; add the EAS and Play signing SHA-1 fingerprints to
   Firebase (Google sign-in fails without them). Upload the FCM key with `eas credentials`.
5. Play internal testing (up to 100) is the quick route. A personal account created after
   13 Nov 2023 also needs a closed test with 12 testers for 14 days before production
   ([Play help](https://support.google.com/googleplay/android-developer/answer/14151465)).
6. Data safety form; deletion URL `https://godoggydate.com/delete-account`.
7. Decide purchases: the app hides them only on iPhone (`mobile/lib/pro.ts`). Google also
   restricts outside payment for digital goods, so hide them on Android too unless you have
   checked the current policy.

Realistic for one week: iPhone beta yes; Android internal test only if steps 1 to 4 start
in the first two days.

## Known gaps left

- Web medicine reminders don't alert; alerts come from the iPhone app.
- Snoot sounds and charms differ between web and phone and don't sync.
- Phone Pack Day attendee tiles don't open dog cards; reminder label limits differ.
- Care sheet ignores the rabies expiry date.
- Deletion still leaves: sightings the person sent on others' alerts, their helper and
  check-in records, unposted uploads. Deleting a **host** now removes the whole event album,
  including others' photos. The admin delete script skips Pack groups.
- A determined actor with many IPs can still fill one alert's sighting cap.
- Web host check-in is recorded as a QR check-in.

## Suggested week

| Day | Work |
|---|---|
| 1 | Merge, deploy, build; start Apple and Google console forms |
| 2 | Device pass; submit external TestFlight review; Android Firebase setup |
| 3 to 4 | Fix what the device pass finds; first Android build |
| 5 | Invite testers |
