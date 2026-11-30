# Neighbarkhood conversations

Date: 2026-11-29 · Status: approved by the owner on 2026-11-29. Do not build until the owner says so.

Mockups (the visual source of truth for layout, private until shared):
https://claude.ai/artifact/UMxvxv6ifNidbSn4qBWox8

| Board | What it shows |
|---|---|
| 1. Front screen | The two views, lost-dog banner, Mine row, eight tiles, latest from neighbors, pinned Bark |
| 2. Inside a category: Walkies | Walks grouped by Today, Tomorrow, This week |
| 3. Inside a category: Sniff Spots | Places with dog counts, and neighbors asking for a place |
| 4. A post and its replies | Author, who's in, public replies, quick replies, report or block |
| 5. All: every post type | One card per post type, plus a closed "Reunited" card |
| 6. Bark: choose a type | The type chooser, including "My dog is lost" |
| 7. Plan a walk | The walk form: day, time, place, note, preview |
| 8. Mine | Your posts with one action each, walks you joined, private chats |
| 9. Your post: pick who gets it | The poster choosing between dogs who asked |
| 10. Private chat, then gifted | The chat that opens after a pick, and the closed card it produces |

The example member is Otis. Counts and names in the mockup are examples. Where the
mockup and this document disagree on behavior, this document wins.

## Why

The owner's report: Neighbarkhood is meant to be the social part of the app, but
nothing in it is conversational. You can't tell who posted, you can't respond, and
every post is a dead end.

The code confirms it. The feed was built as a notice board ("no open forum"):

- **Posts are anonymous.** `authorDogName` is saved on every `cityPosts` doc, but
  neither app reads or shows it (`mobile/lib/cityFeed.ts`, `web/components/CityFeed.tsx`).
- **The only action on someone else's post is "Report or block"**
  (`mobile/components/CityFeed.tsx`).
- **There is no path to the author.** Contact details are rejected with "Neighbors can
  reach you through a Pack Day or a match" (`firebase/functions/src/cityFeed.ts`), but a
  post links to neither.
- **The poster hears nothing back.** No responses, no notification; the post expires.
- **Lost-dog alerts are the exception.** They have "I'm helping" and "Report a
  sighting", and they are the only feed items that feel alive.

Research behind the direction:

- Newcomers who got a reply to their first post were 12 points more likely to post
  again (Joyce & Kraut 2006, cited in MIS Quarterly 2025).
- Buy Nothing answers in public under the post, the giver picks the recipient, cold
  private messages are discouraged, and the giver closes the post as "Gifted".
- On Nextdoor, one in four neighbors use it for pet advice, and one in five offer to
  physically help search for a lost pet (Nextdoor's own research).
- DogHood added one-tap playdate invites and advice templates in July 2026, with
  private messaging only after a mutual connection (its own press release).
- Facebook Marketplace's canned "is this available?" shows that one-tap replies need
  real meaning or they become noise.

## Goals

1. **Every post shows who posted it**: the dog's photo, name, breed and age, opening
   a card for that dog with a Woof button.
2. **Every post type can be answered** with a one-tap response that means something for
   that type, plus a short text reply.
3. **Every post has an ending** the poster can reach in one tap, and the ending is
   visible to neighbors for a day.
4. **Private chat exists only after the poster picks someone.**
5. **The poster is told** when someone responds.
6. **Two views in the tab instead of three**: Pack Days first, Neighbarkhood second.
   Sniff Spots becomes a Neighbarkhood category that replaces "Recommend".
7. **Neighbarkhood opens on a front screen of categories**, not a mixed feed, so a
   busy category does not bury the others.
8. **One place for your own things**, called Mine.

How we'll know it worked: the share of posts that get at least one response within
24 hours, the share closed by their poster, and the share of posters who post again.

## Non-goals (first version)

- Polls on Ask the Pack.
- A "walk again?" prompt after a walk, or turning repeat walks into standing groups.
- Trust badges on authors ("Been to 2 Pack Days").
- Nudging likely helpers when a question sits unanswered. The existing push in
  `askPlaceRec` to owners who tagged that category stays.
- A compatibility or fit label on walks.
- Search.
- A personal "spots" section on the Pupfile.
- Any change to the Pack Days view, the Matches tab, chat unlock, or how a match is
  made once a Woof is recorded.

## Anti-goals

- A stranger can message another member privately without that member choosing them.
- A post type that cannot be answered.
- Like counts, karma or leaderboards.
- Free-form posts with no type.
- Showing which member uses which vet, groomer or other place unless that member
  chose to say so.
- More than a handful of pushes a day from this feature.
- A front screen that reads as a wall of zeros in a quiet city.

## Constraints

- **Both apps.** The iPhone app (`mobile/`) and the web app (`web/`) show the same
  feature. `web/app/app/pack/page.tsx` and `web/components/CityFeed.tsx` mirror the
  mobile screens today.
- **Shared rules stay import-free and mirrored.** `shared/cityFeed.ts` has a
  byte-identical server copy (`firebase/functions/src/cityFeedRules.ts`), and
  `shared/places.ts` has one too (`placeKeys.ts`). Tests check both.
- **Clients never write `cityPosts` directly.** Posting goes through callables so the
  content filter, template rules, limits and eligibility run on the server. Responses,
  replies, picks and closes must be validated on the server to the same standard.
- **The push cap.** Non-urgent pushes are capped at 2 a day per member
  (`firebase/functions/src/notifyLimit.ts`). Kinds `urgent`, `reminder` and `direct`
  are exempt.
- **App Store rule 1.2.** All new member-written content (replies, photos, chat) needs
  the content filter, report, and block.
- **Existing posts keep working.** No data migration. Live posts created before this
  ships must still display and expire.
- **Older app builds keep working.** The server keeps accepting posts in today's
  shape. A walk posted without a start time expires 24 hours after posting, as today,
  and is listed under the day it was posted.
- **The design system.** Paper cards, ink outline, one pink action per screen, filled
  glyphs in place of emoji (`mobile/components/pack/kit.tsx`).
- **Privacy promise on places.** Today a member's place tags are private, and a place
  shows a count only once 3 or more owners use it.

## Approaches

Three ways to make posts answerable were considered:

- **A. Public replies under each post, private chat only after the poster picks
  someone. (Picked.)** One-tap answers plus short text. Reuses the Pack Day chat
  pattern, the content filter, report/block and expiry. Cost: one more surface to
  moderate.
- **B. Private message only.** A "Message" button on every post. Least to build, but
  the feed still looks dead to everyone else, answers are lost to the next asker, and
  strangers can message each other without a match.
- **C. One-taps only, no text.** Cheapest and nearly nothing to moderate, but questions
  and place requests still can't be answered.

The owner asked for a mockup with everything added, reviewed it, and approved A.

Two structure choices were also made with the owner:

- **Category front screen instead of a mixed feed with filters.** The owner's idea:
  one tile per post type with its count, plus All and Mine.
- **Two views instead of three.** Sniff Spots as its own view was a private form with
  a mostly empty public side. Its public half moves into Neighbarkhood as a category
  and takes over from "Recommend". The owner rejected a separate personal spots
  section on the Pupfile.

## The design

### 1. The tab

- The bottom tab holds two views: **Pack Days** (default) and **Neighbarkhood**.
- The third view, Sniff Spots, is removed. `?view=spots` links open the Sniff Spots
  category. `?view=feed` links keep opening Neighbarkhood.
- The bottom tab label changes from "Pack Days" to "Pack" (my call, see the end).
- The Pack Days view shows a one-line link to Neighbarkhood when there is new
  activity there, in place of today's two nudge rows.

### 2. Neighbarkhood front screen

Top to bottom, fitting one phone screen without scrolling:

1. **Lost-dog banner.** Active lost alerts in the member's city, as today, in a compact
   form with "I'm helping". Hidden when there are none.
2. **Mine row.** Full width. Shows how many of the member's things have something
   new, and whether a pick is waiting.
3. **Eight tiles**, two columns: All, then the seven categories below.
4. **Latest from neighbors.** The two most recent things other members did in the
   city (posted, replied, closed a post). Each opens that post.
5. **"Bark to your neighbors"**, pinned above the tab bar. This is the screen's one
   pink action.

Each category tile shows the category name, the number of live posts in the member's
city, and one line of detail:

| Category (template key) | Tile detail line |
|---|---|
| Walkies (`walk_buddy`) | When the next walk is |
| Up for Grabs (`free_lend`) | How many are new |
| Sniff Spots (`recommend`) | Number of places, and number of neighbors asking |
| Sitter Swap (`sitter_swap`) | How many are new |
| Ask the Pack (`ask`) | How many are new |
| Heads Up (`heads_up`) | The newest alert, shortened |
| Found a Pup (`found_dog`) | Where the newest one was found |

- **Counts cover every live post in the city**, not only the ones loaded.
- **"New" means since this member last opened that category on this device.**
- **An empty category stays visible** with a dashed border and an invitation ("Ask the
  first one") in place of a zero.

### 3. Inside a category

Every category screen has a back button to the front screen, the list, and a post
button that opens that type's form directly.

| Category | How the list is ordered |
|---|---|
| Walkies | By walk time, under Today, Tomorrow, This week |
| Up for Grabs | Available first, newest first |
| Sniff Spots | Two sections, see section 8 |
| Sitter Swap | Two groups: "Need a sitter" and "Can help" |
| Ask the Pack | Unanswered first, then newest activity |
| Heads Up | Newest first |
| Found a Pup | Active lost-dog alerts on top, then newest first |

**All** lists every live post in the city, newest activity first, so a post with a
fresh reply moves up. It must page through all live posts. Today the app loads 60
with a query ordered by expiry, which can drop new long-lived posts in a busy city.

### 4. A post

Every post card and post screen shows:

- The author's dog: photo, name, breed, age. Tapping opens that dog's profile.
- The type, how long ago it was posted, and how long it has left.
- The text, the place if any, and the photo if any.
- The responses so far and a preview of the latest reply.
- The one-tap answer for its type, and Reply.
- "Report or block" on every post and reply written by someone else.

**The dog card (owner's decision).** Tapping an author, a replier or a dog in a
"who's in" list opens a card for that dog. Today the only profile screen is keyed by
a match (`mobile/app/dog/[matchId].tsx`), so this is a new screen in both apps.

- It shows photos, name, breed, age and personality, with report or block.
- It has a **Woof** button. A Woof here is the same like that a right swipe in
  Discover records (`recordSwipe` in `mobile/lib/matching.ts`). A mutual Woof creates
  a match in the usual way. This makes Neighbarkhood a second way into matching.
- Every rule Discover applies to a like applies here: unsafe pairings, owner limits
  and blocks. A dog Discover would not let this member like gets no Woof button.
- A dog the member already Woofed shows "Woofed". A matched dog shows a link to the
  match chat in place of the button.
- The member's own dog card has no Woof button.

### 5. Answering

| Type | One-tap answer | Who sees who tapped | Poster ends it with | Private chat |
|---|---|---|---|---|
| Walkies | I'm in | Everyone sees names | Nothing: it ends 2 hours after the walk starts | No |
| Up for Grabs | I'd like it | Count to all, names to poster | Pick, then "Mark as gifted" | After the pick |
| Sniff Spots (a request) | We go to [one of my spots] | Everyone, as a reply | Got my answer | No |
| Sitter Swap | I can help (or "Yes please" on an offer) | Count to all, names to poster | Pick, then "Sorted" | After the pick |
| Ask the Pack | Same question | Count only | Got my answer | No |
| Heads Up | Seen it too / All clear now | Counts only | All clear | No |
| Found a Pup | Might be mine / Saw them too | Count to all, names to poster | Pick, then "Reunited" | After the pick |

- **A one-tap answer is a toggle.** One per member per post, and tapping again removes
  it.
- **Text replies** are public to the city, up to 280 characters, on every type.
- **Quick replies** on walks only: "On my way", "Running late", "Next time!". They post
  as ordinary replies.
- **"Same question"** adds to a count and subscribes that member to answers.
- **Closed posts get a "Cheer" one-tap**, shown as a count.
- **The poster can remove a reply** on their own post.

### 6. Picking, private chat and closing

For Up for Grabs, Sitter Swap and Found a Pup:

1. The poster sees the dogs who tapped the one-tap answer, each with their dog card,
   distance and their latest reply.
2. The poster picks one. There is no first come, first served.
3. Picking opens a private chat between the poster and the picked member. Everyone
   else sees the post as claimed, without the picked dog's name.
4. The poster can pick someone else until the post is closed. The earlier chat ends.
5. The poster closes the post from the chat or from Mine.

For every type:

- **The poster can always end a post without the listed path.** "Close" ends it with
  no pick (given away offline, nobody asked, no longer needed). "Delete" stays, as
  today, and removes the post with its replies and any private chat at once.
- **A walk can be cancelled** by its poster. Everyone who tapped "I'm in" is told.
- **A closed post stays visible for 24 hours** as a small card with an outcome line
  and the Cheer count, above the post's own text. Then it is removed like any expired
  post. There is no item field: the outcome line is built from the type and names.

| How it ended | Outcome line | Names the picked dog |
|---|---|---|
| Up for Grabs, gifted | "Gifted to Mochi" | Yes |
| Sitter Swap, sorted | "Sorted" | No: it would show when someone is away |
| Found a Pup, reunited | "Reunited" | No |
| Got my answer | "Answered" | No |
| Heads Up, all clear | "All clear" | No |
| Closed with no pick | "Closed" | No |
| Walk cancelled | "Cancelled" | No |
- **The private chat** lives under Mine, not in the Matches tab.
  - **It is always free (owner's decision).** It never uses the match-chat paywall.
  - **Phone numbers and links are blocked (owner's decision)**, with the same check
    posts use, so it can't be used to get around paid match chat. It also passes the
    content filter and server moderation.
  - It shows a "meet somewhere public" tip the first time it opens.
  - It becomes read-only when the post closes and is removed 7 days after the pick.

### 7. Mine

One screen, opened only from the Mine row. Three sections:

- **Your posts.** Each live post with its status and one main action: "Pick who gets
  it", "Got my answer", "All clear". Close, Cancel (walks) and Delete sit behind a
  secondary "More" control. The limit of 3 live posts stays and is shown.
- **You're in.** Live posts the member responded to: walks joined, things asked for.
  Each has a way to withdraw.
- **Private chats.** Chats opened by a pick, the member's own or someone else's.

The number on the Mine row counts items in these sections with activity the member
has not seen.

### 8. Sniff Spots as a category

The category has two sections.

**Where the Pack goes**

- Lists places in the member's city, filterable by the five existing place
  categories (vet, groomer, daycare, trainer, park).
- A place used by 3 or more owners shows its count, as today.
- **New:** a place used by 1 or 2 owners is listed as "New spot" with no count.
- The member's own places are marked "You go here". Tapping removes the tag.
- Other places have a one-tap "We go here" that adds the member's tag.
- "Add a spot" opens today's form: category and name.

**Neighbors asking**

- Lists live `recommend` posts: a neighbor asking for a place in a category.
- "Ask neighbors for a spot" creates one. The existing push to owners who tagged
  that category stays.
- **Its gate is today's `askPlaceRec` gate**, not the posting gate: once a day per
  category, no account-age rule, and it does not count toward the 3 live posts. A
  request with no detail uses the canned text, as today. The optional free-text
  detail is filtered like any post and needs posting eligibility; a member without
  it can still send the canned request.
- The one-tap answer "We go to [place]" offers the member's own tagged places in
  that category. It posts a public reply naming the place, with a line saying
  neighbors can see it. This is the only way a member's place becomes visible to
  others, and it happens one answer at a time.
- Text replies work as on any post.

Changes to the `recommend` type:

- Its label becomes "Sniff Spots". The key stays `recommend`, so no data moves.
- It is for place requests only. Tips that are not about a place go to Ask the Pack.
- Live `recommend` posts with no category, created before this ships, appear under
  "Neighbors asking" until they expire.

### 9. Posting

- **"Bark to your neighbors"** opens a type chooser with the seven types and a
  "My dog is lost" row that opens the existing lost-dog flow. The lost-dog button
  that sits on the feed today is removed from there.
- **Posting from inside a category** skips the chooser.
- Limits are unchanged: 280 characters, 3 live posts per member, the same
  eligibility rule for posting.

| Type | Form |
|---|---|
| Walkies | Day (today, tomorrow, or a date up to 7 days out), time, place (required, with the member's tagged parks offered), optional note, and a preview |
| Up for Grabs | Text, optional photo, optional place |
| Sniff Spots | Category and optional detail |
| Sitter Swap | "Need a sitter" or "Can help", then text |
| Ask the Pack | Text |
| Heads Up | Text and place (required) |
| Found a Pup | Text, place (required), optional photo. Keeps today's list of active lost dogs |

How long posts stay up:

| Type | Stays up |
|---|---|
| Walkies | Until 2 hours after the walk starts (today: 24 hours after posting) |
| Sniff Spots | 7 days (today: 14) |
| All others | Unchanged: Ask 3 days, Up for Grabs 7, Found a Pup 3, Heads Up 2, Sitter Swap 7 |

### 10. Notifications

| Event | Who gets it | Kind |
|---|---|---|
| First response or reply on your post, then at most one more an hour per post | Poster | `direct` |
| You were picked | Picked member | `direct` |
| Message in a private chat | The other member | `direct` |
| "Might be mine" on your Found a Pup post | Poster | `direct` |
| Your walk starts in an hour, with who's in | Poster and everyone in | `reminder` |
| A walk you joined was cancelled | Everyone in | `reminder` |
| A reply on a post you answered or follow | That member | `social` (capped) |
| Your Up for Grabs or Sitter Swap post ends tomorrow | Poster | `social` (capped) |

- The daily digest and the found-dog push to lost-dog owners stay as they are.
- Tapping a push about a post opens that post, in both apps.

### 11. Safety

- **Replies** pass the content filter and the same links-and-contact-details check as
  posts. A member can send up to 20 replies a day.
- **Server moderation.** Replies and private chat messages also get the after-write
  moderation that Pack Day chat messages get today
  (`firebase/functions/src/packDayChat.ts`, `moderation.ts`).
- **Who can respond:** any member with a complete dog profile. Posting keeps its
  stricter rule.
- **Blocking:** when either member has blocked the other, neither sees the other's
  posts, replies or names, and neither can respond to or be picked by the other.
- **Reports** cover posts, replies, photos and private chats, through the existing
  report sheet.
- **Photos:** one per post, on Up for Grabs and Found a Pup only.

## Left to the builder

- How responses, replies and private chats are stored, and whether they go through
  callables or guarded direct writes, as long as the server enforces the rules above.
- How category counts, "new" markers, latest activity and the Mine count are
  computed and kept current.
- How All pages through posts in newest-activity order.
- Whether author details are copied onto the post or loaded from the dog profile.
- Which existing screens and components are reused (`/places`, `PackDayCard`, the
  Pack Day chat screen, `LostAlertCard`).
- Analytics event names, following `ANALYTICS-EVENTS.md`. The loop to track is
  posted, first response, picked, closed.
- Build order. A sensible one: author and post screen with one-taps and the new
  front screen; then replies and notifications; then pick, private chat and closing;
  then the Sniff Spots merge. Each step lands in both apps.

## Calls I made that the owner has not confirmed

1. The bottom tab is renamed "Pack".
2. Places with 1 or 2 owners are listed as "New spot" without a count. In a very
   small city a neighbor could guess whose it is.
3. Responding needs only a complete profile, a lower bar than posting.
4. Responses and replies to your own post push as `direct`, outside the 2-a-day cap,
   limited to one an hour per post.
5. A private chat is removed 7 days after the pick.
6. Heads Up posts do not close automatically on "All clear" taps. Only the poster or
   expiry closes them.
7. Photos are optional and are not screened beyond report and block, the same as
   Pack Day chat photos today.
8. Sniff Spots requests stay up 7 days, down from 14.
9. A closed post names the picked dog only for Up for Grabs. Sitter Swap and Found a
   Pup do not name anyone.
10. A poster can close or delete any post without picking, and can cancel a walk.
11. A Sniff Spots request keeps today's lighter gate; only its free-text detail needs
    posting eligibility.
12. Older app builds keep posting walks without a start time.

## Decided by the owner during review

- The dog card has a Woof button (section 4).
- The private chat is free, with phone numbers and links blocked (section 6).
