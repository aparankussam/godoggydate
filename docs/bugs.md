# Bug list

## Open

Known limits after the 2026-12-01 build:
- Web checked locally on 2026-12-01 (Neighbarkhood, Sniff Spots, Walkies, Pupfile, care sheet, Discover skips, report and block). iPhone Simulator checked the same day: Discover skip and Sniff again, Neighbarkhood groups, Sniff Spots, report and block, Pupfile, care notes. Not checked: the pink Playroom replay button, Past posts on screen, lost-alert report button.
- Item 8: an older iPhone build can crash in "Add a spot" if the same user added a pet store, dog sitter or other spot from a newer app.
- Item 7: a past post keeps its photo; a link someone already has works until deletion.
- Item 9: blocking does not hide a sighting already sent about your lost dog.
- Deploy Functions and Firestore rules before the apps.

### 1. Remove the AI-written "About" from the Pupfile
Logged 2026-12-01. Built 2026-12-01.

**Ask:** drop the "Written by AI from their photos" text under About. Vibe Check already covers this.

**Where it shows (web and iPhone):**
- Own Pupfile: `web/app/app/profile/page.tsx:873`; `mobile/app/(tabs)/profile.tsx:598` (header) and `:705` (About tab, shown even when the owner wrote their own)
- Matched dog: `web/app/app/dog/[matchId]/page.tsx:317`; `mobile/app/dog/[matchId].tsx:281`
- Discover: `web/components/SwipeStack.tsx:419`; `mobile/components/DiscoverDetailsSheet.tsx:96`; card tagline `mobile/lib/discover.ts:178`
- Pack dog page: `web/app/app/pack/dog/[uid]/page.tsx:244`
- Editor pre-fills About with the AI line, so saving makes it the owner's text with no label: `web/components/DogProfileForm.tsx:439`; `mobile/components/ProfileEditor.tsx:225`
- Shared fallback: `dogAboutText` in `shared/dogLabels.ts:27`

**Decided fix (2026-12-01):** remove the AI quote and its label everywhere, with no pre-fill in the editor. About shows only the owner's words. Keep the Vibe Check type card and breed read. Leave already-saved bios alone.

**Seen:** iPhone TestFlight, own Pupfile: the quote sits under the owner's About and repeats the Vibe Check card.

### 2. Care sheet: let the owner edit it and add notes
Logged 2026-12-01. Built 2026-12-01. Type: feature.

**Ask:** under Care, the handoff card should be editable, with room for notes.

**Today:** the card is built only from the profile and reminders, with no edit button and no notes: `web/components/HandoffCard.tsx`, `mobile/components/HandoffCard.tsx`.

**Decided (2026-12-01):**
- These optional fields only: feeding, walks and potty, meds and allergies, vet and emergency contact, anything else. Empty ones don't print.
- An Edit button on the card, web and iPhone, with a length limit per field.
- Store notes privately, readable only by the dog's household. Not on `dogs/{id}`, which any signed-in user can read.

### 3. Playroom: make "Play a favorite again" pink
Logged 2026-12-01. Built 2026-12-01.

**Ask:** the button should be pink to match the rest of the screen.

**Why:** it is the Today card's main action after a full lap, in the same spot as the pink "Try it".

**Fix:** pink primary style on both. `mobile/components/playroom/TodayCard.tsx:70` (`PaperButton` to `PinkButton`, with `styles.cta`); `web/components/playroom/TodayCard.tsx:63` (`btn-secondary` to `btn-primary`). The small "Play" button beside Barkle stays as is.

### 4. Discover: "See passed dogs again" wording, visibility and place
Logged 2026-12-01. Built 2026-12-01.

**Ask:** "passed" reads as passed away. Show the button right under the radius, also when no dogs are left, so skipped dogs can be tried again.

**Today:** in Discover it shows only when the deck is empty and at least one pass exists: `mobile/app/(tabs)/discover.tsx:681`, `web/app/app/page.tsx:1254`. It is also in settings. iPhone already places it after the radius block (`mobile/components/discover/DiscoverEmpty.tsx:261`); web puts it in a button row.

**Seen:** the button disappeared after Kaju matched with Cinnamon. Likely cause, not verified against the data: no passes were left.

**Decided (2026-12-01):**
- Rename to "skipped" everywhere, including the "Passed {name}" undo bar and the result messages.
- On the empty Discover screen, always show it under the radius: "Sniff again (3)", or the line "No skipped dogs" at zero.
- Never show who passed on your dog.
- Remove the button from settings, so it lives only in Discover: `mobile/app/(tabs)/profile.tsx:810`, `web/app/app/profile/page.tsx:606` (`web/components/SeePassedDogs.tsx`).
- Button label "Sniff again (3)", not "re-Woof": a skipped dog was never Woofed. Helper line: "Dogs change. A pup you skipped might be worth another sniff."
- Skips expire after 2 days while there are few users (asked 2026-12-01; raise it as the area fills up). Keep it as one shared setting in `shared/`, based on the `timestamp` passes already store. Blocked dogs stay hidden.
- Returning skips go behind dogs not seen yet.

### 5. Neighbarkhood: reply counts can't be tapped
Logged 2026-12-01. Built 2026-12-01. Wider feedback: the screen feels confusing and over-built; the layout is fine.

**Ask:** "2 replies" / "3 replies" should open the replies. Today only the Reply button does.

**Today:** the count and latest-reply preview are plain text: `web/components/neighbarkhood/PostCard.tsx:350`, `mobile/components/neighbarkhood/PostCard.tsx` (`{reply && (`). Only the latest reply is previewed.

**Decided (2026-12-01):** make the count and preview one tap target that opens the post page with all replies, worded "See all 3 replies ›" (or "See reply ›" for one). Keep the Reply button.

### 6. Neighbarkhood: "More" should change to "Less"
Logged 2026-12-01. Built 2026-12-01.

**Today:** "More" shows extra ending buttons and keeps the same label: `web/components/neighbarkhood/PostCard.tsx:424`, `mobile/components/neighbarkhood/PostCard.tsx` (`label="More"`).

**Decided (2026-12-01):** label it "Less" while open.

### 7. Neighbarkhood: 3-post limit is confusing and past posts disappear
Logged 2026-12-01. Built 2026-12-01.

**Today:**
- Limit of 3 live posts (`maxLivePerAuthor`). Closing a post also frees a slot, but the message says only "Delete one or wait for it to expire" (`firebase/functions/src/cityFeed.ts:212`).
- A closed post shows for 1 day (`CLOSED_SHOWN_MS`). The hourly `cleanupCityFeed` then deletes ended posts and their replies, so there is no history.

**Decided (2026-12-01):**
- Keep your ended posts and their replies, read-only, in your "Past" list for 30 days. They don't count toward the limit. Delete still removes at once.
- Hide meeting places and walk times on past posts. Private chats keep their current expiry.
- Check the privacy policy's retention wording before keeping posts longer.
- Limit message: "You have 3 live posts. Close one to post again."

### 8. Neighbarkhood: Sniff Spots is one long list
Logged 2026-12-01. Built 2026-12-01.

**Ask:** the purpose is unclear, spots list one by one, and adding is only visible at the very bottom. Group your spots before neighbors' spots, expandable, and show spots you share.

**Today:** category chips, then every place in one list sorted by neighbor count, then "Add a spot", then "Neighbors asking": `mobile/components/neighbarkhood/SniffSpots.tsx`, `web/components/neighbarkhood/SniffSpots.tsx` (web not read).

**Decided (2026-12-01):**
- One line of purpose, then "Add a spot" and "Ask neighbors" at the top.
- "Your spots (n)", open. Spots others also go to come first, marked "3 go here". Counts show only at 3 or more owners (`PLACE_MIN_OWNERS`); keep that.
- Categories: keep vet, groomer, daycare / boarding, trainer, park; add pet store, dog sitter and "Other". No user-made categories. Update `shared/places.ts`, its Functions copy, `shared/placeIcons.ts` and the Firestore rules if they list categories.
- Category tiles with icons, like the Neighbarkhood front page but smaller: All plus eight, three per row. Show empty ones too (replaces "only chips that have spots").
- Dog sitter: business names only, no private people or home addresses. Sitter Swap posts already cover neighbors helping each other.
- Dog shows and other dated events belong in Pack Days or posts, not spots.
- "Neighbors' spots (n)": top 3 by count, then "See all".
- "Neighbors asking (n)", above both groups when it has any.
- Counts only, never names.

### 9. Neighbarkhood: report/block fails on some posts
Logged 2026-12-01. Built 2026-12-01. Reported on iPhone. Not reproduced; cause not confirmed.

**Report:** worked for Kaju (iPhone 17 Pro Max), did not work on some posts by Katoo (iPhone 17 Pro).

**From the code (`mobile/lib/reports.ts`, `mobile/components/neighbarkhood/PostCard.tsx`):**
- No "Report or block" on your own posts and replies. Expected.
- Report (spam or inappropriate) leaves the post visible. Only Block hides it. Expected, but can look broken.
- Blocking someone already blocked is refused by `firestore.rules` (`blocks` allows create, not update) and shows "Please check your connection". Real defect if a screen still shows their post.

**Needed:** which account was signed in, the option tapped, the message shown, and a screenshot of a failing post.

**Idea (2026-12-01):** report or block any user, wherever they show up (their post, a reply, anything).

**Today:** both already act on the person, not the post. The button is offered on Discover, dog pages, chats, Pack Days, Neighbarkhood posts and replies. `LostAlertCard` (web and iPhone) has none. Other screens not fully checked.

**Decided (2026-12-01):**
- The same "Report or block" wherever another user appears, including lost alerts. Never on yourself.
- Name the person: "Report or block Cinnamon's human". Block hides everything from them.
- Keep sending the post or reply id with a report, so a reviewer sees what was reported.
- After a report, offer "Also block?".
- Blocking someone already blocked counts as success.

### 10. Neighbarkhood: group every list into yours and neighbors'
Logged 2026-12-01. Built 2026-12-01.

**Ask:** every list in Neighbarkhood splits into yours and neighbors', each expandable, instead of one long list.

**Today:** the front screen and each category show one mixed list: `mobile/components/neighbarkhood/FrontScreen.tsx`, `mobile/app/pack/city/[type].tsx` (web not read).

**Decided (2026-12-01, from a mockup of the front screen, Walkies and Up for Grabs):**
- Same pattern as Sniff Spots (item 8) on the front screen and every category: "Your posts (n)", then "Neighbors' posts (n)". Tap a heading to open or close it.
- Both open at first. Neighbors' shows the first few, then "See all".
- Nothing of yours: one line and the post button.
- Past posts sit under yours, closed until tapped. See item 7 (30 days).
- Lost dog alerts stay above both.
- Walk Buddy (Today, Tomorrow, This week) and Sitter Swap (need, offer) keep their subheadings inside each group.
- Build note: posts load in pages, so yours need their own query, and a neighbors' count can't come from loaded pages alone.
