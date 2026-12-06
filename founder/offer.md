# The offer

Method: the Offers lens (`founder-board/lenses.md`), a summary of a published framework; not the author's words.

## Problem list (buyer's words first; P = panel, C = competitor reviews)

Before joining
1. "There probably aren't any dogs near me" (P: 10 of 12; C: 8 reviews)
2. Strangers and unknown dogs: vaccinations, behaviour (P: 4)
3. My dog is shy/reactive; parks don't work for us (P: 2)
4. I already have the park / a Facebook group / a group chat (P: 5)
5. Another app and account I'll forget (P: 2)
6. Paying for features that don't exist "feels like a donation" (P: 5)
7. $39 lifetime is gone if the app shuts down (P: 2)
8. I delete apps that ask for money (P: 2)
9. Two prices for the same year ($69 vs $59.99) — confusion at checkout (board)
During
10. Matches that don't reply (P: 1)
11. Profiles with no description (C: 4)
12. Getting from chat to an actual time and place (board, Product lens)
13. Notification spam (C: 2, thin)
After
14. Quiz and cards are fun once, then I stop opening it (P: 1)
15. A bad meetup (no-show, rough play) with no recourse
16. Breeding/selling content creeping in (C: 1, thin)

## Solutions, scored (value 1–5 / cost 1–5, cost from `numbers.json` logic: mostly founder time)

| problem | solution | value | cost | keep? |
| --- | --- | ---: | ---: | --- |
| 1, 4, 12 | Fixed recurring **Pack Day** in one launch neighbourhood, hosted by the founder (already built) | 5 | 2 | ✅ core |
| 1 | Show "N dogs within 3 miles" honestly before sign-up; waitlist below the density target | 4 | 1 | ✅ |
| 2, 3 | **Vaccination-checked badge** (owner uploads vet record; manual review) + "calm/parallel walk" Pack Day format | 5 | 3 | ✅ bonus |
| 6, 7, 8 | Nothing paid until one Pro feature is live; annual not lifetime | 5 | 1 | ✅ |
| 9 | One price list | 4 | 1 | ✅ |
| 14 | Pet Twin Daily (daily card in dog's voice) as the first Pro feature | 4 | 2 | ✅ Pro |
| 10, 11 | Profile completeness gate before Discover (already exists for founding numbers) | 3 | 1 | ✅ |
| 15 | Post-playdate rating + block/report (already built) | 3 | 1 | ✅ |
| 15 | Insurance for meetups | 2 | 5 | ❌ |
| 13 | Notification caps | 2 | 1 | later |

## The stack

- **Core — "Pack Day: a calm, matched dog walk in your neighbourhood every second Saturday."** Free. Sign up, take the Dogtype quiz, RSVP; see which dogs are coming and how they fit yours.
- **Bonus 1 — Vaccination-checked badge** (kills "strangers' dogs").
- **Bonus 2 — Calm-dog format**: parallel walk, capped at 6 dogs, for shy/reactive dogs (kills "parks don't work for us").
- **Bonus 3 — Dogtype + share cards** stay free (kills "another app I'll forget": something to open between Pack Days).
- **Pro (paid, later)**: Pet Twin Daily first. $4.99/mo or $39/yr.
- **Guarantee**: "If no Pack Day runs within 3 miles of you in your first 60 days, your first Pro year is refunded in full." Cost at a realistic claim rate is near zero if Pro is only sold inside the launch city; it costs real money if sold nationally, which is the point.
- **Scarcity (true)**: Founding numbers #1–50 free for life, already coded and counted.
- **Name**: *Pack Day Founding Pack* (launch-city offer).

## Value equation (1–10, before → after)

| element | before | after | what moves it |
| --- | ---: | ---: | --- |
| Dream outcome (a happy, socialised dog) | 6 | 7 | calm-dog format |
| Perceived likelihood | 2 | 6 | one city, a fixed Pack Day, dog count shown, vaccination badge |
| Time to result | 3 | 7 | a dated Pack Day instead of waiting for matches |
| Effort and sacrifice | 5 | 7 | nothing to pay; RSVP in one tap |

## Re-test

**Not run.** The skill re-runs the consumer panel (20 buyers) on the new pitch; the user capped this run at 12 consumers total and all 12 were used on the first pitch. The new pitch is in `pitch.md` (old one kept as `pitch-v1.md`). Re-test it with the same seed (`--seed 109287`) when you want a before/after.
