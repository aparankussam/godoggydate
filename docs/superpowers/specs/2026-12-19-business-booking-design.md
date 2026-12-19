# Business booking: businesses sign up and take bookings

Date: 2026-12-19
Mockups: two inline mockups in the design conversation (the business corner, and an owner booking). The screens are described below.

In this document "owner" means a dog owner using the app. "The founder" is the person who runs GoDoggyDate.

## Why

The founder wants local pet businesses (groomers first, then trainers, daycare, sitters and vets) to sign up to GoDoggyDate and get booked through it. The first is a real grooming business that has no booking system of its own and has agreed to try it. The longer goal is that a business with no online presence can use GoDoggyDate as its page and its booking link, and later pay a small monthly fee for that.

Today the app has only dog-owner accounts. Sniff Spots lists businesses by Apple Place ID so owners can vote on them and talk about them, but a business cannot take part, the founder has no admin screen, and nothing in the project sends email.

Research behind the choices (sources in the chat, summarised):
- No single integration covers pet businesses, and Petco and PetSmart offer no booking access, so a business has to be a first-class account here.
- Groomers commonly want to see a new dog's size, coat and temperament before giving a slot, so a request the business confirms fits better than instant booking.
- A business with no software still takes bookings by phone and in person, so the app cannot know which times are free.
- Emergency vets take no appointments. They treat the sickest pet first and ask owners to call ahead.

## Goals

- A business signs itself up on the website and manages its own listing: services, team names, hours and phone. Adding the next business needs no code, and no work from the founder beyond approving it.
- An owner books a service for their dog, on the web and on iPhone. The business confirms, suggests another time or declines.
- The founder approves, rejects or suspends a business from a phone browser.
- The business gets a public page it can share with its own clients, who can sign up and book from it.
- The same build works for any Sniff Spot category that takes timed appointments.

## Non-goals

- Instant booking and a full calendar (blocked time, hand-entered phone bookings).
- Payments, deposits, the paid business plan, Stripe Connect. Owners pay at the business.
- An emergency-vet list, overnight boarding (from-and-to dates), and home-visit services (they need the owner's address).
- More than one manager per business, more than one business per account, handing a listing to another account, staff logins, chat between owner and business, reviews of a booking.
- Text messages, a business view inside the iPhone app, calendar connections (Square and others), Petco or PetSmart.
- Any change to Sniff Spots voting, howls or disputes.

## Anti-goals (would make this a failure even if it works)

- A business that has not been approved shows as bookable, or sees any owner's request.
- An owner's name, phone or note reaches a business the owner did not choose, or anyone who is not that business's manager.
- The app shows a time as booked when the business has not confirmed it.
- Adding a business needs a code change or an App Store release.
- Wording or logos that imply a partnership with a business that has not signed up.

## Approaches considered

How a business gets into the app:
1. Typed into the code. Ruled out: every new business or price would be a release.
2. One generic business record that the founder fills in with a script. Small, but the founder does every edit.
3. **Businesses sign themselves up and edit their own record** (picked by the founder). More to build, but it is the goal, and the record from option 2 is still the foundation.

How a booking is confirmed:
1. **The business confirms each request** (the default; the founder was asked and has not answered). Safe when the business also books by phone.
2. Booked instantly from an in-app calendar. Only safe if every phone booking is entered too, and roughly double the build. Later, as a switch per business.

How the founder approves:
1. A command-line script like `scripts/spot-dispute.cjs`. Needs a computer and a key file, and the founder says they have no working admin tool.
2. Editing the record in the Firebase console. No build, but it hand-edits production data and tells nobody.
3. **A founder-only page on the website** (picked for the founder). One tap from a phone, and it can later hold disputes and bans.

## The design

### 1 · Records

Two new collections. No client ever writes them: every write is a callable, as in Sniff Spots.

`businesses/{businessId}`
- `name`, `category` (a `PlaceCategory`), `placeId` (Apple Place ID only), `spotId` once linked.
- `about`, `phone` and `addressLine`, each as typed by the business.
- `timeZone` (IANA), `managerUids` (one for now), `status`: `pending`, `live`, `rejected` or `suspended`.
- `team`: id, name, active. At most 20.
- `services`: id, name, minutes, optional from-price in cents, `bookable` (true or false), active. At most 30.
- `hours`: for each weekday, an open and close time ('HH:MM') or closed.

`businesses/{businessId}/private/contact`: the manager's email (from their Google or Apple sign-in), and the role and phone they gave at sign-up. Server-only.

`bookings/{bookingId}`
- `businessId`, the service's id and name, the team member's id and name (or none).
- `ownerUid`, `dogId`, `startsAtMs`, the business's local date and time, minutes.
- `status`, the owner's first name, optional phone and note, the business's optional message.
- A small dog snapshot (name, breed, size, age) for lists and emails.
- `consentAtMs`, `reminderId`, created and updated times.

Booking statuses:
- `requested` → `confirmed`, `declined`, `proposed` (the business suggested another time), `cancelled` or `expired`.
- `proposed` → `confirmed` (the owner accepts), `cancelled` or `expired`.
- `confirmed` → `cancelled`, by either side, or `proposed` when the business needs to move it. The reminder is removed until the owner accepts the new time.
- "Done" is not stored. It is a confirmed booking whose time has passed.

Team and clashes:
- A business with no team members counts as one person.
- A request holds no time. Only a confirmed booking does, so two owners can ask for the same time.
- When the business has a team, every confirmed booking has a team member. If the owner chose "Anyone", the business picks who on Confirm.
- Confirm is refused when that team member already has a confirmed booking that overlaps. The business is told to suggest another time.
- An owner can have at most 3 open requests with one business, and make at most 10 requests a day.

Who can read:
- A signed-in user may read a business that is `live`, or one they manage.
- A booking is readable by the owner who made it, the dog's household members, and the business's manager. Nobody else.
- How that access is expressed (rules or a callable) is the builder's choice. The outcome is fixed.

### 2 · Business corner (website, outside `/app`)

`/business` explains the offer and signs the business in with Google or Apple, using the website's existing sign-in. No dog profile is asked for. An account with no business sees the sign-up; an account with one goes to `/business/manage`.

Sign-up:
- Find the business with the same place search Sniff Spots uses, then type its name, your role and a phone number.
- The page shows "Booking emails go to {address}" so a wrong or hidden address is noticed.
- `createBusiness` checks the place with Apple the way `suggestSpot` does, saves the business as `pending` and alerts the founder. One business per account.

`/business/manage` has two tabs.
- **Set up.** Services, team, hours, about, phone and address. Each service is "Book" or "Call us". Edits are allowed while pending and take effect at once. A rejected business can edit and send again.
- **Bookings.** New requests first, with their count on the tab. Each shows the dog's details, the owner's first name, phone and note, with Confirm, Suggest another time (pick a time, optional message) and Decline (optional message). Then confirmed bookings by day, each with Suggest another time and Cancel.
- A banner offers "Turn on notifications on this device", using the existing web push sign-up.
- Once live, the page shows the public link to share.

### 3 · Founder page (`/admin`)

Founder-only.
- Businesses waiting for review, with what they entered and their contact details, and Approve or Reject (optional reason, sent to the business).
- Live businesses, each with Suspend, and suspended ones with Bring back. Suspending hides the listing, stops new requests and cancels open ones, which tells those owners. Confirmed bookings stay visible to both sides, with a line saying the business is no longer listed.
- Approving links the business to the Sniff Spot for its place and category (`spotAliases/{category}__{placeId}`), through the same code `suggestSpot` uses, and creates that spot if there is none. An existing spot keeps its votes and howls untouched. Spots for the same place under another category are not linked. If the place was taken down from Sniff Spots, approval leaves it down and says so.
- The Sniff Spot's own page changes only by gaining a Book button and a "bookable" tag. Its name and address still come from the Apple lookup. What the business typed shows only on the business's own pages.

"Founder" is a custom claim (`admin: true`) on the founder's account, set once by a new script, `scripts/admin-grant.cjs`, that follows `scripts/admin-lib.cjs` (dry run unless `--confirm`). Every admin callable checks the claim on the server. The page refreshes the sign-in token when it opens, so the claim shows without signing out. It is not linked from anywhere and shows not-found to everyone else.

### 4 · Public business page (`/b/[id]`)

Public, like `/pack/[id]`: name, about, services with from-prices, hours, phone, address and "Book in GoDoggyDate".
- A visitor who signs up is taken back to the business after finishing their dog's profile, the way a pending Pack Day link works today (`web/lib/packDayPending.ts`).
- Shown only while the business is live. Search engines may index it.

### 5 · Booking as an owner (web `/app/business/[id]`, iPhone `business/[id]`)

Reached from a Book button on the linked Sniff Spot's page, and from the public page. The dog's owner or a household member can book.

- "Booking for {dog}". No dog picker.
- Pick a service (name, length, from-price), a team member or "Anyone", a day, then a time. A service marked "Call us" shows the phone number instead.
- Times come from a callable: the business's hours for that day in 30-minute steps, from 2 hours ahead to 30 days ahead, minus times when the chosen team member already has a confirmed booking in the app. With "Anyone", a time is offered while at least one team member is free.
- Your first name, an optional phone number ("so they can call when {dog} is ready") and an optional note.
- A required tick box: "Share {dog}'s profile and these details with {business}".
- "Request {day} {time}", then "Waiting for {business} to confirm".
- The owner can cancel any time before the start, and accept or turn down a suggested time.
- The dog's Reminders section lists its bookings with their status. When a booking is confirmed, the server adds an appointment reminder for that date and time (grooming or vet visit by category, otherwise custom), so the existing reminder push fires. Cancelling removes it.

### 6 · Notifications

- **Business.** An email for each new request, each owner cancellation, and each accepted or refused suggestion. One nudge if a request is still unanswered after 24 hours. Emails say what happened and link to `/business/manage`. Nothing can be approved from the email itself. Web push too, if they turned it on.
- **Owner.** A push, through the existing `sendPushToUser` (iPhone and web), when the business confirms, declines, suggests a time or cancels.
- **Founder.** An ops alert and an email when a business signs up.
- **No answer.** A request expires 48 hours after it was made, or at its start time if that is sooner. The owner is told to call the business.
- **Email is new.** One small `sendEmail` helper in Cloud Functions that never throws, posting to an email provider with a secret key and sending from the app's own domain. In the emulators it only logs.
- **Before email is set up.** Real emails need the founder to set up the provider and the domain. Until then, and as a backstop after, a business sees new requests through web push and the count on the Bookings tab.

## Constraints

- Apple's license: store Place IDs only. Name, phone and address are what the business typed, never copied from a lookup.
- Apple review: owners must agree before their details go to the business (guideline 5.1.2(i)). Bookings are real-world services paid at the business, so no in-app purchase is involved.
- `firestore.rules` denies all client writes to both collections. Server checks are authoritative; client checks only show errors early.
- Pure logic (time slots, status changes, input limits) goes in `shared/` with tests. Functions keep a mirrored copy, checked by `shared/serverMirrors.test.ts`.
- Notes and messages go through the content filter, like howls.
- New queries need entries in `firestore.indexes.json`.
- Daily limits per account, through the existing quota counters: booking requests, sign-ups and time lookups.
- Account deletion (`firebase/functions/src/accountCleanup.ts`, used by the app and by `scripts/admin-delete-user.cjs`) must remove a user's bookings, and suspend a business whose manager is deleted. That business signs up again from a new account.
- A manager who signs in with Apple and hides their email gets a relay address. Apple delivers to it only from sender domains registered in the Apple developer account. Check this at build time.
- The privacy page and the terms need new wording about sharing with businesses, the email provider and business listings. The founder approves that wording.
- Web first. The iPhone screens follow in the same build and need an App Store release. Owners on Android book on the website.
- Keep the app's voice and playful brand words. Touch targets at least 44 px, with real buttons and labels.
- This build changes who can see whose data and adds a new role, so it gets an independent review before release.
- The repository is public: no keys, emails or real business details in code, docs or tests.
- Done means this flow passes on the emulators: a business signs up, the founder approves it, an owner books, the business confirms, and the owner sees it confirmed with a reminder. The business's emails show in the emulator log.

## Founder decisions (2026-12-19)

1. The goal is for groomers, vets and other pet businesses to sign up, and for a business with no online presence to pay a small premium to get booked here.
2. A real business with no booking system has agreed to be first. Build for it, then reuse the build for the rest.
3. Businesses get a mini admin: they add their own services, team names, hours and everything else owners need to book.
4. A member books only for their own dog. No dog picker.
5. Businesses should be inside the app.
6. The founder has no admin tool today and needs a way to approve businesses.
7. Emergency vets and other kinds of business are wanted too.

## Answered from the code

- **Accounts.** A manager signs in with the website's existing Google or Apple sign-in. `web/lib/auth.ts` only signs in and returns whether the account is new; it does no routing. The root layout has no auth listener, and every redirect for a user with no dog lives in `/app` pages and `AppLayoutShell`. So a corner outside `/app` never shows the dog-profile step. One account can be both an owner and a manager; a manager who opens `/app` gets the normal owner set-up.
- **Admin today.** No admin role, allowlist or page exists. The rules read only the sign-in provider from the token, and no callable reads custom claims, so the new claim affects nothing else. Admin work is command-line scripts (`scripts/admin-*.cjs`, `scripts/spot-*.cjs`) run with a service account key, dry run by default. Alerts go to a Slack or Discord webhook (`sendOpsAlert`, secret `OPS_ALERT_WEBHOOK_URL`).
- **Spots.** One spot per place and category: `spotAliases/{category}__{placeId}` points at a generated spot id, and `saveSpot` in `firebase/functions/src/spots.ts` creates both in one transaction. A removed alias marks a taken-down business.
- **Which dog.** `dogs/{uid}`. A household member's dog is the owner's document (`householdMemberIds`). Dog documents are already readable by any signed-in user.
- **Push.** `sendPushToUser(uid, {title, body, data})` reaches iPhone (Expo) and the web (`fcmWebTokens`, `web/lib/push.ts`).
- **Reminders.** `dogs/{dogId}/reminders` already has appointment fields (`dueDate`, `time`, `location`, `timeZone`) and a scheduled push. Owners and household members can read them.
- **Public pages.** `/pack/[id]` loads through `web/lib/packDayPublic.ts`; `/b/[id]` follows it.
- **Callables.** Feature modules are factories given their dependencies (`makePackDayFunctions`, `SpotDeps` in `firebase/functions/src/spots.ts`), called from the web through `httpsCallable` in `us-central1` (`web/lib/spots.ts`, mirrored by `mobile/lib/spots.ts`).
- **Email.** Nothing in the project sends email. The site's domain is godoggydate.com (`web/lib/site.ts`).

## Left to the builder

- File and component layout, and exact copy for screens, emails, errors and empty states, in the app's voice.
- Which fields of the dog's profile the snapshot and the manager's booking view show, limited to what is already on the dog document.
- The email provider's API details (current docs at build time), the email layout (plain text is fine), and where the founder's alert address is set.
- How a local date and time become `startsAtMs` in the business's time zone.
- Whether the nudge and the expiry run in the existing scheduled job or a new one.
- Where the Book button and the "bookable" tag sit on the Sniff Spot screens.
- Length limits for names, notes and messages.
- The split of tests across `shared/`, the rules tests and the callable tests, following the existing suites.

## Calls made for the founder (check these)

- The business confirms each booking. Instant booking comes later, as a switch per business.
- A request holds no time; only a confirmed booking does. If the owner chose "Anyone", the business picks the team member on Confirm.
- The business can move a confirmed booking by suggesting a new time, which the owner must accept.
- At most 3 open requests per owner with one business, and 10 requests a day.
- Businesses use the website, not the iPhone app.
- The business is told by email, at the address of the Google or Apple account it signed up with. Resend is the suggested provider (free for 3,000 emails a month in the earlier research). The founder creates that account and adds its records to the domain.
- Prices show as "from $75". No per-size price lists.
- The owner gives a first name and may add a phone number, shown only to that business.
- A member needs a finished dog profile before booking: the bar Sniff Spots uses (`isCompleteDog`, which asks for three photos). Watch whether the pilot's clients drop off there.
- One manager per business and one business per account, for now. A listing cannot be handed to another account.
- Suspending cancels open requests and leaves confirmed bookings in place. The founder can bring a business back.
- The Sniff Spot page gains only a Book button and a tag.
- The pilot is free. No payment code is built.
- Dogs come to the business. Home visits are not covered.
- The founder page lives at `/admin`, and the founder role is granted once by a script.
- The public page can be found by search engines while the business is live.
- Times are offered in 30-minute steps, and a request expires after 48 hours without an answer.
- Emergency vets are the next project: Call now and Directions, never Book.
- The earlier idea of an owner texting a confirm link to a business that has not joined is left out.
