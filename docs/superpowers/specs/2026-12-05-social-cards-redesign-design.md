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

**Revised 2026-12-05 (owner's decision):** the "Who's nearby" radar and its cartoon dogs were built, tried in the simulator and rejected: the radar read like a sonar screen and the dogs like clip art. They are replaced by **Today's drop**, below. The radar code and its helpers in `shared/discoverLanding.ts` (`radarRings`, `radarDogs`, `radarPoint`, `radarAngles`) are deleted with it.

**Approaches considered for the replacement:** (A) a photo card stack you act on right on the landing; (B) a stories row of dog faces; (C) a daily mood pick that matches dogs. B and C need new content and look empty in a thin neighborhood. A was picked, then widened so the stack also carries Pack Days: a dogs-only stack runs dry after a swipe or two in a new city, and meeting in real life is what the app is for.

**When it shows** (owner's decision): Discover opens on this screen the first time in each app session, whether or not there are dogs. It is also the screen when the cards run out.

**Order, top to bottom:**

1. Logo (owner's decision): on the first Discover open of each day (local date, remembered on the device), the existing `AnimatedLogo` plays once and rests on the full logo, without its 5-second replay. The rest of the day shows the still logo; tapping it replays once. Reduce motion: always still. Welcome and sign-in screens keep today's looping behavior.
2. A "due today" reminder line with Done, only when a reminder is due today or overdue.
3. Greeting: the dog's photo as a small taped polaroid; "Good morning / afternoon / evening," and the dog's name; one line of what is waiting (dogs to meet, fresh barks). Parts that are zero are left out.
4. **Today's drop:** the card stack and its buttons.
5. The radius link, "Within 50 mi", opening the 10/25/50/100 choices. Kilometres outside the US, miles in the US; stored values stay miles.
6. **Fresh barks:** one full-width bark, topped with its type color and time left; a "See all · N" link beside the title opens Neighbarkhood. The bark shown is the newest live one in the member's city that asks for an answer (Ask the Pack, Walkies, Sitter Swap), else the newest of any type. Hidden when there are none. (Owner's decision: one card, no sideways strip, so the stack is the only thing to swipe. Barks are not cards in the stack, so nothing shows twice.)
7. **New toys:** one card with a "See all" link beside the title that opens the Playroom. Today's Barkle with its streak while unplayed; after that, one untried Playroom toy tagged "New" (`useCharms`, the same record the Playroom uses). Hidden when Barkle is played and every toy is tried.

**Today's drop, the stack:**

- One card on top, tilted slightly, with the next card peeking behind it. Thin bars across the top of the card show how many cards the drop holds and which one this is.
- What goes in, in this order:
  1. Dogs to meet within the radius, best fit first (the order `sortFeed` already gives), at most 5.
  2. Upcoming Pack Days in the member's city that they have not joined and do not host, soonest first, at most 2.
- **Dog card:** the hero photo fills the card. One sticker: age word and distance ("Pup · under 1 mi"). Under the photo: the name, and one line saying why the two dogs fit. That line is the first entry of `calculateCompatibility(...).reasons` that is about the dogs themselves ("Same energy level", "Both listed fetch"); the vaccinated, vet-check and distance reasons are skipped. With no such reason, the line is the breed. The fit number is not on the card; it stays in details.
- **Pack Day card:** a green card with a "Pack Day · tomorrow" style sticker, the title, place, time and how many dogs are going.
- **Buttons under the stack:** a round skip, one pink button, a round details. The pink button reads "WOOF" on a dog and "I'm in" on a Pack Day.
  - WOOF and skip on a dog are the same swipes the deck records today; a match opens the existing match flow.
  - "I'm in" joins the Pack Day the way the Pack tab does. Skip on a Pack Day only hides it from the drop for the rest of the day, on this device.
  - Details opens the dog's profile card or the Pack Day page.
- Dragging the top card left or right does the same as skip and the pink button.
- **Motion:** the card follows the finger and springs back or flies off; a "WOOF!" stamp lands on the photo; the next card slides up; one light haptic on each. Reduce motion: no tilt, no spring, no stamp animation; cards cross-fade.
- Counts shown anywhere are exact up to 20, then rounded down ("20+", "50+"). Candidate queries are capped (`web/lib/discover.ts`: 300 by state, 60 by latitude band), so the screen never claims more than it loaded.

**When the drop ends or is empty:**

| Situation | Top card | Buttons |
|---|---|---|
| Drop finished, more dogs within the radius | "That's today's drop" | "Keep sniffing" opens the regular deck; "Second chance · N skipped" only when N > 0 |
| Drop finished, no more dogs | "You sniffed the whole block" | "Second chance · N skipped" only when N > 0; "Look farther" opens the radius choices |
| No dogs within the radius, some farther | The farther dogs as normal dog cards with an "Outside your 50 mi" sticker. The saved radius does not change. | skip, WOOF, details |
| No dogs and no Pack Days anywhere | The member's own dog card with a "First on the block" sticker and the line "What neighbors see when they land". Tapping it opens Pupfile. | "Ping me when a pup lands" (pink); "Invite a dog friend"; "Host a Pack Day" |
| Same, alerts already on | The same card | A green "Neighbor alerts on" badge, tap to turn off, in place of the pink button; "Invite a dog friend"; "Host a Pack Day". No list position shown. |

- "Ping me when a pup lands" is today's "Tell me when neighbors join" waitlist action under a new label.
- "Invite a dog friend" reuses the share message in `mobile/components/GrowPackCard.tsx`; web copies the same text or uses the browser's share sheet where it exists.
- The stack never shows an invented dog, photo or count.

**Removed from this screen:** the radar and cartoon dogs, the separate "Start sniffing" button, the large "Today" box, "No skipped dogs", the "?" polaroid, "While you wait". "All reminders", the founding member line and the first-meeting safety reference stay on Pupfile. "Host a Pack Day" returns here only in the empty state above.

**One radius per account:** unchanged. It is saved with the member's account, private to them; the local value remains the fallback.

**Later, not in this work:** a row of nearby dog faces above the stack once neighborhoods are busier; "new pups at 6pm" timed drops; vibe tags on the card drawn from Dogtype.

## Constraints

- Mirrors: each web component has an app twin named in its header comment; change both.
- Icons: the app uses MaterialCommunityIcons; web draws the same shapes from `web/components/mdi-paths.ts`, generated by `web/scripts/make-icons.cjs`. New icon names are added to that script. (Only the custom drawings, such as the siren, are PNGs on iPhone.)
- Apple's license: never store or log map names, addresses or coordinates.
- Accessibility: 44px touch targets; every icon button has an accessible name with its count ("Replies, 4"); `aria-pressed` on toggles; WCAG AA contrast for tag text on its tint.
- Firestore reads: the top howl (per place shown), the newest reply (per card with replies) and, on the Discover landing, the Fresh barks query (the newest 12 posts, to pick the one shown and the count) and the upcoming Pack Days query add reads.

## What's left to the builder

- Exact tag tints and text shades within each color family (AA contrast).
- Icon choice for each reaction where MDI has several candidates.
- Whether the reply preview can reuse a reply count already loaded or needs its own read on each surface.
- Order of work across files, and tests for the new pure helpers (wag percent, time-left label).
