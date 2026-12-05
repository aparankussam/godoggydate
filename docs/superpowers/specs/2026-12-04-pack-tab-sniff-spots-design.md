# Pack tab: three views, feed filters, My Barks tabs and new Sniff Spots

Date: 2026-12-04. Status: draft for the owner's approval. Nothing is built.

Lines marked **(call)** were filled in by the designer, not asked for. The owner can overrule any of them.

## Intent

- Make the Neighbarkhood tiles filter one feed in place, instead of opening separate screens.
- Make a member's own activity (posts, comments, private chats, history) easy to find under My Barks.
- Rework Sniff Spots into "Google reviews meets Reddit": neighbors suggest real businesses, wag or growl at them, and discuss them.

Platforms: iPhone and web, matching.

## Non-goals and anti-goals

- No business accounts.
- No distance radius.
- A business must not appear twice because of spelling.
- No private person or home that isn't a business listing may be listed, including as a dog sitter.
- A business must not be able to hide a growl by disputing it.

## 1. Layout

- The Pack tab switch has three options: **Pack Days**, **Neighbarkhood**, **Sniff Spots**.
- The Neighbarkhood tile grid (4 columns, 2 rows):
  - Row 1: All, Walkies, Up for Grabs, Sitter Swap
  - Row 2: My Barks, Ask the Pack, Heads Up, Found a Dog
- The Sniff Spots tile is gone. My Barks leaves the header and becomes a tile under All, with its new-activity number.
- The bar shown after scrolling keeps its My Barks button. The Categories pop-up uses the same grid.
- Old links keep working: `?view=spots` and `/pack/city/recommend` open the Sniff Spots view. **(call)** `/pack/city/[type]` and `/pack/mine` open Neighbarkhood with that filter selected.

## 2. Neighbarkhood filters

- Tapping a tile filters the feed below the grid, on the same page. The selected tile is highlighted. All is the default.
- Heading: "All barks" for All; otherwise the tile's name.
- Every filter shows both the member's own posts and neighbors' posts, newest posted first. This replaces today's per-type ordering in `sortForList` (unanswered asks first, claimed items last). **(call)** Walkies tabs list the soonest walk first.
- **All** includes every Neighbarkhood post type.
- **The Neighbarkhood has nothing to do with Sniff Spots.** Recommendation requests are removed entirely: the "Sniff Spots" option in the "Bark to your neighbors" chooser, `SpotAskForm`, the "We go to…" reply, `askPlaceRec` pushes, and the walk form's park shortcuts (the place is typed). **(call)** Existing recommendation posts are hidden in new builds, and `askPlaceRec` stays on the server until old builds are retired.
- **Pins:** in All only, up to 3 of the newest live Heads Up and Found a Dog posts (own included) sit on top with a pin icon, a "Pinned" label and a distinct border. They are not repeated below. Older ones fall into time order.
- **Walkies:** tabs Today, Tomorrow, This week, each with a count. Opens on Today; if empty, on the next tab that has walks. **(call)** If all are empty, Today with an invitation to post.
- **Sitter Swap:** tabs "In need" (renames "Need a sitter") and "Can help", each with a count. **(call)** Same skip-to-non-empty rule.
- Closed and expired posts appear nowhere in these filters. This ends today's one-day "Closed / Answered / Gifted / Sorted / Reunited" display, so the confirm-dialog copy in `shared/cityFeed.ts` `ENDINGS` must change.
- Closed posts leave every list, but a notification or direct link still opens one for a day, so Cheer and outcomes keep working. `CLOSED_SHOWN_MS` therefore stays for single-post reads.
- Tapping a tile clears its new-post badge.
- Lost dog alerts stay at the top whatever the filter.
- "Bark to your neighbors" opens the form preset to the selected post type. **(call)** No preset on All or My Barks.
- More posts load on scroll; "See all" goes away.
- **(call)** An empty filter shows its name and an invitation to post.

## 3. My Barks

Tapping the My Barks tile shows four tabs above the feed:

| Tab | Contents |
|---|---|
| My Barks | The member's live posts, with the replies and answers they received |
| Re-barks | Others' live posts the member commented on, by typed reply or one-tap answer ("I'm in", "I can help" and so on). **(call)** Cheers don't count, as today |
| Private Barks | Private chats from any post type. A chat whose post closed stays here marked "Closed" until it is removed (7 days, as today) |
| Past Barks | The member's **own** closed and expired posts only, kept 30 days, without meeting place or walk time, as today |

- When someone else's post closes, it leaves Re-barks. Past Barks never shows other people's posts, so no privacy rule changes.
- When the member's own post closes, its chat is also shown with the post in Past Barks, as long as the chat exists.
- The separate "New" list goes away. A "New" badge marks the post or chat. **(call)** Each My Barks tab counts new items only, the tile shows their sum, and a waiting pick stays new until picked, as today.
- **(call)** Keep today's own-post ordering (waiting for a pick, then new, then newest) and the live-post limit line.

## 4. Sniff Spots

### Page

- Type tiles: All, Vet, Groomer, Daycare / boarding, Trainer, Favorite park, Pet store, Dog sitter, Other.
- "Ask neighbors" and the list of neighbors' requests are removed. Sniff Spots is built on wags, growls and howls.
- "We go here", "Your sniffs", "Neigh-sniffs" and the old add-a-spot form are removed.
- **All:** the top business of each type; types with none are skipped.
- **One type:** a poll of the businesses in the member's profile city. Each has a live bar chart of wags (positive) and growls (negative), shown from the first vote. Ranked by wags minus growls. Top 5, then "See all". **(call)** Ties: more wags first, then name.
- A business name opens its place page (map link, Pack Days, report).
- A business appears in the poll of the city in its address. A business in another town also appears in a member's city poll once someone from that city suggests or votes for it.

### Suggesting a business

- Under the poll: "Suggest a vet" (or other type). The member types a name and picks an Apple Maps listing, which supplies the address. An address is required; free text can't be saved.
- If the listing already exists in that type, a pop-up says "That vet has already been suggested. Cast your vote instead." and offers Wag, Growl and the comment box right there.
- Every type needs a business listing (parks excepted below); a bare street address is refused. **Dog sitter:** businesses only.
- Home-based businesses with a listing are allowed and show their full address.
- **Parks** without a street address are picked from the Apple search, or by dropping a map pin if unlisted. **(call)** Pins only for parks. The member types the name and the area comes from reverse geocoding. A pin or a later Apple pick within 100 m of a park whose normalized name matches or contains the other counts as a duplicate.

### Votes and howls

- One vote per member per business, wag or growl. No limit on how many businesses.
- A comment ("howl") is optional but encouraged. Prompt, exact text: "Leave a comment, tell the neighbarkhood your opinion:".
- A member can amend: the original howl stays as written, and each change is added below as a dated note starting "Edit:". The vote may stay or switch; a wag can carry a complaint. Several edits stack.
- The chart counts each member's current vote.
- **(call)** A member can delete their vote, which removes its howl, edits and replies. A first comment added after a wordless vote is the howl, not an edit.
- Below the suggestion box: "Howls for <business>" sections, filterable All / Wags / Growls by current vote.
- Reddit side: howls can be upvoted (one per member) and replied to (one level). Most upvoted first.
- Votes, howls and replies are public to signed-in members, with dog name and photo. The member is told this before their first vote. **(call)** A finished dog profile is required to suggest, vote, reply or upvote.

### Safety

- Report on every howl and reply; authors can delete their own; the existing word filter applies to howls, edits and replies.
- Blocked members' howls and replies are hidden. **(call)** Their votes still count in totals.
- **Dispute:** each howl has "Dispute". The form takes name, role at the business, contact email and reason, and goes to the owner for review. The howl **stays visible** during review. **(call)** The form is in the app, so a business needs a signed-in account to use it; a public web form is not included. When the owner upholds a dispute, they choose each time: remove only the text (howl, edits, replies; the vote still counts) or the whole entry including the vote. **(call)** This is an admin script, no review screen.
- **(call)** Server-side daily limits on suggestions, votes, replies, upvotes and disputes.

### Existing data

- Existing spots start over: the new page lists only businesses with a verified address. Old `placeTags`, `places` and `newSpots` data is hidden, not deleted.
- **(call)** Old app builds keep working against the old data until they are retired.
- Account deletion must remove the member's votes, howls, edits, replies, upvotes and disputes, and correct the totals.

## 4a. Storage rule (owner's decision, supersedes anything below that conflicts)

Apple's license (Developer Program License Agreement, Attachment 6, 2.5) bars storing map data without written permission; Place IDs are exempt.

- Stored per business: Apple Place ID and known alternate IDs, type, the cities of the members who suggested or voted, totals, and members' own content. **Never** the name, address, coordinates or anything derived from them.
- Names and addresses are fetched from Apple by Place ID when shown, kept only in short-lived memory. Any screen showing them also shows an Apple map (2.4).
- A business shows in the poll of every city where a member has suggested or voted for it. This replaces the address-city rule.
- The server confirms the Place ID is a business before saving.
- On iPhones below iOS 18 the server finds the Place ID and supplies the details.
- **(call)** Parks Apple doesn't list can't be added for now: map pins are dropped.
- **(call)** Ranking ties: more wags, then the earlier suggestion.
- Lookups count against Apple's shared web quota (25,000 service calls a day). If Apple can't be reached, the poll shows an error with retry.

## Approaches

**Address lookup (owner chose Apple Maps).**
- Apple Maps: no charge beyond the developer membership on iPhone; web has a daily quota. Chosen.
- Photon (OpenStreetMap): free shared server, terms unconfirmed, likely weaker business listings.
- Nominatim public server: forbids autocomplete.
- Google was not compared.

**Storing votes (designer's call).**
- New collections written only by Cloud Functions, with totals kept server-side. Matches how places and city posts work today; the server can enforce one vote, the filter and limits. Recommended.
- Clients writing directly under security rules: fewer functions, but totals and duplicate checks are hard to enforce.
- Reviews as city posts: reuses cards and replies, but posts expire and have different limits.

**Filtering the feed (designer's call).**
- Keep the paged query per type that category screens use now, shown inline, including own posts. Recommended.
- Load everything once and filter on the device: instant switching, but breaks as a city grows.

## How it works today (facts for the builder)

- Tiles push `/pack/city/[type]`. Neighbor lists exclude the member's own posts (`PostGroups.tsx` `useNeighbors`).
- Home pins safety posts, excluding own (`pinnedSafety`, `PINNED_SHOWN = 3`).
- Closed posts show for a day (`isPostShown`); ended posts move hourly to `cityPastPosts` (author-only, 30 days).
- `loadMine` reads the newest 50 answers and 100 replies and keeps only open posts.
- Places have names only, no address; `places` shows counts from 3 owners; `placeTags` is private. This design replaces that privacy model for new data.
- Web has matching components under `web/components/neighbarkhood/`.

## Constraints and risks

- Store the Apple Place ID. The server should confirm it with Apple (Maps Server API `/v1/place`) and take name and address from Apple, not from the client. Places can have alternate IDs, so duplicate checks must include them.
- iPhone Place IDs need iOS 18 or later. **(call)** On older iPhones the server searches by name and location and accepts only a matching business listing, never a bare address's ID; with no match the suggestion is refused.
- iPhone search likely needs a native module and a new build. Web needs a MapKit JS token.
- The owner must create the Apple Maps identifier and key; the key is a server secret.
- Not checked: Apple's terms on storing names and addresses, current quotas, business coverage locally, and the app's minimum iOS version. Check terms before stage 3.
- Public reviews of real businesses carry defamation risk. Terms of use and privacy policy need an update before release.
- New collections need security rules, indexes and rules tests. Modules shared with Functions need their mirrored copies updated.

## Stages

Each ships on its own.

1. Layout (section 1). **(call)** Until stage 3, the Sniff Spots view shows today's Sniff Spots content, and recommendation requests are removed in stage 3.
2. Filters and My Barks (sections 2 and 3).
3. New Sniff Spots (section 4).

## Success

- A member switches filters without leaving the Neighbarkhood, and sees own and neighbors' posts together.
- The same business picked twice always produces the "already suggested" pop-up.
- A vote moves the bar chart immediately.
- No closed post from another member is visible in any list.

## Left to the builder

Visual details within the existing kit and tile colors, data shapes, function names, loading and error states, and test layout.
