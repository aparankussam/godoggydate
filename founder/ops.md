# Operations

## The daily cycle (✱ = customer sees it)

1. Check ops alerts and `moderationLog` (photos, reports, blocks).
2. ✱ Review new vaccination-record uploads (once the badge exists), approve or reject.
3. ✱ Reply to chats/support email.
4. Check Stripe dashboard: failed payments, disputes, refunds.
5. Check AI daily budget usage (`claimAiBudget`, default 2000/day).
6. ✱ Post one thing in the launch-neighbourhood channels.
Weekly: ✱ Pack Day prep and hosting (Saturday), recap post, deploy.

## Suppliers and tools (published prices; verify before relying)

| need | product | price | note |
| --- | --- | --- | --- |
| Backend | Firebase Blaze | pay as you go | estimate $25/mo in `numbers.json` |
| Web hosting | Vercel | free Hobby / Pro per seat | estimate $20/mo |
| Payments | Stripe | 2.9% + $0.30 (US cards) | already integrated |
| AI | Google Gemini Flash | per token | budget cap exists |
| iPhone | Apple Developer Program | $99/yr | required for App Store |
| Print | any local print shop / online printer | quote | flyers and name tags |
No price re-checked today; all "estimate" lines in `numbers.json` stay estimates.

## People

Solo founder. Weekly: ~2 h support/moderation, ~4 h Pack Day (prep, host, recap), the rest building. Slow first month: same, minus most support. Ask 1–2 regulars to co-host Pack Day by month 2 (volunteer; if paid, payroll rules apply — ask an accountant).

## Routines (one page each)

**Pack Day (core service)**: 1) Confirm place and weather 48 h before. 2) Check every RSVP dog has a finished profile and (when live) the badge. 3) Split into groups of ≤6 by size/energy; calm group separate. 4) On site: name tags, water, bags, a lead for the calm group. 5) Rules out loud: leashes on, owners stay with their dog, any dog can leave any time. 6) After: rating prompt, memory card, recap post.
**Handling a complaint**: 1) Reply within 24 h. 2) If it is about another dog/owner: block/report tools, check `moderationLog`, warn or remove. 3) If it is a payment: refund in Stripe. A full refund of a Pro payment cancels the subscription and ends Pro automatically; to give money back and keep them on Pro, refund part of it. 4) Log it.
**Weekly**: deploy, check the CI checks pass, check Stripe and AI spend, plan next Pack Day.

## Licences, permits, insurance (confirm with your city and a professional; not legal advice)

- Business registration and tax ID for your state.
- **Park use / event permit** for recurring group gatherings in a public park (many US cities require one above a group size; check your parks department).
- **General liability insurance** for hosted events — dog bites at an event you organise are the obvious exposure.
- An event waiver/terms for Pack Day RSVPs (the site has terms at `web/app/terms`; Pack Day is not mentioned in the grep I ran — confirm).
- Sales tax on digital subscriptions varies by state.
- Apple App Store rules on selling digital subscriptions inside the iPhone app.

## Risk register

| risk | likely | bad | plan |
| --- | --- | --- | --- |
| 1. Nobody shows up to Pack Day | high | high | one place, dated, flyers at puppy classes; host even with 3 dogs |
| 2. A dog fight or bite at Pack Day | medium | very high | groups ≤6, leashes on, calm group, insurance, waiver, remove dogs on first incident |
| 3. Sniffspot or DogHood copies Pack Day | medium | medium | own one neighbourhood first; the history (Pack Day ratings) is what they can't copy |
| 4. A goodwill full refund ends someone's Pro | low | low | fixed 2026-12-06: full refunds and disputes cancel Pro; use a partial refund to keep them subscribed |
| 5. AI cost spike from a viral card | low | medium | daily budget cap already fails closed |
| 6. App Store rejection over payments | medium | medium | keep checkout on web; read the current guideline before submitting |
| 7. Founder burnout (solo) | high | high | one Pack Day a month, co-hosts by month 2 |
| 8. Moderation miss (bad photo, breeder spam) | medium | medium | existing moderation + daily log check |
| 9. Bad review from an empty map | high | medium | show the honest local count and a waitlist below the target |
| 10. Firebase/Vercel outage on Pack Day | low | low | RSVP list printed the night before |
