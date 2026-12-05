# Neighbarkhood, Sniff Spots and the Discover landing: redesign

Date: 2026-12-05. Scope: web (`web/`) and iPhone (`mobile/`), kept as mirrors.

## Why

The owner wants barks, howls and replies to read like a modern social feed (Instagram, TikTok, Snap): one clean row of icons under each post, a dog header that stands apart from the message, and nothing that looks like a form. The app's own words stay: Barks, Howls, Wags, Growls. Today the cards feel crowded:

- Name and message are both heavy brown (`font-black` name, `font-bold`/`font-extrabold` body), so they blend.
- A howl can show up to five text buttons (Upvote, Reply, Edit, Delete or Report, Dispute); each reply adds "Report reply" or "Delete reply".
- Every Sniff Spots map is draggable, which traps the thumb while scrolling on a phone.
- The lost-dog bar is static amber, the same family as ordinary notices.
- Web and app style pinned posts differently.

## Goals

- One icon row per card; safety and owner actions move into "⋯".
- A clear header: photo, name, quieter meta line, type tag.
- Each post type keeps its own reaction ("I'm in", "Me too", "Saw it too"…).
- Sniff Spots reads as a score at a glance.
- The lost-dog alert reads as an emergency.
- Web and iPhone look the same.

## Non-goals

- No generic "like" or paw on barks, and no public dislike anywhere.
- No 10-mile or "Near me" radius for Sniff Spots (possible later).
- No change to how Discover picks or ranks dogs, or to the swipe cards.
- No sharing of barks.
- No change to who may see what: answer visibility rules stay exactly as in `POST_RESPONSES`.
- No new post types, no change to expiry or moderation rules.

## Anti-goals (a failure even if it works)

- Icons nobody can identify: every icon has an accessible name, and a tooltip on web.
- A card that loses its main action: a bark that asks something keeps a labeled button.
- Flashing or motion that ignores reduce motion, or flashes more than 3 times a second.
- Leaking an author-only count (for example "I'd like it") through the new icon row.
- Storing Apple map data (names, addresses, coordinates) anywhere.

## Approaches considered

1. **Restyle in place (chosen).** Keep components and data, change layout, weights, icons and menus. Almost no server work.
2. **Generic social reactions** (paw like on every bark, counts everywhere). Rejected: needs new counters and rules, and duplicates the reactions each type already has.
3. **Shared cross-platform card component.** Rejected for now: web (Tailwind/React) and app (React Native) already mirror each other file by file; a shared layer is a bigger refactor than this needs.

## The design

### 1. Card header (barks, howls, replies)

- Dog photo 40px (replies 28px) with a white inner ring and pink outer ring; paw fallback as today.
- Name: bold (black weight), 15–16px.
- Meta line under it: breed and time ("Mini dachshund · 2h"), 12–13px, semibold, `brown-mid`.
- Right side: the type tag (barks) or verdict badge (howls).
- Message: **regular weight** (400), 15–16px, line height about 1.45. This is the main fix for "name blends with message".
- Place line under the message as today (map-pin icon).

### 2. Type tags with color and time left

Tags are color-coded by type, color only on the tag:

| Type | Color family |
|---|---|
| Walkies | teal |
| Heads Up | amber |
| Found a Dog | red |
| Up for Grabs | purple |
| Ask the Pack | blue |
| Sitter Swap | pink |

While a bark is live (`isPostLive` in `shared/cityFeed.ts`), its tag carries a time-left label ("5h left") from `expiresAtMs`. Under one hour it shows minutes. Past or closed posts keep the colored tag but show no time. (Builder call: "live" means `isPostLive`, not a walk's start time.)

### 3. Action row

One row under the message, 44px touch targets, icon plus count, no text labels:

- **Barks:** [type reaction + count] [replies + count] … [⋯]
  - The type reaction icon per template: Walkies "I'm in" (walk), Ask "Me too" (raised hand), Heads Up "Saw it too" (eye), Up for Grabs "I'd like it" (gift), Found a Dog "Might be mine" (dog), Sitter Swap "I can help" (home-heart).
  - Count shows only when that answer's visibility allows it today (`everyone`; `none` and `author` keep current rules: the author sees author-only counts, others don't).
  - Heads Up's second answer "All clear now" lives in "⋯". It behaves as it does today (same answer, same visibility); once chosen, the menu item shows a check and choosing it again removes it. (Builder call.)
- **Primary labeled button stays** above the row when a bark asks something and the viewer hasn't answered: pink "I'm in · 3 dogs", amber "Saw it too · 4" for Heads Up. Answering from the button or the icon does the same thing. Once answered, the button shows the checked state as today.
- **Howls:** [bone + upvote count] [replies + count] … [⋯]. Bone is pink when you've upvoted.
- **Replies:** no row; "⋯" on the right of the reply header.
- **"⋯" menu** holds: Report or block, Dispute this howl (howls), Edit and Delete (owner), post endings (owner, as today), All clear now (Heads Up).
- No share icon (owner's decision): barks only open for signed-in members, so a shared link would mostly land on a sign-in page. Sharing barks is a separate project.

### 4. Faces and reply preview

- Walkies: "3 dogs are in" becomes a stack of up to three 22px photos plus "+N", with "Biscuit, Rex and 1 more are in". Names already show for `in`, so nothing new is revealed.
- Feed cards show the newest reply under the row (photo, name, time, one or two lines) and "See all N", skipping replies from blocked members. Feed cards carry only `replyCount` today, so this is one extra read (limit 1) per card that has replies, made when the card is shown. Accepted alongside the top-howl read. (Builder call: newest, since replies have no upvotes.)

### 5. Sniff Spots

- **List card per place:** rank number matching its map pin, name, "86% wag" (wags ÷ (wags + growls), rounded; hidden under 3 votes, shown as "New"), a thin green-over-red bar, "24 wags · 4 growls · 12 howls", and the top howl quoted with its author and bone count.
  - The top howl costs one extra read per place shown (highest `upvotes` vote with text). Accepted.
  - Order stays as today (`rankSpots`: wags minus growls, then wags, then earliest). The percent is shown, not sorted on, so one 5-wag place can't jump above a well-reviewed one. "New" places (under 3 votes) keep their place in that order. Rank numbers and pins follow this order. (Builder call.)
- **Maps:**
  - All: no map. Names and addresses may show without a map; Apple's license only requires that map data shown on a map is on an Apple map (Developer Program License Agreement, Attachment 6, 1.4). The Maps Server API documentation itself was not checked.
  - A type (Vet, Groomer…): a **locked** map (no drag, no zoom, no rotate) framed to fit that city's listed places, numbered pins matching the list. Tapping the map or a pin opens that place.
  - Place page: a full, movable map plus a "Directions" button that opens Apple Maps.
  - Suggest and vote sheets keep a small locked map of the one place.
- **Place page:** score first ("86% wag from 28 dogs" and bar), then howls with the new card.
- **Vote sheet:** two large buttons, Wag (paw, green) and Growl (red), then the optional howl box and "Send wag" or "Send growl".

### 6. Lost-dog alert bar

- Red bar (red border, pale red background), replacing amber. Amber now means Heads Up only.
- Siren (option A): the siren circle swaps red ↔ white, one full cycle every 1.2s, eased (no hard snap). Text never moves.
- Animates only while the alert is under 6 hours old; after that the siren is still red.
- Reduce motion (web `prefers-reduced-motion`, iPhone Reduce Motion): still siren, no animation.
- Found: green "Home safe" bar with a one-time paw burst (web already has `animate-paw-burst`).
- iPhone: build with Reanimated (already installed). One light haptic when an alert arrives live while the app is open on Neighbarkhood, once per alert per app session; nothing on first load or for alerts already showing. (Builder call: no separate setting exists to read, so the haptic is kept to live arrivals only.)

### 7. Pinned posts

Web matches the app: solid amber border (`amber-spine`) on a light gold background (`gold-light`), radius about 18px, "Pinned" label with a pin icon. Replaces the rose dashed frame in `web/components/neighbarkhood/FilterFeed.tsx`, the only place pinned posts are framed.

### 8. Discover landing screen

**Why:** it is the first thing a member sees. Today reminders fill half of it, the "no dogs" text and button look heavy and off-center, "No skipped dogs" is noise, "You're #1 on the list for Troy" confuses, and web and app can show different radii.

**When it shows** (owner's decision): Discover opens on this screen the first time in each app session, whether or not there are dogs; "Start sniffing" goes to the dog cards as they are today. It is also the screen when the cards run out.

**Order, top to bottom:**

1. Logo (owner's decision): on the first Discover open of each day (local date, remembered on the device), the existing `AnimatedLogo` plays once and rests on the full logo, without its 5-second replay. The rest of the day shows the still logo; tapping it replays once. Reduce motion: always still. Welcome and sign-in screens keep today's looping behavior.
2. A "due today" reminder line with Done, only when a reminder is due today or overdue.
3. Greeting: the dog's photo as a taped, gently swaying polaroid; "Good morning / afternoon / evening," and the dog's name; one line of what is waiting (dogs to meet, fresh barks). Parts that are zero are left out.
4. **Who's nearby** radar card.
5. **Fresh barks:** a sideways strip of the newest live barks in the member's city (up to 4), each topped with its type color and time left; "See all" opens Neighbarkhood. Hidden when there are none.
6. **New toys:** today's Barkle with its streak first while unplayed; then untried Playroom toys tagged "New" (`useCharms`, the same record the Playroom uses). Barkle done moves back and reads "Back tomorrow". When everything is tried the title is "Your toys" and the strip ends with "See the Playroom".

**Radar:**

- The original blue half-circle: three dashed rings, a pink inner zone, a pulse from the center. (A tilted green lawn was tried and rejected.)
- Dogs sit at their real distance and a random angle, so the radar never hints where anyone lives. Distances come from the candidates Discover already loads.
- At most 6 dogs (closest first, newer on ties); the rest are one "+N" token.
- Rings zoom to fit: 10/25/50 mi when sparse, 2/5/10 or 1/2/5 when the 6 closest fit inside the outer ring.
- Count line, never in the button: exact up to 20, then rounded down ("20+", "50+", "100+"). Candidate queries are capped (`web/lib/discover.ts`: 300 by state, 60 by latitude band), so the screen never claims more than it loaded.
- Kilometres outside the US, miles in the US; stored values stay miles.
- The radius control is a small "Within 50 mi" link under the count, opening the 10/25/50/100 choices.
- Tapping a dog opens its profile card.

**Button:**

| Situation | Button |
|---|---|
| Dogs within the radius | "Start sniffing" opens the cards |
| None within it, some farther | "Start sniffing" widens to the smallest radius that holds them, then opens the cards (builder call) |
| None at all | "Tell me when neighbors join" |
| Already on the waitlist | no button; a green "Neighbor alerts on" badge, tap to turn off. No list position shown. |

The "N skipped · Sniff again" chip shows only when there are skipped dogs.

**Removed from this screen:** the large "Today" box, "No skipped dogs", the "?" polaroid, "While you wait". "All reminders", the founding member line and the first-meeting safety reference move to Pupfile. "Host a Pack Day" stays reachable from Pack only.

**One radius per account:** today each device keeps its own (`gdd.discover.radius` in localStorage and AsyncStorage). Save it with the member's account, private to them; the local value remains the fallback.

**Delivery in two phases:**

1. The screen above with round photo tokens on the radar.
2. Photo tokens become animated cartoon dogs with a small photo-and-name badge:
   - Body size from the profile's `size` (S, M, L, XL); coat from a fixed palette (builder call: no color picking from photos).
   - Three idle moves with pauses, picked at random per visit: sniffing with puffs, wag and play bow, zoomies.
   - Moves that mean something: a dog with a live walk bark trots on a leash; a dog created in the last 7 days sparkles; a matched dog wags toward the viewer.
   - Drawn as simple vector parts (head, tail, legs) on web and iPhone; designer-drawn art can replace them later.
   - Animation runs only while the radar is on screen and stops with reduce motion.

**Later, not in this work:** night-sky radar with sleeping dogs after dark, the member's own cartoon dog at the center, "Pup of the day".

## Constraints

- Mirrors: each web component has an app twin named in its header comment; change both.
- Icons: the app uses MaterialCommunityIcons; web draws the same shapes from `web/components/mdi-paths.ts`, generated by `web/scripts/make-icons.cjs`. New icon names are added to that script. (Only the custom drawings, such as the siren, are PNGs on iPhone.)
- Apple's license: never store or log map names, addresses or coordinates.
- Accessibility: 44px touch targets; every icon button has an accessible name with its count ("Replies, 4"); `aria-pressed` on toggles; WCAG AA contrast for tag text on its tint.
- Firestore reads: the top howl (per place shown), the newest reply (per card with replies) and, on the Discover landing, the Fresh barks query (up to 4 posts, also used for the leash walk) add reads.

## What's left to the builder

- Exact tag tints and text shades within each color family (AA contrast).
- Icon choice for each reaction where MDI has several candidates.
- Whether the reply preview can reuse a reply count already loaded or needs its own read on each surface.
- Order of work across files, and tests for the new pure helpers (wag percent, time-left label).
