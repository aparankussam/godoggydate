# Neighbarkhood home screen, Mine fix and updates bell

Date: 2026-11-30. Status: approved by the owner 2026-11-30.
Revises the front screen in `2026-11-29-neighbarkhood-conversations-design.md`.

Lines marked **(my call)** were not said by the owner; correct any of them.

## Intent

The owner finds the Neighbarkhood unorganized and confusing, and says "Mine" shows only posts they wrote, not ones they commented on or were tagged in. In the code, Mine already lists posts you answered with a one-tap button and your private chats; posts you only replied to are missing, and tagging does not exist. They want:

- categories kept visible instead of hidden in a sideways-scrolling row;
- a tile grid, so a busy category does not bury the others (the owner's idea);
- mockup "Home C" (collapsing icon grid), with the lost-dog alert moved above the grid;
- an updates bell.

## Scope

Goals, on web (`web/`) and iPhone (`mobile/`) alike:

1. Home C front screen.
2. Mine also shows posts you replied to.
3. Updates bell and Updates screen.

Non-goals: tagging (its own later phase, so "tagged in" is not covered yet); playdate or match updates; push changes; a server-saved updates list; search; redesigning the category, post, chat, Mine or composer screens.

Anti-goals and standing constraints: no unsolicited DMs from strangers, post types nobody can answer, likes/karma/leaderboards, untyped posts, exposing a member's place use without consent, more than a handful of pushes a day, or a wall of zeros. Paper cards, ink outline, one pink action per screen, filled glyphs rather than emoji. Blocked members stay hidden everywhere, including Updates. Old posts and old app builds keep working. The accessibility bar of the current screen is kept (44pt targets, labels).

Mockups: https://claude.ai/artifact/LhzuX6HKymQHphvmH36vCH, boards `HomeOpen`, `HomeScrolled`, `Updates`; `HomeDOpen` only for how the alert looks above the grid. `HomeDReturn`, `HomeDFiltered` and the "No replies yet / I can help" card are not part of this.

## Approaches (updates bell)

| Approach | Gives | Costs |
|---|---|---|
| **A. Work it out on each app from existing posts, answers, replies and private chats** (chosen by the owner) | No server release beyond the Mine permission change | Latest item per post and type only, no history; rows vanish with the post; read state is per device; more reads when home opens |
| B. Server-saved list per member | Full history, synced read state, a base for tagging | Server code, rules, account-deletion cleanup, review, server release first |
| Ruled out: save the pushes already sent | | Pushes are capped and rate-limited, so items would be missed |

Owner also chose: a category tile opens the separate category screen, as today.

## Home screen

```
Neighbarkhood              [Mine][bell]
[ Neighbarkhood | Pack Days ]            existing tab switch (my call: kept)
[ Lost dog nearby · Pinned            ]
[ All 5 ][Walkies][Grabs 2][Spots     ]
[ Sitter][Ask 3  ][Heads  ][Found     ]
  every live post, newest activity first
[        Bark to your neighbors        ]  pinned
```

Top to bottom:

- **Header** (Neighbarkhood tab only): title, "Mine" pill, bell. The bell shows a dot when there is unread activity. The blurb line under the title goes on this tab **(my call)**. The tab switch stays, with the labels the code already uses, because it is the only way to the other Pack views **(my call; the mockup shows none)**. Pack Days is unchanged.
- **Lost-dog alerts**: above the grid, every one the screen shows today. Open ones are styled as in `HomeDOpen` (cream-orange fill, orange border, "Lost dog nearby · Pinned"); recently found ones keep today's look and 24-hour window **(my call)**. Tapping and resolving behave as today.
- **Grid**: one paper card, 4 × 2, round filled glyphs, in this order: All, Walkies, Up for Grabs, Sniff Spots, Sitter Swap, Ask the Pack, Heads Up, Found a Pup. Use today's labels and glyphs from the code; long labels may be shortened visually to fit one line, with the full name read aloud.
  - Badge = new posts since you last opened that category on this device (today's rule). No badge at 0. All's badge is the sum of the others.
  - A category tile opens today's category screen, and opening it clears its badge. Badges clear only per category (owner's choice).
  - All is drawn selected; tapping it scrolls to the post list below **(my call: the list is already All)** and clears nothing.
  - Empty categories are dashed (today's rule). Tiles no longer show total counts or the detail line **(my call, following the mockup)**; the spoken label keeps them.
- **Post list**: replaces "Latest from neighbors". Same posts, order, cards, answer buttons and paging as today's All category screen, including your own posts. Empty city: today's empty wording.
- **Mine row** goes; the header pill replaces it. Its "N new / Pick waiting" line goes too; Updates carries both **(my call)**. The pill's spoken label is "Mine".
- **Bark button**: unchanged, the one pink action.

**Collapsed state** (scrolled past the grid): a cream top bar with a "Categories · 5 new" button (just "Categories" at 0), Mine and the bell. The button opens the same eight tiles in a sheet. Nothing is filtered, so there is nothing to clear **(my call: the mockup labels this "All · 5 new")**. Scrolling back up restores the header and grid.

Unchanged states: no city (the add-your-city card, no Mine or bell); no dog profile (existing note instead of Bark, and the lost-dog button where it shows today); load failure (message with Try again; a failed count or update load never hides a lost dog); reload on return to the screen, pull-to-refresh on iPhone, and refresh after blocking someone.

## Mine includes posts you replied to

- "You're in" also lists posts you replied to, under the same filter as answered ones (open, live, author not blocked). A post appears once; posts you wrote stay only under "Your posts".
- Both apps query your own replies across posts (`cityReplies` collection group, `uid` = you), newest first, so a heavy replier loses the oldest, not the latest **(my call: limit 100)**. The existing answers query (50, unordered) gets the same newest-first order **(my call)**. Each needs a `uid` + `createdAtMs` collection-group index.
- `firestore.rules` gets a collection-group read rule for `cityReplies` limited to your own `uid`, like the one for `cityResponses`. Replies are already readable by any signed-in member, so no one sees anything new.
- Rules and index must be deployed **before** either app ships this, or the query fails. If the reply query fails, Mine still shows everything else **(my call)**.
- Rules tests cover: own replies allowed, someone else's refused. A separate (Opus) review of the rules change.

## Updates

```
‹  Updates
•  Maya replied to your post          2h
•  2 neighbors offered to sit Rosie   5h
   You were picked by Sam             1d
   Dev replied after you              1d
   New message from Sam               2d
```

| Row | Shown when | Opens |
|---|---|---|
| Reply on your post | Latest reply is someone else's | Post |
| Answers on your post | You may see who answered (want, in, help, found-dog answers); one row with the number of answerers, worded per category. Anonymous answers make no row | Post |
| You were picked | An open chat picked you | Chat |
| New chat message | Latest message is the other person's | Chat |
| Reply on a post you're in | Someone else's reply is newer than your latest reply or answer ("replied after you" if you replied) | Post |

- One row per post (or chat) and row type, showing the latest. A chat with messages shows "New message" instead of "You were picked" **(my call)**.
- Newest first, with the category glyph and relative time.
- Blocked members never appear: if the latest reply or message is from one, that row is left out, with no reading back for an earlier one **(my call, as today's lists do)**.
- Pick waiting (someone is asking and you have picked nobody): the answers row says so, and stays unread, keeping the bell dot, until you pick or the post closes or expires **(my call)**.
- Rows go when the post closes or expires, or the chat expires **(my call on closing)**.
- Read state: one "last opened Updates" time per device. Rows newer than it are unread (dot; read rows are dimmed) and opening the screen marks all read after showing them **(my call: no per-row read state)**. The bell dot means at least one unread row. On first use, everything current is unread.
- Empty: "Nothing new yet. Replies and picks show up here." **(my call)**
- Loads when home opens or is returned to, and when Updates opens. A failure shows no dot, and on the Updates screen a Try again.

## Build notes

- The rules for which rows exist, their wording and order live once, as a pure function in `shared/cityFeed.ts` with unit tests; that file is import-free and its copy `firebase/functions/src/cityFeedRules.ts` must stay byte-identical.
- Updates and Mine use the same loader, so a post is fetched once per load.
- New screens: web `/app/pack/updates`, iPhone `/pack/updates`.
- Order: shared logic, rules and index first; then web and iPhone in parallel sessions.

Left to the builder: component structure, how scrolling triggers the collapsed bar, the sheet's construction, exact spacing within the mockups, row wording per category.

## Done means

Both apps behave as above; affected unit and rules tests pass; web production build passes; the home (open, scrolled, sheet), Mine and Updates are checked in the running web app and iPhone simulator with two test members. Deploying rules, index and releases is the owner's step.
