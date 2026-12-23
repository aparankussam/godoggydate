# Business booking: businesses sign up and take bookings

Date: 2026-12-19
Mockups: two inline mockups in the design conversation (the business corner, and an owner booking). The screens are described below.

In this document "owner" means a dog owner using the app. "The founder" is the person who runs GoDoggyDate.

## Why

The founder wants local pet businesses (groomers first, then trainers, daycare, sitters and vets) to sign up to GoDoggyDate and get booked through it. The first is a real grooming business that has no booking system of its own and has agreed to try it. The longer goal is that a business with no online presence can use GoDoggyDate as its page and its booking link, and later pay a small monthly fee for that.

Today the app has only dog-owner accounts. Sniff Spots lists businesses by Apple Place ID so owners can vote on them and talk about them, but a business cannot take part, and the founder has no admin screen.

Research behind the choices (sources in the chat, summarised):
- No single integration covers pet businesses, and Petco and PetSmart offer no booking access, so a business has to be a first-class account here.
- Groomers commonly want to see a new dog's size, coat and temperament before giving a slot, so a request the business confirms fits better than instant booking.
- A business with no software still takes bookings by phone and in person, so the app cannot know which times are free.
- Emergency vets take no appointments. They treat the sickest pet first and ask owners to call ahead.
- Apple lets a website send notifications to an iPhone only after the site is added to the home screen (iOS 16.4 or later).

## Goals

- A business signs itself up on the website and manages its own listing: services, team names, hours and phone. Adding the next business needs no code, and no work from the founder beyond approving it.
- An owner books a service for their dog, on the web and on iPhone. The business confirms, suggests another time or declines.
- The founder approves, rejects or suspends a business from a phone browser.
- Everything happens inside GoDoggyDate. People are told by the app's own notifications, the founder included.
- The business gets a public page it can share with its own clients, who can sign up and book from it.
- The same build works for any Sniff Spot category that takes timed appointments.

## Non-goals

- Email and text messages.
- Instant booking and a full calendar (blocked time, hand-entered phone bookings).
- Payments, deposits, the paid business plan, Stripe Connect. Owners pay at the business.
- An emergency-vet list, overnight boarding (from-and-to dates), and home-visit services (they need the owner's address).
- More than one manager per business, more than one business per account, handing a listing to another account, staff logins, chat between owner and business, reviews of a booking.
- A business view inside the iPhone app, calendar connections (Square and others), Petco or PetSmart.
- Any change to Sniff Spots voting, howls or disputes.

## Anti-goals (would make this a failure even if it works)

- A business that has not been approved shows as bookable, or sees any owner's request.
- An owner's name, phone or note reaches a business the owner did not choose, or anyone who is not that business's manager.
- The app shows a time as booked when the business has not confirmed it.
- A request sits unseen because a notification never arrived and nothing else caught it.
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

How people are told:
1. Email. Reaches anyone, but takes people out of the app and needs an email provider account, records on the domain and a registration with Apple for hidden addresses.
2. **The app's own notifications** (picked by the founder). Push on iPhone and in browsers is already built. A business on an iPhone has to put its corner on the home screen first.
3. Text messages. Carrier registration and a cost per message.

## The design

### 1 · Records

New collections. No client ever writes them: every write is a callable, as in Sniff Spots.

`businesses/{businessId}`
- `name`, `category` (a `PlaceCategory`), `placeId` (Apple Place ID only), `spotId` once linked.
- `about`, `phone` and `addressLine`, each as typed by the business.
- `timeZone` (IANA), `status`: `pending`, `live`, `rejected` or `suspended`. The document holds no account id.
- `team`: id, name, active. At most 50.
- `services`: id, name, minutes, optional from-price in cents, `bookable` (true or false), active. At most 50.
- `hours`: for each weekday, an open and close time ('HH:MM') or closed.

`businesses/{businessId}/private/signup`: the name and role the manager typed at sign-up. Server-only.

`businessManagers/{uid}`: `{ businessId, createdAtMs }`, the one place that says which business an account manages: one business per account and one manager per business, for now. Server-written. The account itself may read its own document with a get, and nobody may list it. It is separate from the listing because any signed-in member can read a live listing, and an account id opens that member's dog profile and Sniff Spot votes.

`bookings/{bookingId}`
- `businessId`, the service's id and name, the team member's id and name (or none).
- `ownerUid`, `dogId`, `startsAtMs`, the business's local date and time, minutes.
- `status`, the owner's first name, optional phone and note, the business's optional message.
- A small dog snapshot (name, breed, size, age) for lists and notifications.
- `consentAtMs`, `reminderId`, created and updated times.

`admins/{uid}`: who is a founder. Server-only.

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

Limits:
- A business has no limit on how many requests it receives or how many bookings it confirms. The only cap on a listing is 50 services and 50 team members.
- An owner can have at most 5 open requests (`requested` or `proposed`) with one business, and make at most 20 requests a day across all businesses. Confirmed bookings do not count.
- Why: a request holds no time and the business answers each one by hand, so without a cap one account could bury a business's real requests. Sniff Spots limits each member the same way (`SPOT_DAILY_LIMITS`).
- An owner who reaches a limit is told why and shown the business's phone number.
- These numbers, and how far ahead times are offered, are checked on the server and never hard-coded in the apps, so one can change without an App Store release.

Who can read:
- A signed-in user may read a business that is `live`, or one they manage (their `businessManagers/{uid}` document names it).
- A booking is readable by the owner who made it, the dog's household members, and the business's manager. Nobody else, except that a founder sees the dog's name, service, time and status of coming ones ([admin page](2026-12-23-admin-businesses-design.md)).
- How that access is expressed (rules or a callable) is the builder's choice. The outcome is fixed.

### 2 · Business corner (website, outside `/app`)

`/business` explains the offer and signs the business in with Google or Apple, using the website's existing sign-in. No dog profile is asked for. An account with no business sees the sign-up; an account with one goes to `/business/manage`.

Sign-up:
- Find the business with the same place search Sniff Spots uses, then type its name, your own name and role, and a phone number.
- `createBusiness` checks the place with Apple the way `suggestSpot` does, saves the business as `pending` and tells the founder. One business per account.

`/business/manage` has two tabs.
- **Set up.** Services, team, hours, about, phone and address. Each service is "Book" or "Call us". Edits are allowed while pending and take effect at once. A rejected business can edit and send again, and sees the founder's reason.
- **Bookings.** New requests first, with their count on the tab. Each shows the dog's details, the owner's first name, phone and note, with Confirm, Suggest another time (pick a time, optional message) and Decline (optional message). Then confirmed bookings by day, each with Suggest another time and Cancel.
- Once live, the page shows the public link to share.

Notifications are part of set-up, not an extra:
- The corner asks to turn on notifications on this device, with the website's existing flow (`EnablePushBanner`, `web/lib/push.ts`).
- On an iPhone it first shows how to add the corner to the home screen, because Apple allows notifications only from there. The corner has its own web manifest, so the home-screen icon opens the corner and not `/app`.
- While notifications are off on a device, the corner says so on every visit.

### 3 · Founder page (`/admin`)

Founder-only.
- Businesses waiting for review, with what they entered, the manager's sign-in email (read from Firebase Auth, not stored again) and whether the manager has notifications on. Approve or Reject, with an optional reason the business sees.
- Live businesses, each with Suspend, and suspended ones with Bring back. Suspending hides the listing, stops new requests and cancels open ones, which tells those owners. Confirmed bookings stay visible to both sides, with a line saying the business is no longer listed.
- Requests that have waited more than 24 hours, so the founder can ring the business.
- Approving links the business to the Sniff Spot for its place and category (`spotAliases/{category}__{placeId}`), through the same code `suggestSpot` uses, and creates that spot if there is none. An existing spot keeps its votes and howls untouched. Spots for the same place under another category are not linked. If the place was taken down from Sniff Spots, approval leaves it down and says so.
- The Sniff Spot's own page changes only by gaining a Book button and a "bookable" tag. Its name and address still come from the Apple lookup. What the business typed shows only on the business's own pages.

"Founder" means the account has a record in `admins`, created once by a new script, `scripts/admin-grant.cjs`, that follows `scripts/admin-lib.cjs` (dry run unless `--confirm`). Every admin callable checks that record on the server, and the same records say who gets the founder's notifications. The page is not linked from anywhere and shows not-found to everyone else.

### 4 · Public business page (`/b/[id]`)

Public, like `/pack/[id]`: name, about, services with from-prices, hours, phone, address and "Book in GoDoggyDate".
- A visitor who signs up is taken back to the business after finishing their dog's profile, the way a pending Pack Day link works today (`web/lib/packDayPending.ts`).
- Shown only while the business is live. Search engines may index it.

### 5 · Booking as an owner (web `/app/business/[id]`, iPhone `business/[id]`)

Reached from a Book button on the linked Sniff Spot's page, and from the public page. The dog's owner or a household member can book.

- "Booking for {dog}". No dog picker.
- Pick a service (name, length, from-price), a team member or "Anyone", a day, then a time. A service marked "Call us" shows the phone number instead.
- Times come from a callable: the business's hours for that day in 30-minute steps, from 2 hours ahead to 90 days ahead, minus times when the chosen team member already has a confirmed booking in the app. With "Anyone", a time is offered while at least one team member is free.
- Your first name, an optional phone number ("so they can call when {dog} is ready") and an optional note.
- A required tick box: "Share {dog}'s profile and these details with {business}".
- "Request {day} {time}", then "Waiting for {business} to confirm".
- The owner can cancel any time before the start, and accept or turn down a suggested time.
- The dog's Reminders section lists its bookings with their status. When a booking is confirmed, the server adds an appointment reminder for that date and time (grooming or vet visit by category, otherwise custom), so the existing reminder push fires. Cancelling removes it.

### 6 · Notifications

All of them go through the existing `sendPushToUser`, which reaches every device on an account: the iPhone app and any browser where notifications are on. No email and no texts.

- **Business.** A notification for each new request, each owner cancellation, and each accepted or refused suggestion, and when the founder approves or rejects the listing. One reminder if a request is still unanswered after 24 hours. Tapping opens the Bookings tab.
- **Owner.** A notification when the business confirms, declines, suggests a time or cancels. Tapping opens the booking.
- **Founder.** A notification and an ops alert when a business signs up, and when a request has waited 24 hours. Tapping opens `/admin`.
- **No answer.** A request expires 48 hours after it was made, or at its start time if that is sooner. The owner is told to call the business.
- **The record.** A notification can be missed, so it is never the only place something shows: the Bookings tab, the owner's Reminders section and the founder page each list what is waiting.
- **Taps.** A browser notification opens the page in `data.link`. The iPhone app picks its screen from `data.type` (`routeForNotification` in `mobile/lib/push.ts`), which gains the booking types and a way to open a page of the website for the corner and the founder page.

## Constraints

- Apple's license: store Place IDs only. Name, phone and address are what the business typed, never copied from a lookup.
- Apple review: owners must agree before their details go to the business (guideline 5.1.2(i)). Bookings are real-world services paid at the business, so no in-app purchase is involved.
- Browser notifications on an iPhone work only from a home-screen web app, on iOS 16.4 or later. This is the riskiest part: prove first that a notification reaches the pilot business's own phone. If it does not, stop and rethink before building the rest.
- `firestore.rules` denies all client writes to the new collections, and all client reads of `admins`. Server checks are authoritative; client checks only show errors early.
- Pure logic (time slots, status changes, input limits) goes in `shared/` with tests. Functions keep a mirrored copy, checked by `shared/serverMirrors.test.ts`.
- Notes and messages go through the content filter, like howls.
- New queries need entries in `firestore.indexes.json`.
- Daily limits per account, through the existing quota counters: booking requests, sign-ups and time lookups.
- Account deletion (`firebase/functions/src/accountCleanup.ts`, used by the app and by `scripts/admin-delete-user.cjs`) must remove a user's bookings, any `admins` record and their `businessManagers` document, and suspend a business whose manager is deleted. That business signs up again from a new account.
- The privacy page and the terms need new wording about sharing with businesses and about business listings. The founder approves that wording.
- Web first. The iPhone screens follow in the same build and need an App Store release. Owners on Android book on the website.
- Keep the app's voice and playful brand words. Touch targets at least 44 px, with real buttons and labels.
- This build changes who can see whose data and adds a new role, so it gets an independent review before release.
- The repository is public: no keys, emails or real business details in code, docs or tests.
- Done means this flow passes on the emulators: a business signs up, the founder approves it, an owner books, the business confirms, and the owner sees it confirmed with a reminder. Each step sends its notification.

## Founder decisions (2026-12-19)

1. The goal is for groomers, vets and other pet businesses to sign up, and for a business with no online presence to pay a small premium to get booked here.
2. A real business with no booking system has agreed to be first. Build for it, then reuse the build for the rest.
3. Businesses get a mini admin: they add their own services, team names, hours and everything else owners need to book.
4. A member books only for their own dog. No dog picker.
5. Businesses should be inside the app.
6. The founder has no admin tool today and needs a way to approve businesses.
7. Emergency vets and other kinds of business are wanted too.
8. No email. Everything happens in the app, and people are told by its own notifications, the founder included.

## Answered from the code

- **Accounts.** A manager signs in with the website's existing Google or Apple sign-in. `web/lib/auth.ts` only signs in and returns whether the account is new; it does no routing. The root layout has no auth listener, and every redirect for a user with no dog lives in `/app` pages and `AppLayoutShell`. So a corner outside `/app` never shows the dog-profile step. One account can be both an owner and a manager; a manager who opens `/app` gets the normal owner set-up.
- **Admin today.** No admin role, allowlist or page exists, and the rules read only the sign-in provider from the token. Admin work is command-line scripts (`scripts/admin-*.cjs`, `scripts/spot-*.cjs`) run with a service account key, dry run by default. Alerts go to a Slack or Discord webhook (`sendOpsAlert`, secret `OPS_ALERT_WEBHOOK_URL`).
- **Notifications.** `sendPushToUser(uid, {title, body, data})` sends to the account's iPhone app tokens (Expo) and browser tokens (`fcmWebTokens`), and sets a browser notification's link from `data.link`. The website's opt-in is `EnablePushBanner` with `web/lib/push.ts`, and its service worker is `web/public/firebase-messaging-sw.js`. The site manifest (`web/public/manifest.json`) is a standalone web app whose start page is `/app`. The iPhone app registers for push at sign-in (`mobile/app/_layout.tsx`).
- **Spots.** One spot per place and category: `spotAliases/{category}__{placeId}` points at a generated spot id, and `saveSpot` in `firebase/functions/src/spots.ts` creates both in one transaction. A removed alias marks a taken-down business.
- **Which dog.** `dogs/{uid}`. A household member's dog is the owner's document (`householdMemberIds`). Dog documents are already readable by any signed-in user.
- **Details for a carer.** The Handoff Card (`shared/careNotes.ts`, `web/components/HandoffCard.tsx`, `mobile/components/HandoffCard.tsx`) is the app's existing card of what an owner tells a groomer or sitter.
- **Reminders.** `dogs/{dogId}/reminders` already has appointment fields (`dueDate`, `time`, `location`, `timeZone`) and a scheduled push. Owners and household members can read them.
- **Public pages.** `/pack/[id]` loads through `web/lib/packDayPublic.ts`; `/b/[id]` follows it.
- **Callables.** Feature modules are factories given their dependencies (`makePackDayFunctions`, `SpotDeps` in `firebase/functions/src/spots.ts`), called from the web through `httpsCallable` in `us-central1` (`web/lib/spots.ts`, mirrored by `mobile/lib/spots.ts`).

## Left to the builder

- File and component layout, and exact copy for screens, notifications, errors and empty states, in the app's voice.
- Which details of the dog the manager sees. Start from the Handoff Card's lines. Anything a manager cannot already read is copied into the booking when the owner ticks the box, and only then.
- How the iPhone app opens a page of the website from a tapped notification.
- How a local date and time become `startsAtMs` in the business's time zone.
- Whether the 24-hour reminder and the expiry run in the existing scheduled job or a new one.
- Where the Book button and the "bookable" tag sit on the Sniff Spot screens.
- Length limits for names, notes and messages.
- The split of tests across `shared/`, the rules tests and the callable tests, following the existing suites.

## Calls made for the founder (check these)

- The business confirms each booking. Instant booking comes later, as a switch per business.
- A request holds no time; only a confirmed booking does. If the owner chose "Anyone", the business picks the team member on Confirm.
- The business can move a confirmed booking by suggesting a new time, which the owner must accept.
- A business can take any number of bookings. The only limits are on one owner: 5 open requests with one business and 20 requests a day, so one account cannot flood a business.
- Times are offered up to 90 days ahead, so a client can book the next groom before leaving. The app's own grooming reminder repeats every 6 weeks.
- A listing holds up to 50 services and 50 team members.
- Businesses use the website, not the iPhone app. A business on an iPhone adds its corner to the home screen to get notifications, and the corner walks them through it.
- The founder is told when a request has waited 24 hours, as the safety net for a missed notification.
- If notifications prove unreliable for businesses, email or texts can be added later.
- Prices show as "from $75". No per-size price lists.
- The owner gives a first name and may add a phone number, shown only to that business.
- A member needs a finished dog profile before booking: the bar Sniff Spots uses (`isCompleteDog`, which asks for three photos). Watch whether the pilot's clients drop off there.
- One manager per business and one business per account, for now. A listing cannot be handed to another account.
- Suspending cancels open requests and leaves confirmed bookings in place. The founder can bring a business back.
- The Sniff Spot page gains only a Book button and a tag.
- The pilot is free. No payment code is built.
- Dogs come to the business. Home visits are not covered.
- The founder page lives at `/admin`. The founder role is a server-only record granted once by a script, not a sign-in claim, so one list covers both access and who to notify.
- The public page can be found by search engines while the business is live.
- Times are offered in 30-minute steps, and a request expires after 48 hours without an answer.
- Emergency vets are the next project: Call now and Directions, never Book.
- The earlier idea of an owner texting a confirm link to a business that has not joined is left out.
