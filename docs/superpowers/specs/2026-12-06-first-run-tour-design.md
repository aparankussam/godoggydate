# First-run tour — design

Date: 2026-12-06. Size: small change, two platforms (iPhone app and web).

## Why

GoDoggyDate is a new app with five tabs and playful names (Pupfile, Playroom,
Pack). A first-timer has no way to know what each one is for. A short guided
walk, right when they first land in the app, tells them what each tab does and
why they'd use it, and welcomes them as a founding member.

## Goals

- Shown once, right after the dog profile is first saved (the first time they
  see the real app).
- Opens with a welcome that names their dog and, if they have one, their
  Founding Member number.
- Walks the five tabs in order. The app really switches to each tab, and a
  card above the tab bar says what it is and why it's useful.
- Skip is always one tap away. "Take the tour again" in Pupfile replays it.
- Same steps and wording on iPhone and web.

## Non-goals

- No spotlights or pointers at buttons inside screens.
- No intro slides before sign-in.
- No sales pitch. The $39 founding offer stays where it is today (Pupfile).

## Anti-goals

- A tour that blocks the app, can't be skipped, or comes back after they've
  finished or skipped it.
- Wording that promises something a screen doesn't do.

## Approaches

1. **Guided walk (picked).** A card above the tab bar, the app switches tabs on
   Next. Cheap, survives screen redesigns, teaches the map of the app.
2. **Spotlights.** Dims the screen and points at buttons inside each screen.
   Teaches more, but several times the work and breaks with every redesign.
3. **Intro slides before the app.** Rejected: they don't navigate and people
   flick past them.

## The steps (draft wording, checked against each screen while building)

| # | Tab | Card |
|---|-----|------|
| 0 | Discover | **Welcome, {dog}!** You're Founding Member #{n}. Want a 30-second look around? [Skip] [Show me] |
| 1 | Discover | **Discover** — a fresh handful of dogs near you every day. Like one you'd want to meet; if they like you back, it's a match. |
| 2 | Pack | **Pack** — group walks, meetups and dog-friendly spots nearby. An easy first outing when one-on-one feels like a lot. |
| 3 | Matches | **Matches** — chat with the owners you matched with and plan the playdate. |
| 4 | Playroom | **Playroom** — games and silly things about your dog. Fun while you wait for matches. |
| 5 | Pupfile | **Pupfile** — your dog's profile and badge. A good photo and bio get more matches. [Done] |

Every card shows "n of 5", Back, Next and Skip. Done or Skip ends on Discover.

## Decisions (my calls, correct any)

- **Founding number.** It's given by a Cloud Function a moment after the
  profile saves, so the welcome card reads it live from the dog's profile and
  fills in when it arrives. With no number (past the free 50, or not yet
  arrived) it just says "Welcome to the pack, {dog}!".
- **Remembered per device**, keyed by account (localStorage on web,
  AsyncStorage on iPhone). Someone who uses both sees it once on each; Skip
  makes that cheap. Syncing it through the account isn't worth the extra code.
- **Existing users** also see it once after the update. The app is new and the
  user base is small, so it helps them too.
- **Household-only members** (invited onto someone else's dog, who only have
  the Pupfile tab) don't get the tour.
- **Shared wording** lives in one file in `shared/`; each platform maps the
  step's tab to its own route (`/(tabs)/…` on iPhone, `/app/…` on web).
- **Accessibility.** The card is announced when it appears, buttons are real
  buttons with labels, it follows Dynamic Type and Reduce Motion, and the tab
  bar stays tappable (tapping a tab just ends the tour).

## Left to the builder

- Exact card styling, using the existing sticker look (ink border, paper card).
- Where "Take the tour again" sits in Pupfile.
- Final wording after checking each screen.

---

## Round 2: a richer, more polished tour

**Why:** the tour names the five tabs but not the things that make the app
different: Neighbarkhood, Sniff Spots, the Lost dog alert, Barkle. It should
show those off and feel like a top-tier app, without getting longer.

**Goals**
- Still about 30 seconds: welcome, five tab stops, one finishing card.
- Each stop carries its tab's signature features.
- Restraint is the polish: small, calm motion; nothing blocks the app.

**Not in this round:** a stop per feature; a ring drawn around a single
button (such as the Lost? button itself); a "Things to try" checklist.

**Would make it a failure:** longer than before, anything that dims or
blocks the screen, motion that ignores Reduce Motion, wording that promises
something a screen doesn't do.

### Approaches considered
1. **Five stops, richer (chosen).** Same length; features live inside the stops.
2. **A stop per feature.** About ten stops, 60–75 seconds. Each feature gets a
   full moment, but more people skip. Not chosen.

### What changes

| Stop | Change |
|---|---|
| Welcome | A numbered founding tag ("Founding Member #12") above the title, in place of the sentence. No number yet: no tag. |
| Pack | Three chips on the card: Pack Days, Neighbarkhood, Sniff Spots. Tapping one flips the real Pack screen to that view and swaps the card's line. Starts on Pack Days. No extra step. |
| Playroom | Names Barkle (guess the breed in six tries), Zoomies, Treat Lab and Adventures. |
| Pupfile | Adds the red Lost? button: where it is and what it does. |
| Finish (new) | After Pupfile, back on Discover: "You're all set, {name}!", one suggested first action (say a first WOOF), and where to replay the tour. One button closes it. |

Polish, on both web and iPhone:
- Five paw dots in place of "2 of 5" (read aloud as "Step 2 of 5").
- A soft pulse on the tab being explained.
- The card's words ease in on each step (about 200 ms).
- With Reduce Motion on: no pulse and no easing, just a steady ring on the tab.
- iPhone: a light haptic tick on each step.

```
┌────────────────────────────────────────┐
│ ● ● ○ ○ ○                              │
│ Pack                                   │
│ [Pack Days] [Neighbarkhood] [Sniff Spots]
│ Your local dog noticeboard: alerts,    │
│ tips and questions from neighbors.     │
│ Skip                     [Back] [Next] │
└────────────────────────────────────────┘
```

### Decisions (mine, open to correction)
- Chips reuse what both Pack screens already accept (`?view=` on web, the
  `view` param on iPhone); no change to the Pack screens themselves.
- Wording stays in `shared/tour.ts`; each new line is checked against what
  its screen really does before it ships.
- The finishing card's button only closes the tour; it does not send a WOOF.
- The Lost? button is described in words. It is already red and at the top
  of Pupfile on both platforms.

### Left to the builder
Exact easing and pulse timing, tag styling (reuse the sticker/paper kit),
and final wording within the limits above.
