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
