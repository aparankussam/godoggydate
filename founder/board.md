# Board summary

**Vote: 3 FUND IF, 0 fund, 0 pass. Average score 4.7 / 10** (Offers 4, Monopoly 4, Product 6).

Memos: `board/offers.md`, `board/monopoly.md`, `board/product.md`. The lenses summarise published frameworks; they are not the authors' opinions.

## Risks more than one member raised (most dangerous first)

1. **No launch city, so the map is empty everywhere** (all three). Matching is a local network effect; the founder's own research shows this is what kills every rival. A new user who opens Discover to nobody nearby meets the product at its weakest.
2. **The paid side is not real yet** (all three). Pro unlocks nothing live (confirmed: `web/components/ProUpsellCard.tsx:32`), chat is free, and the $39 lifetime tier is sold on a promise.
3. **Pricing is confusing** (all three). The ladder says $69/yr after member #1000 (`shared/founding.ts:81`); the Pro constant says $59.99/yr (`shared/pro.ts:26`). Founding and Pro read as two products. A $0.50 chat unlock exists but is off.
4. **Nothing durable to defend** (Monopoly, Offers). Quiz, cards and matching can be copied in weeks; no data or network moat is shown yet.
5. **Too many products in one** (Product; Offers touches it). Quiz, card maker, milestone tracker, matcher, chat, events. The one-line pitch needs a paragraph.

## Where they disagreed

- Product scored 6: it sees the solo-useful first five minutes (Dogtype + cards) and the craft (moderation, households, ratings) as real strengths. Offers and Monopoly scored 4: craft does not matter until there is local density and a paid outcome.
- Monopoly sees the cards as a possible distribution engine; Product questions whether cards feed matching at all or are a separate product sharing a login.

## Conditions (checklist for the rest of the pack)

- [ ] Pick ONE launch city or neighbourhood cluster and set a dog-count density target; gate or soften Discover until it is reached. (marketing, launch)
- [ ] Ship at least one live Pro feature before selling any more lifetime tiers. (offer)
- [ ] One ladder, one price per period: fix $69 vs $59.99; merge Founding and Pro into one story. (pricing)
- [ ] A plain guarantee tied to a local outcome (e.g. a match or Pack Day within X miles in 30 days, or money back). (offer, cfo)
- [ ] Show beta proof: share of new users who reach a real meetup; signups per 100 shared cards. (launch)
- [ ] Write the one-sentence product and hide what does not serve it. (marketing, brand)
- [ ] Name what gets stronger as more dogs join (Pack Day history, local ratings, Dogtype data). (plan)
- [ ] Open questions only the founder can answer: budget, launch date, current user and revenue numbers.

## The strongest version the board can see

A **neighbourhood dog-social club** that starts in one city: Dogtype and the share cards are the free front door anyone can enjoy alone; **Pack Day** group walks, hosted on a fixed schedule, are the thing that creates density, because one event needs about six dogs where a swipe deck needs hundreds; and the paid tier is membership of that local club (perks at Pack Days, a live Pro feature such as the daily Pet Twin card), not a toll on matching. That is narrower than what is pitched today: it treats swipe matching as a later feature that turns on once a city is dense, rather than the headline.
