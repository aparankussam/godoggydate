# Neighbarkhood home and My Barks

Date: 2026-12-02. Status: approved by the owner 2026-12-02.
Revises the home screen, Mine and Updates in `2026-11-30-neighbarkhood-home-updates-design.md`.

Lines marked **(my call)** were not said by the owner; correct any of them.

## Intent

The home screen is crowded, and "Your posts", "Mine" and the updates bell do the same job three
times. Cards carry too many buttons. A quiet neighborhood should still look inviting, and
"My dog is lost" must be visible without opening Bark.

## Goals

Web (`web/`) and iPhone (`mobile/`) alike, built before inviting the owner's apartment neighbors.

1. Home: lost-dog bar, grid, 4 Neigh-barks.
2. One personal place, **My Barks**, replacing Mine, the bell and the Updates screen.
3. One main action per card; everything rare behind a "⋯" menu.
4. A new grid look: soft color tiles and clearer icons; "Found a Pup" reads **Found a Dog**.

## Non-goals

Pro limits (they stay off), push changes, a server-saved updates list, tagging, search,
Pack Days, post forms and chat screens **(my call)**.

## Anti-goals

- Emergency, safety, report and block are never behind Pro or an unfinished profile.
- No likes, leaderboards, unsolicited DMs or new post types.
- Blocked members stay hidden everywhere.
- 44pt targets and spoken labels stay.

## Approaches

| Home under the grid | Gives | Costs |
|---|---|---|
| **Neighbors only, 4 posts (chosen)** | Nothing repeats My Barks; a quiet area still looks alive | Your own post is one tap away |
| Your barks and Neigh-barks, 2 each | Your latest post on home | Repeats My Barks |
| 2 per category | Shows variety | Seven blocks; very long |

| Unread tracking | Gives | Costs |
|---|---|---|
| **Per post and chat, saved on the device (my call)** | Each clears when opened; no server work | Not synced between devices |
| Saved on the server | Synced | Server code, rules, deletion cleanup |

## Home

```
Neighbarkhood              [My Barks 3]
[ Neighbarkhood | Pack Days ]
[ 🚨 Report my dog lost              > ]
[ lost dog nearby, if any ]
[ All      Walkies   Grabs     Spots   ]
[ Sitter   Ask       Heads Up  Found   ]
Neigh-barks
  live safety posts
  post
  post
  post
  post
  See all 14
[        Bark to your neighbors        ]  pinned
```

**Lost-dog bar.** A slim red bar, thinner than today's large button, at least 44pt. It opens
what today's button opens. It says "Report my dog lost" **(my call)**, and reads "{dog} is missing" while your alert is open. It replaces
the copy inside the Bark chooser and the large button shown when you can't bark. It shows
without a finished profile or a city. Hidden for a memorial profile **(my call)**.

**Lost dog nearby** alerts stay above the grid, as today.

**Grid** (owner approved the mockup). Today's order and number badges. Each tile is a soft
color square with an ink outline, no circles. All is filled ink. An empty category has a
lighter icon and no dashed outline **(my call)**; its spoken label still says it is empty.

| Tile | Icon | Tile color |
|---|---|---|
| All | grid | ink |
| Walkies | a walker with a leashed dog, **one new drawing** | `#CDEFD9` |
| Up for Grabs | gift | `#FFE2AE` |
| Sniff Spots | fire hydrant | `#DCEEFB` |
| Sitter Swap | home with a paw | `#F3E3F7` |
| Ask the Pack | question bubble | `#F3ECDC` |
| Heads Up | megaphone | `#FFD5C2` |
| Found a Dog | dog with a red question mark, below the number badge | `#FFD9E4` |

The walking dog drawing is rough in the mockup and needs polish before release. "Found a
Dog" replaces "Found a Pup" in the tile, screen, tag and pushes **(my call)**. 

**Sniff Spots grid** (owner approved). Same tile style, three across, All filled ink.

| Tile | Icon | Tile color |
|---|---|---|
| Vet | medical bag | `#FFD5C2` |
| Groomer | scissors | `#DCEEFB` |
| Daycare / boarding | bed | `#FFE2AE` |
| Trainer | whistle | `#F3E3F7` |
| Favorite park | tree | `#CDEFD9` |
| Pet store | **paw shop**: new drawing, striped awning over a shopfront with a paw | `#FFD9E4` |
| Dog sitter | person with a heart | `#E4E0F5` |
| Other | map pin | `#F3ECDC` |

Labels stay as today and may wrap to two lines. Spot rows use the same icon as their tile.

**Under the Sniff Spots grid**, top to bottom:

| Section | Shows | Then |
|---|---|---|
| Neighbors asking | 2 requests, hidden when none **(my call)** | "See all N" in place |
| Your sniffs | 2 of your spots; today's empty line when none | "See all N" in place |
| Neigh-sniffs **(my call on the name)** | 3 of neighbors' spots, in today's order | "See all N" in place |

Your spots stay here because they are not posts and My Barks does not list them. A tile
filter applies to the two spot sections, with the same limits. Adding a spot shows it in
Your sniffs even if it falls outside the first 2: the list opens fully **(my call)**. "Add a
spot", "Ask neighbors" and the sharing note stay.

**Your own posts** do not show on home. After you post, the app opens My Barks with the new
post at the top.

**Neigh-barks.** Neighbors' live posts.
- Live Heads Up and Found a Dog posts sit on top and do not count among the 4. At most 3
  pinned, newest first; the rest are in their categories **(my call)**. They load by type, so
  an older warning is not lost behind the first page.
- Then 4 posts in today's All order, which is newest **activity** first, so a fresh reply
  lifts a post **(my call; say if you want newest posted)**.
- "See all N" opens the rest on the same screen and loads further pages.
- Closed posts do not show on home. Category screens keep showing neighbors' recently closed
  ones below the live posts, so thank-yous and Cheer still work **(my call)**.
- With none: "Be the first to bark", with buttons for Walkies, Ask and Up for Grabs that open
  the post form on that type. Without a finished profile, today's finish-your-profile note.
  Pinned safety posts count as something showing.

**Scrolled past the grid:** the top bar has "Categories", a round siren (today's compact lost
button) and "My Barks" **(my call)**.

## Cards

| Card | Visible | Behind ⋯ |
|---|---|---|
| Neighbor's post | Its answer button(s), reply count, ⋯ | Report or block |
| Your post | The one next step, reply count, ⋯ | Other endings, Delete |
| Closed post | Cheer (neighbors), replies, ⋯ | Report or block, or Delete |

- The next step is, in order: Open chat, Pick, else the main ending (for example "Got my
  answer") **(my call)**.
- Post types with two answers (Found a Dog: "Might be mine", "Saw them too"; Heads Up:
  "Seen it too", "All clear now") keep both buttons **(my call)**.
- Sniff Spots keeps "We go to…" as its main action **(my call)**.
- Home and My Barks cards are compact: name or your post text, type and time left on one
  line, two lines of text, no large photo. Tapping opens the post **(my call)**. Category and
  post screens keep full text and photos.
- The ⋯ menu is a bottom sheet on iPhone and a matching dialog on web. Endings keep today's
  confirmations.

## Category screens

Neigh-barks only, 4 with "See all" that expands in place. When you have live posts there, one
line reads "You have 1 post here" and opens My Barks. Categories that group under
subheadings today keep them. Pinned safety rules apply only to home.

**Found a Dog** shows found-dog posts, as today. Nearby lost dogs stay as alerts on home
under the red bar.

## My Barks

```
‹  My Barks
New
  Milo replied · 10m
  Juno picked you · 1h
Your posts            2 of 3 live
  post, post, See all 4
Posts you joined  4 >
Private chats     2 >
Past posts          >
```

- Keeps the `/pack/mine` and `/app/pack/mine` addresses, so existing links and pushes work
  **(my call)**.
- **New** holds today's Updates rows that are unseen, with today's rules and wording, one line
  per post or chat. Tapping opens it. Empty: the section is hidden.
- The number on "My Barks" is the count of those lines. No number at zero.
- A line clears when you open that post or chat (including from a push or from home), not by
  opening My Barks. The exception is "Someone is waiting for your pick": it stays counted, as
  today, until you pick or the post closes or expires **(my call)**. It leads New.
- On first run, anything older than the last visit to Updates counts as seen.
- "Posts you joined" and "Private chats" expand in place. "Past posts" holds your closed and
  expired posts, moved here from home.
- "Your posts" shows 2, those waiting for your pick first, with "See all" in place.

## Removed

The bell and its dot, the Updates screens (their addresses redirect to My Barks), the Mine
pill's old name, and your own posts and "Past" on home and category screens.

## States

Unchanged: no city, signed out, load failure with Try again, reload on return, pull to
refresh, refresh after blocking. A failed count or update load never hides a lost dog or the
lost-dog bar. A failed update load shows no number.

## Build notes

- Pinning, ordering and unread rules are pure functions in `shared/`
  (`cityFeed.ts`, `cityFeedGroups.ts`) with tests. `cityFeed.ts` has a byte-identical copy in
  `firebase/functions/src/cityFeedRules.ts`; change both.
- No new collections. If the pinned-safety query needs a new index, deploy it first.
- Web and iPhone mirror each other (`components/neighbarkhood/`).

## Done means

Shared tests, lint, typecheck and the web production build pass. Home (busy, quiet,
scrolled), a category, Sniff Spots, My Barks and the ⋯ menu are checked in the running web
app and iPhone simulator with two test members, including large text. Releases are the
owner's step.

## Left to the builder

Component structure, helper names, exact spacing, row wording, order of work.
