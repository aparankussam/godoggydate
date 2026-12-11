# Pack Day hosting: plans first, flyer before posting

Date: 2026-12-11
Mockups: [Pack Day hosting mockups](https://claude.ai/artifact/HbCdgb6bs2HC1nf7VHNb77) (six linked phone screens; press Play on "1 · Pack tab")

## Why

Hosting a Pack Day feels overwhelming. On iPhone the form shows 31 date buttons in a sideways scroll, 16 hour buttons, 4 minute buttons, 4 durations and 9 dog limits; on the web the start time is one 64-item list. Every field is asked every time, the date shows twice, and the host types a title for something the app could name.

The owner wants hosting to feel like a top consumer app: a host should go from the Pack tab to a posted, shared Pack Day in about four taps, and enjoy it.

Research behind the choices (sources in the chat, summarised):
- Nielsen Norman's "eliminate, automate, simplify": cut questions, infer what you can, then make the rest fast.
- Lists longer than about 15 options are slow and error-prone; under about 6, show the options as buttons.
- Today, Tomorrow and Next week cover most date picks; scrolling through dates frustrates people.
- People rarely change a default, so a wrong default (like a pre-filled date) gets posted by mistake.
- Apple Invites makes the invitation itself the form, with a preview before sending.

## Goals

- Plans first: the host taps a ready-made plan, then answers only "Where?".
- A flyer preview, which is the same card neighbors will see, before anything is created.
- After posting, push the host to invite and share, since an unseen Pack Day fails.
- One flow, same steps and words, on web and iPhone.

## Non-goals

- No change to what a Pack Day is: `createPackDay` keeps its inputs and server checks (`shared/packDay.ts`, `firebase/functions/src/packDay.ts`).
- No maps, place search service or distances. `placeName` stays free text; Sniff Spots (Apple Place IDs) is not wired in.
- No change to standing groups (`/pack/group/new`), except that it may later reuse the new date and time picks.
- No change to the Neighbarkhood, Sniff Spots or other Pack tab views.

## Anti-goals (would make this a failure even if it works)

- Pre-filling the date or place. The host must tap both; a starter plan may propose a date but the host sees it and can change it before preview.
- Ticking the rules box for the host.
- Hiding what will be posted: the flyer must match the real Pack Day card.
- A different flow on web and iPhone.

## Approaches considered

1. **Plans first, with a full form behind "Make my own"** (picked). Fastest for most hosts; the form stays for control.
2. **One editable ticket, pre-filled.** Fewer screens, but pre-filled fields get posted unchanged by mistake.
3. **One question per screen.** Calm, but the most taps every time, even for repeat hosts.

The owner tried mockups of all three and picked plans first, with the ticket as "Make my own".

## The design

Screen numbers match the mockups.

### 1 · Pack tab (Pack Days view)
- A large "Host a Pack Day" card at the top ("Pick a plan, pick a spot. About 30 seconds."), opening screen 2. Replaces the small "Host one" button and the empty-state button as the main way in; keep the gates (signed out, no dog) as they are.
- If the member hosts an upcoming Pack Day, a pinned row: date badge, title, "Tomorrow 9 AM · 5 of 8 going", opening its page.
- Filter chips: This weekend, Next week, Shy-dog friendly (= format `slow-walk`).
- Pack Day cards: drawn scene per format, a date badge, format tag, title, time and place, attendee initials, "3 of 6 going", and "Save a spot" (the existing join).
- "Start a standing group" stays as a row lower down.

### 2 · Pick a plan
- Title "What should {dog} host?", "Step 1 of 2".
- Three plans, each with a picture, a name using the dog's name, a real date and time, and the format:
  - "{dog}'s Saturday stroll": the next Saturday (or "Tomorrow" when that is Saturday), 9 AM, Pack walk.
  - "Little legs club": the next Sunday, 10 AM, Small-dog social. Shown only when the host's dog is small.
  - "Calm walk after work": the next weekday at least two days out, 5:30 PM, Slow parallel walk.
- All plans: 60 minutes, 8 dogs (today's defaults).
- Tapping a plan opens it in place: chips for its date and "60 min · up to 8 dogs", a "Change" link to screen 2b with the plan's values, then "Where should everyone meet?" with up to two suggested spots and a search field.
- Suggested spots: the host's own past Pack Day place names, newest first ("where you hosted last time"). No suggestions for a first-time host; the field alone.
- "Make my own" (dashed card) opens screen 2b empty.
- Pinned bottom bar: the plan's date and time and the chosen spot, with "See flyer". Until a plan and a spot are chosen, tapping it says what is missing ("Pick where to meet first").
- Plan dates must pass the same rules as the form: at least 60 minutes ahead, within 30 days, start time 6:00 AM to 9:45 PM, and a real wall-clock time on that date.

### 2b · Make my own
- One ticket: What (3 buttons), When (Tomorrow, the next weekend day, the one after, "Other day" opening a month calendar limited to 30 days), start time buttons (8, 9, 10 AM, 5, 6 PM, "Other" opening the full 15-minute list from `packDayStartTimes()`), Where (field and suggestions), "60 min · up to 8 dogs · Change" opening duration and dog-count buttons, and the title written for the host and editable.
- No date selected at first. Same bottom bar and checks as screen 2.

### 3 · Flyer preview
- "Here's your flyer", "Step 2 of 2". The card neighbors will see: picture, format tag, title, when (with end time), where, "{dog} is hosting · 8 spots open".
- Each line has "Change", going back to the screen that set it with the values kept.
- The Pack Day rules (from `PACK_DAY_RULES`), then an unticked "I'll follow these and remind my guests" box.
- Bottom bar: "Post it". Without the tick it says "Tick the rules box to post". Posting calls `createPackDay`; its errors show in the bar and nothing is lost.

### 4 · Posted
- "You're on the map", the title, time and place.
- "Invite dogs {dog} already likes": up to three matches with an open chat, most recent first, each with an Invite button that posts the Pack Day link in that chat (decision 1).
- "Share the flyer" (the existing flyer image and share), "Add to calendar" (existing .ics / save the date), "See my Pack Day".
- This can be the existing Pack Day page in its "just created" state (web already routes to `/app/pack/{id}?new=1`).

### 5 · Your Pack Day (host view)
- Photo header, "You're hosting", title.
- Two tiles: "Starts in 17 hours" with the time span, and "5 of 8 going" with filled dots.
- Place with Directions (existing maps link) and "Check-in opens at 8:30 AM" (existing 30-minute rule).
- "Who's coming": each dog with breed, size and age, a dog-mix line ("3 small, 2 medium"), and notes from the dog's profile such as shy or reactive cautions (existing `dogMixLine` and caution data in `shared/packGroup.ts`).
- The Pack Day chat with its latest message.
- Bottom bar: "Invite more", "Share flyer". A quiet red "Cancel Pack Day" at the end (no "Edit details"; see decisions).

## Pictures

Plans and flyers need a picture. Use the host's dog's first photo for Pack walk and Small-dog social; use a drawn evening park scene for Slow parallel walk. Drawn scenes per format also stand in on Pack Day cards in the list. No stock photos.

## Constraints

- Web (`web/app/app/pack/…`) and iPhone (`mobile/app/pack/…`, `mobile/app/(tabs)/pack.tsx`) both change. Shared logic (plan dates, title writing, suggested spots ordering) goes in `shared/` with tests; if Cloud Functions need it, keep the mirror rule in `shared/serverMirrors.test.ts`.
- iPhone has no date-picker package; "Other day" must be built without one or wait for a native build (the current screen's comment explains why).
- Server checks stay authoritative; the client checks only so errors show early.
- Text stays in the app's voice; keep "Pack Day" and the playful brand words.
- Touch targets at least 44 px; real buttons and labels; works with screen readers.

## Owner decisions (2026-12-11)

1. **Inviting matches (screen 4 and "Invite more"): post the Pack Day link into each chosen match's existing chat.** No new push type. The message goes through the same chat send path (and content filter) as any message, from the host, with a short line such as "Kaju is hosting a Pack Day: {title}, {when}" and the Pack Day link. Only matches with an open chat are listed; if chat is locked for a match (paywall), leave that match out.
2. **"Neighbors get a heads-up": removed.** The flyer's bottom bar shows no such line. A Neighbarkhood post on posting is a later change.
3. **"First Pack Day" tag: dropped.** Attendee notes come only from their dog profiles.
4. **"Edit details": dropped.** Screen 5 keeps "Cancel Pack Day"; no edit callable is built.

## Answered from the code

- **Which dog.** One dog per account: the profile is `dogs/{uid}` and a Pack Day stores `hostDogName`. "{dog}" is that dog; no picker is needed.
- **Time zone.** Same as today: plans and the form work in the device's local time and send `localDate`, `localTime` and `startsAtMs`, as the current web and iPhone forms do. No change to how the server checks them.
- **Who's coming.** The apps already read each attendee's `dogs/{uid}` profile (`loadDogCards` in `mobile/lib/packDay.ts`), so no rules change. Notes come from what each owner already put on their dog's profile (temperament such as "reactive on leash only", stated limits); `dogsWithCautions` and `detectUnsafePairings` flag clashes. Nothing new is revealed to the host beyond what the profile already shows.
- **Matches for invites.** Read from the existing matches the Matches tab uses; most recent first, up to three.
- **Cancel.** `cancelPackDay` exists and already notifies attendees; screen 5's Cancel uses it.

## Left to the builder

- Exact copy for errors and empty states, in the app's voice.
- Component split and file layout on each platform.
- How the plan and its values pass between screens (route params or local state).
- The drawn scenes' final artwork.

## Calls made for the owner (check these)

- Distances ("0.4 mi") are dropped: places are free text with no coordinates.
- The small-dog plan only shows for small dogs.
- Suggested spots come only from the host's own past Pack Days, not other people's.
- Plan defaults are 60 minutes and 8 dogs, the same as today.
- "Other day" is a hand-built month grid (next 30 days) on both web and iPhone, so the two match and iPhone needs no new native package.
