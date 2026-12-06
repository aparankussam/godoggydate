# GoDoggyDate · Business plan

**Verdict: Not yet**

- ✓ Each paid member-month earns $4.68 before fixed costs (94% contribution).
- ✓ Year 1 operating profit: $1,783.
- ✗ 0 of 12 simulated buyers buy (0%, the bar is 25%).

| key number | |
| --- | ---: |
| Price | $5.00 a paid member-month |
| Profit margin at plan | 84% per paid member-month |
| Break-even | 1 paid member-months a day |
| Year 1 operating profit | $1,783 |
| Startup spend | $500 |
| Cash needed before it pays for itself | $639 |
| Startup money earned back | month 9 |
| Buyer panel | 0 buy · 12 pass |

## The idea

- What it is: a web + iPhone app that gives a dog a personality profile ("Dogtype"), tracks its life stages and milestones, makes shareable fun cards (Roast, Texts From Your Dog, Wanted Poster and more), and matches it with compatible local playmates (swipe-style Discover, a daily "Today's drop", chat, and group "Pack Day" playdates with public RSVP pages).
- Who it is for: US adult dog owners who want their dog socialised with dogs that fit its size, energy and temperament, and who enjoy sharing their dog online. Sign-in is Google or Apple only.
- What it sells, at what price: free to start (matching and chat are free during launch). Paid: a Founding Member ladder — first 50 finished profiles free for life; next 100 members $39 once (lifetime Pro + chat unlocks); members #151–1000 $39/yr or $4.99/mo; after #1000 "standard" $69/yr or $6.99/mo. A separate goDoggyDate Pro subscription is coded at $6.99/mo or $59.99/yr with a 7-day trial. Pro is meant to gate daily Pet Twin, stage alerts, Year in Dog, Legacy Vault export and unlimited Dogtype compatibility; a code-review note says no Pro-exclusive feature is live yet. A $0.50 per-chat unlock exists but is switched off (free chat launch mode).
- Where and how: online, US. Web site plus an Expo iPhone app; Stripe for payments; Firebase backend. No launch city is fixed in the code. Customers find it through shared cards and public dog/Pack Day pages (no paid channel set up in the code).
- Budget and constraints: solo founder building on web and iPhone. Budget, launch date and launch city were not stated — open questions. Rival playdate apps fail mainly on empty local maps (thin local supply), per the project's own research notes.

Source: written from the codebase (`shared/pro.ts`, `shared/founding.ts`, `shared/matchAccess.ts`, `web/app/layout.tsx`, `reports/GoDoggyDate next five features.md`), not from an interview with the founder.

## Summary

**Verdict: Not yet.** What has to change: real owners must want it before anyone is asked to pay. 0 of 12 simulated buyers would pay today (bar: 25%), and 10 of 12 said the same thing would flip them: dogs that fit theirs, nearby, actually on the app. Fix that with one neighbourhood and a dated Pack Day (`/founder-offer`, `/founder-launch`), and don't sell Pro until one Pro feature is live (`/founder-pricing`).

GoDoggyDate is a free web and iPhone app that gives a dog a personality profile (Dogtype) and shareable cards, then matches it with local dogs that fit and runs small group Pack Day walks. It is for US dog owners, first of all new-puppy and shy-dog owners who want vetted, calm playmates.

**The three numbers** (CFO tool, mostly estimated costs): each paid member-month leaves **$4.68** (94%); break-even is about **1 paid member-month a day** (~30 paying members) because fixed costs are only ~$93/month; year 1 shows **$1,783** operating profit on the base ramp, but **-$393** at a quarter of it, and the panel suggests even the base ramp is optimistic.

**Where the board and the panel agreed**: empty local maps are the killer; paying for features that are not live feels like a donation; prices are confusing ($69 vs $59.99/yr in code). **Where they disagreed**: the board (Product lens, 6/10) rates the craft and the solo-fun first five minutes; no buyer said cards or quizzes would make them pay, and two said "fun once".

**Biggest risk**: launching broad and being one more empty map, like Pawmates and DogHood. The plan: one neighbourhood, Pack Day on the second Saturday, waitlist below a density target.

**What the founder needs to start**: about $500 (launch test) and ~$640 of cash cover on the base ramp; first test is Pack Day #1 on Sat 2027-01-09 with a written success line (12 dogs across two events, 30 finished profiles within 3 miles).

**This week**: pick the neighbourhood and park, check its permit rule for a recurring group event, and post the Pack Day #1 date in two local dog groups.

The panel is 12 simulated buyers and the numbers are projections; real owners and real quotes confirm them. Not financial, legal or tax advice.

## What the board said

**Vote: 3 FUND IF, 0 fund, 0 pass. Average score 4.7 / 10** (Offers 4, Monopoly 4, Product 6).

Memos: `board/offers.md`, `board/monopoly.md`, `board/product.md`. The lenses summarise published frameworks; they are not the authors' opinions.

### Risks more than one member raised (most dangerous first)

1. **No launch city, so the map is empty everywhere** (all three). Matching is a local network effect; the founder's own research shows this is what kills every rival. A new user who opens Discover to nobody nearby meets the product at its weakest.
2. **The paid side is not real yet** (all three). Pro unlocks nothing live (confirmed: `web/components/ProUpsellCard.tsx:32`), chat is free, and the $39 lifetime tier is sold on a promise.
3. **Pricing is confusing** (all three). The ladder says $69/yr after member #1000 (`shared/founding.ts:81`); the Pro constant says $59.99/yr (`shared/pro.ts:26`). Founding and Pro read as two products. A $0.50 chat unlock exists but is off.
4. **Nothing durable to defend** (Monopoly, Offers). Quiz, cards and matching can be copied in weeks; no data or network moat is shown yet.
5. **Too many products in one** (Product; Offers touches it). Quiz, card maker, milestone tracker, matcher, chat, events. The one-line pitch needs a paragraph.

### Where they disagreed

- Product scored 6: it sees the solo-useful first five minutes (Dogtype + cards) and the craft (moderation, households, ratings) as real strengths. Offers and Monopoly scored 4: craft does not matter until there is local density and a paid outcome.
- Monopoly sees the cards as a possible distribution engine; Product questions whether cards feed matching at all or are a separate product sharing a login.

### Conditions (checklist for the rest of the pack)

- [ ] Pick ONE launch city or neighbourhood cluster and set a dog-count density target; gate or soften Discover until it is reached. (marketing, launch)
- [ ] Ship at least one live Pro feature before selling any more lifetime tiers. (offer)
- [ ] One ladder, one price per period: fix $69 vs $59.99; merge Founding and Pro into one story. (pricing)
- [ ] A plain guarantee tied to a local outcome (e.g. a match or Pack Day within X miles in 30 days, or money back). (offer, cfo)
- [ ] Show beta proof: share of new users who reach a real meetup; signups per 100 shared cards. (launch)
- [ ] Write the one-sentence product and hide what does not serve it. (marketing, brand)
- [ ] Name what gets stronger as more dogs join (Pack Day history, local ratings, Dogtype data). (plan)
- [ ] Open questions only the founder can answer: budget, launch date, current user and revenue numbers.

### The strongest version the board can see

A **neighbourhood dog-social club** that starts in one city: Dogtype and the share cards are the free front door anyone can enjoy alone; **Pack Day** group walks, hosted on a fixed schedule, are the thing that creates density, because one event needs about six dogs where a swipe deck needs hundreds; and the paid tier is membership of that local club (perks at Pack Days, a live Pro feature such as the daily Pet Twin card), not a toll on matching. That is narrower than what is pitched today: it treats swipe matching as a later feature that turns on once a city is dense, rather than the headline.

## The competition

Sources are public. App Store ratings and counts come from Apple's public lookup and customer-reviews feeds read on 2026-12-06 (e.g. [DogHood lookup](https://itunes.apple.com/lookup?id=1547568850&country=us)). Starting links come from `research_notes/GoDoggyDate next five features/pet_apps.md`; items marked "(notes)" were not re-verified. Facts and links per row are in `competitors.csv`.

**Could not reach:** BarkHappy and WoofUp App Store pages (404; Apple's US lookup returns nothing for either, so current availability is unconfirmed), BarkBox official site (403), Embark official page (429), Facebook groups (login wall, not read), the StreetInsider DogHood release (403, notes).

### 1. Table, most direct first (22 CSV rows: 11 direct, 9 indirect, 2 substitutes; some table rows group several apps)

| # | Name | Type | Price of comparable item | Rating / count | Source |
|---|---|---|---|---|---|
| 1 | Sniffspot Playmate Finder | direct | needs membership, $20/mo Bronze to $120/mo Gold, 7-day trial | 4.9 / 25,689 (whole app) | [feature page](https://www.sniffspot.com/playmate-finder), [membership](https://www.sniffspot.com/membership) |
| 2 | DogHood | direct | free; in-app purchases $9.99 to $99.99 | 4.73 / 311 | [App Store](https://apps.apple.com/us/app/thedoghood/id1547568850) |
| 3 | Pawmates | direct | free | 4.60 / 98 | [App Store](https://apps.apple.com/us/app/id1397983772) |
| 4 | Dog Date Afternoon (NYC, curated) | direct | free app, membership price not verified | 4.79 / 33 | [App Store](https://apps.apple.com/us/app/id6770064350) |
| 5 | BarkHappy | direct | not retrieved | not retrieved | [App Store](https://apps.apple.com/us/app/id737271907) |
| 6 | PetMatcha, Meet My Paws, Bark (new 2026) | direct | free | no ratings | [PetMatcha](https://apps.apple.com/us/app/id6759962086) |
| 7 | PupDate, Furfriends, Barkr | direct | free | 4.29/7, 5.0/3, 4.55/11 | [PupDate](https://apps.apple.com/us/app/id6741749936), [Furfriends](https://apps.apple.com/us/app/id6444321962), [Barkr](https://apps.apple.com/us/app/id6444854210) |
| 8 | WoofUp | direct | not retrieved | not retrieved | [App Store (404)](https://apps.apple.com/us/app/woofup/id1475727582) |
| 9 | Sniffspot yard rental | indirect | avg $10 per dog per hour (May 2025) | 4.9 / 25,689 | [Inquirer, notes](https://inquirer.com/business/small-business/sniffspot-app-yard-rental-dogs-20250529.html) |
| 10 | Meetup dog groups | indirect | not retrieved | 4.72 / 272,667 (app) | [topic page](https://www.meetup.com/topics/dog-play-groups/us) |
| 11 | Nextdoor | indirect | free | 4.71 / 2,189,060 | [App Store](https://apps.apple.com/us/app/id640360962) |
| 12 | Facebook local dog groups | indirect | free | none | [guide](https://wagwalking.com/daily/where-to-find-dog-meetup-groups-and-events-near-you) |
| 13 | Rover | indirect | $21.45 per 30-min walk | 4.89 / 526,928 | [Rover rates](https://www.rover.com/dog-walking-rates/) |
| 14 | Wag! | indirect | not retrieved | 4.77 / 68,402 | [App Store](https://apps.apple.com/us/app/id940734609) |
| 15 | Embark (DNA, Relative Finder, quiz) | indirect | about $139 to $159 kit | 4.9 / 2,864 (app) | [Embark cost guide](https://embarkvet.com/resources/dog-dna-test-cost/) |
| 16 | BarkBox | indirect | $35/mo (cheaper on long plans) | not retrieved | [Vetstreet](https://www.vetstreet.com/our-pet-experts/is-barkbox-worth-it) |
| 17 | Dog personality quiz apps | indirect | free; one sells a full test at $7.99 | 4.7 / 7,888 (best known) | [App Store](https://apps.apple.com/us/app/id1444553105) |
| 18 | Public dog parks | substitute | free | n/a | [TPL](https://www.tpl.org/media-room/dog-parks-lead-growth-us-city-parks) |
| 19 | Neighbours, vet and groomer word of mouth | substitute | free | n/a | [Hepper](https://articles.hepper.com/how-to-find-new-friends-for-a-dog/) |

Traction is thin among direct rivals. Only DogHood (311 ratings) and Pawmates (98) have more than 50 ratings. DogHood claims 18,000+ dog parents in 400+ cities in a self-reported July 2026 release (notes, could not open), about 45 registered users per city by the notes' arithmetic. Sniffspot has about 100,000 users (notes, Star Tribune summary).

### 2. Price range

For the item closest to GoDoggyDate (access to dog matching and community): low $0, median $0, high $20/mo (Sniffspot Bronze, which includes yard credits, not just matching). Most direct and indirect rivals are free. Paid adjacent items run $7.99 (quiz), $21.45 per walk (Rover), $35/mo (BarkBox) and about $139 to $159 once (Embark kit).

GoDoggyDate's plan (idea.md): free matching, $39 once for members #51 to #150, $39/yr for #151 to #1,000 ($3.25/mo), $69/yr standard. That is below Sniffspot's $20/mo, but above every free rival. Rover and Embark are not like-for-like prices.

### 3. Positioning map

Axes: **price to match** (free to paid) against **how much the app knows about your dog** (a photo plus a few filters, to a real personality profile).

```
                      rich dog profile / compatibility
                                  |
                  Embark quiz     |   GoDoggyDate (Dogtype, free launch)
              (not a matcher)     |   Sniffspot Playmate Finder (swipe, profile "personality
                                  |   and play style", paid)
                                  |   Dog Date Afternoon (curated, NYC)
 free ----------------------------+------------------------------------ paid
     Pawmates, PupDate, Furfriends|
     Barkr, PetMatcha (photo +    |
     filters)                     |
     DogHood, Nextdoor, Meetup,   |
     Facebook (feed + posts)      |
                                  |
                       thin profile / chance
                        (dog parks, neighbours)
```

Placement of Sniffspot and Dog Date Afternoon on "rich profile" rests on their own text ("personality and play style"; "size, energy, play style"), not on testing the apps. Nobody I found sits at "free and rich profile and mass local supply", but GoDoggyDate has no supply yet either.

### 4. Complaints, ranked

Counts use the latest reviews in Apple's public feed (reviews of the App Store listing, 2026-12-06; Sniffspot sample is the latest 50 reviews, 2026-08-24 to 2026-12-04; Pawmates sample is the latest 50, 2021 to 2026; DogHood sample is the latest 50, 2021 to 2026). Quotes are verbatim. Review feeds: [Sniffspot](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1437699295/sortby=mostrecent/json), [Pawmates](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1397983772/sortby=mostrecent/json), [DogHood](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1547568850/sortby=mostrecent/json).

1. **Paywall and surprise charges (Sniffspot): 24 of 29 reviews rated 3 stars or less in the sample (of 50).** Not about matching itself; the Playmate Finder sits behind this membership. "I cannot commit to yet another monthly membership service." (1 star, 2026-10-12). "You can't even look at availability without purchasing a membership." (1 star, 2026-09-04). One reviewer who downloaded it "for my dogs to be able to find playmates" was charged $150 (1 star, 2026-10-03). Only 1 of 29 low reviews mentions playmates, so how Playmate Finder alone is received is thin evidence.
2. **Empty local map (Pawmates, DogHood): 8 reviews across three of the apps' samples.** Pawmates: 6 of 50 (e.g. "theres absolutely nobody active" 2 stars 2022-03-19; "there's no one on it in my area" 3 stars 2025-02-22). DogHood: 2, one saying the app "wouldn't let me past the zip code screen because it insisted I live in New York City" (1 star, 2026-01-04), one wishing "more people in my community, near me were on it" (4 stars, 2023-06-29). This matches the notes' earlier finding (WoofUp reviewer, Canine Journal forum).
3. **Thin or irrelevant profiles and a dating-app feel (Pawmates): 4 of 50.** "Literally NOBODY has any description written about them or their dog" (1 star, 2024-01-26). "I'm looking for playmates for my pup, not myself!" (1 star, 2026-08-09). Also 2022-11-03 and 2026-09-14 reviews call it a dating-app template.
4. **Cannot message to arrange playdates (DogHood): 1 review, thin.** "You can't message other users." (1 star, 2026-01-10).
5. **Notification spam (DogHood 1, Sniffspot 1): thin.** 2024 and 2026.
6. **Breeding and selling content (Pawmates): 1 review, thin.** "Backyard Breeders" (1 star, 2025-11-25).

Not found: any complaint about reactive-dog safety or no-shows in these samples; Sniffspot's reviews praise it for reactive dogs (e.g. "Best place for a reactive dog to play", 5 stars, 2026-11-16), which supports the notes' point that Playmate Finder itself excludes reactive dogs.

Samples are the newest 50 reviews per app, so older themes may be missed.

### 5. The gap

**A narrow gap, not a wide-open market.**

- Evidence for: Pawmates users complain about empty profiles and no descriptions (4 of 50 reviews); DogHood users could not message (1 review, thin); Sniffspot's matching is behind a $20/mo to $120/mo membership and mobile only (page and help text in notes), and its own reviewers are angry about the subscription (24 reviews). A free, web plus iPhone matcher with a real personality profile (Dogtype, size, energy) and shareable cards is not offered by any rival I found.
- Evidence against: the dominant complaint about the free apps is that nobody is nearby (8 reviews), and that is a supply problem, not a missing feature. GoDoggyDate has no launch city and no users, so it inherits the same problem. DogHood's own claim of 18,000 users across 400+ cities shows how thin supply gets when you launch broad.
- What would make the gap real: launch in one city and seed it (shareable cards, public Pack Day RSVP pages), then check complaints 2 and 3 in your own reviews. Until a city is dense, "better profiles" is a hypothesis, not a gap. I found no verified evidence that people want personality-based matching more than free, dense-and-dumb matching.

### 6. Copy threat

1. **Sniffspot (highest).** About 100,000 users (notes), paid base, 4.9 from 25,689 ratings, supply of neutral venues, and a swipe-match-chat feature already live. It could add a personality quiz and free web access fast. It would have to drop its membership paywall to win on price, which its own reviews push against.
2. **DogHood.** Same US-wide target, 4.73 from 311 ratings, iOS, Android and web, and a company-reported 67% download-to-profile rate (notes). It already posts events and "playdate broadcasts". Adding direct messaging and a Dogtype-style quiz is small work for it.
3. **Quiz apps and Embark.** They own the fun personality-card behavior (best known: 7,888 ratings) but not local matching; they could add share cards cheaply but not supply. Low threat.

Not verified: Sniffspot's actual match counts, DogHood's 18,000 figure, BarkHappy's current status, and any competitor's revenue.

## The buyer panel

**0 buy · 12 pass** (0% buy) out of 12 simulated buyers. Seed 109287, so the same cards can be dealt again.

These are simulated buyers, not customers. Use this to find objections and weak spots, then confirm the big ones with real people before you spend.

### By segment

| group | buyers | buy rate |
| --- | ---: | ---: |
| Young urban renter with first dog | 4 | 0%  (thin) |
| Suburban family dog household | 4 | 0%  (thin) |
| Dual-income no kids, dog is the child | 3 | 0%  (thin) |
| Retired or semi-retired owner | 1 | 0%  (thin) |

### By buying behaviour

| group | buyers | buy rate |
| --- | ---: | ---: |
| Anxious-dog owner | 2 | 0%  (thin) |
| Free-app only | 2 | 0%  (thin) |
| Puppy socialiser | 2 | 0%  (thin) |
| Dog-park regular | 2 | 0%  (thin) |
| Facebook or Nextdoor group user | 1 | 0%  (thin) |
| Busy, uses Rover or daycare | 1 | 0%  (thin) |
| Dog-content poster | 2 | 0%  (thin) |

### By income

| group | buyers | buy rate |
| --- | ---: | ---: |
| under $71,000 | 4 | 0%  (thin) |
| $71,000 to $130,000 | 4 | 0%  (thin) |
| $130,000 and up | 4 | 0%  (thin) |

### Why they pass

| reason | buyers | in their words |
| --- | ---: | --- |
| trust | 5 | "I'd probably try the free version, but I wouldn't pay anything. Founding Member and Pro are for features that don't exist yet, so it feels like a donation." (P001) · "The app is free and I'd probably download it for the puppy, but I wouldn't pay $39 for lifetime on a brand-new app when none of the Pro features are live yet. If it shuts down, my money is gone." (P003) |
| habit | 4 | "I'd maybe download it since it's free, but I'm not paying for anything. My group chat and the dog park already do this job, and I delete apps that start asking for money." (P002) · "Free, so I might download it and take the quiz, but I won't pay. My dog's social time is already covered by daycare, and I don't have time for walks or a new app habit." (P008) |
| need | 3 | "I already go to the same park most days and know the local dogs and owners, so I don't need an app to find playmates. The cards are cute but not something I'd pay for or build a habit around." (P006) · "I already set up meetups through my Facebook and Nextdoor groups and a group chat with other dog owners, so I don't have a gap this fills. I might download a free app to look, but I wouldn't pay for a Pro tier whose features aren't live." (P007) |

### Why they buy

| reason | buyers | in their words |
| --- | ---: | --- |

### What would flip a no

- Seeing vetted matches for my dog's size and temperament in my area, and at least one paid feature actually working.
- Seeing plenty of real puppies and Pack Day walks active near me, and Pro features actually live, before I pay anything.
- Verified vaccination records on every dog, plus a lot of dogs already on the app in my neighbourhood, and all of it staying free.
- Seeing real vetted, calm-dog matches near me, with owner verification and temperament details, before I put in any effort or money.
- Seeing vaccination records verified on profiles and a good number of local dogs already on it, so I could meet people in a public park first.
- Seeing a good number of real, active dogs near me already on the app, and the paid features actually shipped, before I'd pay anything.
- Seeing several verified dogs of my dog's size and energy near me who actually reply, so it saves me some daycare money.
- Seeing a bunch of dogs from my own park already on it, so it replaces the group chat or Instagram posts I use now.
- Seeing a bunch of real puppies of my dog's size already signed up in my area, with a puppy playgroup or Pack Day I could join this week.
- Seeing vaccination proof or verified profiles, plus lots of dogs actually active near me, and Pro features that are live and shown working.
- Seeing a lot of dogs near me that fit mine, and at least one Pro feature like the daily card in my dog's voice actually working.

12 buyers gave all four price answers. Run founder-pricing's van_westendorp.py on the answers folder.

## Pricing

### Read this first: the panel curve is not usable as-is

`pricing-curve.md` (PMC $5.05, OPP $10.30, IPP $14.95, PME $38.95) mixes units: 4 buyers answered per month, 6 answered for the one-time $39, 2 said they never pay. Split by hand from `panel/answers/`:

| group | buyers | too cheap | a bargain | getting expensive | too expensive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Per month (P001, P005, P011, P012) | 4 | $1.50 | $3 | **$7.50** | $13.50 |
| One-time / lifetime (P003, P006–P010) | 6 | $6.50 | $17 | **$39.50** | $69.50 |
| Never pay (P002, P004) | 2 | $0 | $0 | $1 | $3 |

(medians). Twelve simulated buyers, zero of whom bought: this tells you where resistance starts, not what anyone will pay.

### What competitors charge (from `competitors.md`)

Matching and community: low $0, median $0, high $20/mo (Sniffspot Bronze, which bundles yard credits). Every direct rival except Sniffspot is free. Sniffspot's own reviews are dominated by paywall anger (24 of 29 low-star reviews in the sample).

### What the business needs (CFO tool, `numbers.json`)

Fixed costs are about $93/month (estimates), so break-even is 1–2 paid member-months a day at any candidate price:

| price per member-month | plan it maps to | contribution | year-1 profit (base ramp) |
| ---: | --- | ---: | ---: |
| $3.25 | $39/yr | $2.93 | $698 |
| $5.00 | $59.99/yr | $4.68 | $1,783 |
| $5.75 | $69/yr | $5.43 | $2,248 |
| $6.99 | $6.99/mo | $6.67 | $3,017 |

Price is not the constraint: costs are tiny. The ramp (how many people pay at all) is. At 25% of the base ramp, year 1 loses $393.

### 1. The price

**Keep matching, chat and Pack Day free forever** (category norm; Sniffspot shows what a paywall on access does). Charge only for Pro, and only once one Pro feature is live.

**Pro: $4.99/month or $39/year.** $4.99 sits between "a bargain" ($3) and "getting expensive" ($7.50) for the monthly group; $39/yr sits at the one-time group's "getting expensive" line, so it must be sold as a year, not lifetime. Margin at $3.25/member-month (annual) is still 90%.

**Fix now:** the ladder says $69/yr after member #1000 (`shared/founding.ts:81`) while Pro is coded at $59.99/yr (`shared/pro.ts:26`). Pick one. Recommendation: $39/yr and $4.99/mo for everyone until there is evidence people pay more; drop the $69 rung until then.

### 2. The ladder

- **Free**: Dogtype, cards, matching, chat, Pack Day. The reason to join.
- **Pro ($4.99/mo, $39/yr)**: the first live feature (daily Pet Twin card is the cheapest to ship and already promised), then stage alerts and Year in Dog. Reason to step up: something new about your dog every day.
- **Founding Member**: keep the first 50 free-for-life (it buys density, not revenue). Stop selling $39 *lifetime* until Pro has a live feature; 5 of 12 buyers passed on "trust" with words like "it feels like a donation".

### 3. The opening offer

Founding badge + first year of Pro at $29 for the first 100 paid members in the launch city, ending 30 days after the first Pack Day. The badge number is the real scarcity (already coded); no countdown.

### 4. What to test with real buyers

Two annual prices, $29 and $39, on the Pro checkout, split by user id, only after Pet Twin Daily is live. Success line: 3% of weekly active profiles start a trial within 14 days.

### 5. The panel's price objections, verbatim

- "Founding Member and Pro are for features that don't exist yet, so it feels like a donation." (P001)
- "I wouldn't pay $39 for lifetime on a brand-new app when none of the Pro features are live yet. If it shuts down, my money is gone." (P003)
- "I delete apps that start asking for money." (P002)

## The offer

Method: the Offers lens (`founder-board/lenses.md`), a summary of a published framework; not the author's words.

### Problem list (buyer's words first; P = panel, C = competitor reviews)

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

### Solutions, scored (value 1–5 / cost 1–5, cost from `numbers.json` logic: mostly founder time)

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

### The stack

- **Core — "Pack Day: a calm, matched dog walk in your neighbourhood every second Saturday."** Free. Sign up, take the Dogtype quiz, RSVP; see which dogs are coming and how they fit yours.
- **Bonus 1 — Vaccination-checked badge** (kills "strangers' dogs").
- **Bonus 2 — Calm-dog format**: parallel walk, capped at 6 dogs, for shy/reactive dogs (kills "parks don't work for us").
- **Bonus 3 — Dogtype + share cards** stay free (kills "another app I'll forget": something to open between Pack Days).
- **Pro (paid, later)**: Pet Twin Daily first. $4.99/mo or $39/yr.
- **Guarantee**: "If no Pack Day runs within 3 miles of you in your first 60 days, your first Pro year is refunded in full." Cost at a realistic claim rate is near zero if Pro is only sold inside the launch city; it costs real money if sold nationally, which is the point.
- **Scarcity (true)**: Founding numbers #1–50 free for life, already coded and counted.
- **Name**: *Pack Day Founding Pack* (launch-city offer).

### Value equation (1–10, before → after)

| element | before | after | what moves it |
| --- | ---: | ---: | --- |
| Dream outcome (a happy, socialised dog) | 6 | 7 | calm-dog format |
| Perceived likelihood | 2 | 6 | one city, a fixed Pack Day, dog count shown, vaccination badge |
| Time to result | 3 | 7 | a dated Pack Day instead of waiting for matches |
| Effort and sacrifice | 5 | 7 | nothing to pay; RSVP in one tap |

### Re-test

**Not run.** The skill re-runs the consumer panel (20 buyers) on the new pitch; the user capped this run at 12 consumers total and all 12 were used on the first pitch. The new pitch is in `pitch.md` (old one kept as `pitch-v1.md`). Re-test it with the same seed (`--seed 109287`) when you want a before/after.

## The numbers

- **The margin**: 84% profit margin at plan (about 200 paying members, 6.67 member-months a day); each paid member-month leaves **$4.68** after Stripe, AI and Firebase costs. Software margins are not the problem.
- **The line to watch: the ramp.** Fixed costs are only ~$93/month (all estimates), so the business lives or dies on how many people pay. At 25% of the base ramp, year 1 loses **-$393** and the startup money is not earned back. The buyer panel's buy rate was **0 of 12**, so even the base ramp (120 paying members by month 12) is unproven.
- **Cash**: **$639** before it pays for itself on the base ramp; $982 at 25% volume. Small, because founder time is costed at $0.
- **Three ways to improve it** (tool what-ifs): (1) price per member-month $5.00 → $6.99 (monthly plan) lifts year-1 profit $1,783 → $3,017; (2) $69/yr ($5.75) gives $2,248, but the panel's "getting expensive" line is ~$39/yr, so this probably costs volume; (3) cutting the $30/month free-user AI estimate (cache cards, cap generations) moves break-even below 1 member-month a day.
- **Board's money conditions**: not met. No live Pro feature, two annual prices in code, no guarantee costed.
- **Not in these numbers**: founder pay (0), Apple's commission if Pro is ever sold in the iPhone app via in-app purchase (15–30% would cut contribution sharply; today checkout is Stripe on web), taxes, and any paid acquisition. Revenue is before sales tax. Have an accountant check structure and tax before money moves; this is not financial advice.

## Unit economics: GoDoggyDate (paid tier: Pro / Founding membership)

Every number below comes from the input file. Nothing is looked up or guessed.

### One paid member-month

| line | per paid member-month |
| --- | ---: |
| Price | $5.00 |
| Stripe fee (2.9% + $0.30 on a $59.99 annual plan, spread over 12 months) | -$0.17 |
| AI card generation per paid member (Gemini Flash) - estimate | -$0.10 |
| Firebase reads/storage per member - estimate | -$0.05 |
| **Contribution** (what each paid member-month leaves to pay the fixed costs) | **$4.68** (94%) |

### The margin that matters

Fixed costs: $93 a month (Apple Developer Program ($99/yr) $8, Web hosting (Vercel Pro) - estimate $20, Firebase Blaze base usage - estimate $25, AI usage by free users - estimate $30, Domain, email, misc SaaS - estimate $10, Founder pay (not stated; set to 0) $0).

- **Break-even: 1 paid member-months a day.** Below that you lose money every month.
- **Profit margin at your plan** (7 a day): **84%** of every sale, after every cost.

### Year 1, month by month

| month | paid member-months a day | revenue | profit | cumulative (after $500 startup) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | $26 | -$69 | -$569 |
| 2 | 0 | $50 | -$47 | -$616 |
| 3 | 0 | $75 | -$23 | -$639 |
| 4 | 1 | $100 | $1 | -$639 |
| 5 | 1 | $150 | $47 | -$591 |
| 6 | 1 | $200 | $93 | -$498 |
| 7 | 2 | $250 | $141 | -$357 |
| 8 | 2 | $300 | $188 | -$169 |
| 9 | 2 | $375 | $258 | $89 |
| 10 | 3 | $450 | $328 | $417 |
| 11 | 4 | $525 | $398 | $815 |
| 12 | 4 | $600 | $468 | $1,283 |

- **Year 1 operating profit: $1,783** on $3,100 of revenue.
- After the $500 startup spend: $1,283.
- Startup money earned back: month 9.
- Cash you need before it pays for itself: **$639**.

### What if

| scenario | margin at plan | break-even a day | year 1 profit |
| --- | ---: | ---: | ---: |
| Base plan | 84% | 1 | $1,783 |
| Price -10% | 83% | 1 | $1,473 |
| Volume -20% | 82% | 1 | $1,203 |
| Unit costs +15% | 83% | 1 | $1,753 |

No red flags in these numbers. They are only as good as the inputs: check every cost against a real quote.

## Marketing

Evidence: panel 0 of 12 bought, so no segment "buys most". The first audience is picked from who came **closest** to yes and named a specific flip: **puppy socialisers** and **anxious-dog owners** (P003, P005, P010, P001 all named a concrete local event or vetted calm match as their flip). Dog-park regulars and Facebook-group users (P006, P007, P009) have the job done already: do not target them first.

### Positioning (recommend version A)

- **A.** For new-puppy and shy-dog owners in <neighbourhood>, who "won't send her to meet strangers on a maybe", GoDoggyDate is the neighbourhood dog club that runs small, matched, vaccination-checked Pack Day walks every second Saturday, unlike the dog park, where you never know who shows up. *(P001, P004, P005, P006 on strangers and vaccinations; P010 on puppies.)*
- B. For dog owners who post their dog weekly, GoDoggyDate turns your dog's personality into cards your friends share — and the dogs nearby who fit. *(Only P008/P012 touched cards, both said "fun once": weak.)*
- C. The free alternative to Sniffspot's paid Playmate Finder. *(Competitor evidence only; invites a fight with the strongest rival.)*

### Channels (start with three)

| channel | why it fits | rough cost | worked if |
| --- | --- | --- | --- |
| Flyers + talks at 2–3 puppy classes, trainers, vets in the launch neighbourhood | puppy socialisers are already there, and vaccination is their language | $100 printing | 30 RSVPs to the first Pack Day |
| Local Facebook/Nextdoor dog groups: post the dated Pack Day (not the app) | where meetups already get arranged (P007) | $0 | 15 sign-ups from posts |
| Shareable cards + the public Pack Day RSVP page (built) | every RSVP and card is an invite | $0 | ≥1 new profile per 10 shares |

Not doing: paid social and search (no proven conversion; contribution is ~$4.68/member-month), national PR (spreads supply thin), influencers (no budget).

### 30-day calendar (L = first Pack Day, a Saturday)

- **L-14**: pick the place; post "Pack Day #1, <park>, <date>, 6 dogs per group, calm group for shy dogs" in two groups; drop flyers at classes.
- **L-12 to L-8**: one post a day from the founder's own dog's cards; DM trainers.
- **L-7**: vaccination badge live; reminder post with "N dogs coming".
- **L-3**: RSVP list shows dog cards; text reminder.
- **L**: Pack Day #1. Photos (with consent), memory cards.
- **L+1 to L+7**: post the recap; open RSVPs for #2; ask each attendee to bring one dog friend (Buddy Pass idea).
- **L+8 to L+16**: weekly "dog of the week" from attendees' Dogtype cards; Pack Day #2 announced at L+14.
- Nothing new to say: the founder's own dog, how Dogtype is scored, the making of a card.

### Ten hooks (each answers a panel objection)

1. "Six dogs. Matched by size and energy. Not the dog park free-for-all." (strangers)
2. "Every dog at Pack Day has a checked vaccination record." (vaccinations)
3. "A slow walk for shy dogs. No off-leash chaos." (reactive dogs)
4. "See exactly which dogs are coming before you RSVP." (strangers)
5. "Puppy window closing? 6 calm dogs, Saturday 10am." (puppy socialisers)
6. "Free. No card needed. No catch." (donation, pay worries)
7. "12 dogs within 2 miles already signed up." — only with the real number (empty map)
8. "Your group chat, but the dogs actually fit." (habit)
9. "What's your dog's Dogtype? 2-minute quiz." (cards as front door)
10. "Second Saturday, every month. Same park. Same pack." (another app I'll forget)

### Budget and numbers

- Launch budget ≈ $500 (CFO estimate): $100 print, $150 Pack Day supplies (water, bags, name tags), $250 reserve for boosted local posts only if organic stalls.
- Most you can pay to win a paying member: contribution $4.68/month × ~6 months expected life (estimate, no churn data) ≈ **$28**; the panel's first-month purchases were 0, so today the honest cap is **$0 paid acquisition**.
- Watch weekly: RSVPs per Pack Day (<6 = change the place or time); new finished profiles within 3 miles (<10/week = change the channel); share → sign-up rate (<1 in 20 = change the card).

Panel quotes above are research, never ad copy or testimonials.

## Brand

The product already has a name, a look and shipped brand words (Dogtype, Pupfile, animated logos), which the founder wants kept. So this section checks the existing name instead of proposing a rename, and briefs only what the positioning adds.

### The name: GoDoggyDate

- Says: dates for dogs. Fits matching; fits less well with "calm neighbourhood walks" and could read as a human dating app (Pawmates reviewers complain about exactly that template: "I'm looking for playmates for my pup, not myself!").
- Sounds: playful, three beats, easy to say.
- Icon: needs the logo mark, not the word, at 32px.
- Risk: "date" plus Pack Day for strangers' dogs could raise a safety question for some owners; the vaccination badge and capped groups answer it.
- **Confusion**: no competitor in `competitors.md` is close (Dog Date Afternoon in NYC is the nearest; different enough, but worth watching).

Checks the founder must finish (public searches only; a trademark lawyer confirms; nothing is registered until you register it):
- Trademark: USPTO search for "GoDoggyDate" and "Doggy Date" in Class 9 (software/apps), 42 (SaaS) and 45 (social introduction services): https://tmsearch.uspto.gov
- Domain: the site already runs on its domain (`web/app/layout.tsx` uses `siteUrl`); confirm you own it, and consider godoggydate.app as a defensive buy (not checked).
- Handles: Instagram, TikTok, X, YouTube for @godoggydate (not checked).

Sub-brand to protect: **Pack Day** (generic-sounding; check USPTO Class 41/45 before printing it on flyers) and **Dogtype**.

### Promise, tagline, voice

- Promise: *Every dog you meet here fits yours.*
- Taglines: "Find your dog's pack." · "Small walks. Right dogs." · "Your dog's whole life, and the friends who fit." (current site line, shortened)
- Voice:
  - **Warm** — do: talk about the dog by name. Don't: baby talk in safety copy.
  - **Plain** — do: say "6 dogs, vaccination-checked". Don't: "curated canine experiences".
  - **Honest** — do: "12 dogs near you" with the real number. Don't: "thousands of dogs nearby".
- Before: "Find playmates nearby that fit your dog's size, energy and temperament: one curated match a day, free chat, and open group Pack Day walks you can RSVP to."
- After: "Saturday 10am, <park>: six calm dogs matched to yours, every one vaccination-checked. Free. RSVP to see who's coming."

### Look (brief)

Keep the existing palette and type in `web/` (brown display text, playful logo). Check WCAG AA contrast on any new Pack Day flyer: brown text on cream/white needs ≥4.5:1. Logo brief for print: works in one colour on a flyer and a name tag.

### First five touchpoints

1. The Pack Day public page (already built): date, place, dog cards of who's coming, calm-group option.
2. The flyer at the puppy class: hook #5, QR to the RSVP page.
3. The RSVP confirmation: the place, what to bring, the vaccination-badge step.
4. The first social post: the founder's dog's Dogtype card plus the Pack Day date.
5. The reply to the first complaint: name the dog, say what happened, say what changes; offer to walk with them at the next Pack Day.

## Operations

### The daily cycle (✱ = customer sees it)

1. Check ops alerts and `moderationLog` (photos, reports, blocks).
2. ✱ Review new vaccination-record uploads (once the badge exists), approve or reject.
3. ✱ Reply to chats/support email.
4. Check Stripe dashboard: failed payments, disputes, refunds (see risk #4 — Pro refunds do not revoke access automatically today).
5. Check AI daily budget usage (`claimAiBudget`, default 2000/day).
6. ✱ Post one thing in the launch-neighbourhood channels.
Weekly: ✱ Pack Day prep and hosting (Saturday), recap post, deploy.

### Suppliers and tools (published prices; verify before relying)

| need | product | price | note |
| --- | --- | --- | --- |
| Backend | Firebase Blaze | pay as you go | estimate $25/mo in `numbers.json` |
| Web hosting | Vercel | free Hobby / Pro per seat | estimate $20/mo |
| Payments | Stripe | 2.9% + $0.30 (US cards) | already integrated |
| AI | Google Gemini Flash | per token | budget cap exists |
| iPhone | Apple Developer Program | $99/yr | required for App Store |
| Print | any local print shop / online printer | quote | flyers and name tags |
No price re-checked today; all "estimate" lines in `numbers.json` stay estimates.

### People

Solo founder. Weekly: ~2 h support/moderation, ~4 h Pack Day (prep, host, recap), the rest building. Slow first month: same, minus most support. Ask 1–2 regulars to co-host Pack Day by month 2 (volunteer; if paid, payroll rules apply — ask an accountant).

### Routines (one page each)

**Pack Day (core service)**: 1) Confirm place and weather 48 h before. 2) Check every RSVP dog has a finished profile and (when live) the badge. 3) Split into groups of ≤6 by size/energy; calm group separate. 4) On site: name tags, water, bags, a lead for the calm group. 5) Rules out loud: leashes on, owners stay with their dog, any dog can leave any time. 6) After: rating prompt, memory card, recap post.
**Handling a complaint**: 1) Reply within 24 h. 2) If it is about another dog/owner: block/report tools, check `moderationLog`, warn or remove. 3) If it is a payment: refund in Stripe and, for Pro, cancel the subscription by hand (see risk #4). 4) Log it.
**Weekly**: deploy, check the CI checks pass, check Stripe and AI spend, plan next Pack Day.

### Licences, permits, insurance (confirm with your city and a professional; not legal advice)

- Business registration and tax ID for your state.
- **Park use / event permit** for recurring group gatherings in a public park (many US cities require one above a group size; check your parks department).
- **General liability insurance** for hosted events — dog bites at an event you organise are the obvious exposure.
- An event waiver/terms for Pack Day RSVPs (the site has terms at `web/app/terms`; Pack Day is not mentioned in the grep I ran — confirm).
- Sales tax on digital subscriptions varies by state.
- Apple App Store rules on selling digital subscriptions inside the iPhone app.

### Risk register

| risk | likely | bad | plan |
| --- | --- | --- | --- |
| 1. Nobody shows up to Pack Day | high | high | one place, dated, flyers at puppy classes; host even with 3 dogs |
| 2. A dog fight or bite at Pack Day | medium | very high | groups ≤6, leashes on, calm group, insurance, waiver, remove dogs on first incident |
| 3. Sniffspot or DogHood copies Pack Day | medium | medium | own one neighbourhood first; the history (Pack Day ratings) is what they can't copy |
| 4. Pro refund/dispute leaves access on | medium | low (no paid features yet) | fix the webhook before Pro goes live (security review finding) |
| 5. AI cost spike from a viral card | low | medium | daily budget cap already fails closed |
| 6. App Store rejection over payments | medium | medium | keep checkout on web; read the current guideline before submitting |
| 7. Founder burnout (solo) | high | high | one Pack Day a month, co-hosts by month 2 |
| 8. Moderation miss (bad photo, breeder spam) | medium | medium | existing moderation + daily log check |
| 9. Bad review from an empty map | high | medium | show the honest local count and a waitlist below the target |
| 10. Firebase/Vercel outage on Pack Day | low | low | RSVP list printed the night before |

## Launch plan

No target date was given, so dates assume the earliest realistic start: today is Sun 2026-12-06; first Pack Day **Sat 2027-01-09** (the second Saturday of January, matching the "every second Saturday" offer). Change the date and everything shifts.

### 1. Test before you spend

This is a free product with a paid tier and a local network, so the cheapest real test is **one Pack Day in one neighbourhood**, not a landing page.

- **Success line (write it down now):** by Pack Day #2 (Sat 2027-02-13): **12 dogs attend in total across the two events, 30 finished profiles within 3 miles, and 40% of #1's attendees RSVP to #2.**
- **Second test, only after Pet Twin Daily ships:** Pro trial starts from ≥3% of weekly active profiles in 14 days.
- Compare with the panel (0 of 12 would pay today; 10 of 12 named "dogs near me" as the flip). If real owners also don't show, trust them: go back to `/founder-offer` (format, place) before building more features.

### 2. Countdown (owner: founder unless noted; ★ = critical path)

| week of | tasks |
| --- | --- |
| Dec 7 | ★ Pick neighbourhood and park; ★ check park permit rules; fix the $69 vs $59.99 price conflict; decide waitlist/density copy |
| Dec 14 | ★ Get event liability insurance quote; add Pack Day waiver to RSVP; build vaccination-badge upload (manual review) |
| Dec 21 | Fix Pro refund/dispute revocation and add `email_verified` check (security findings); create the Pack Day #1 page; print flyers; ★ L-14 (Sat Dec 26) posts go out per `marketing.md` |
| Dec 28 | Contact 3 puppy classes/trainers/vets; daily posts |
| Jan 4 | Reminders; confirm groups; print RSVP list; soft run: walk the route with the founder's dog and one friend |
| **Sat Jan 9** | **Pack Day #1** |

### 3. Launch-day run sheet (Sat 2027-01-09)

- 08:00 weather check; post "on" or move to Sunday.
- 09:15 arrive; set up name tags, water, bags; calm-group spot apart from the main group.
- 09:45 greet; check names against RSVP list.
- 10:00 rules out loud; groups of ≤6 leave.
- 11:00 regroup; photos only with consent.
- 11:30 send rating prompt and memory cards; open RSVPs for #2.
- If something breaks: dog incident → separate, owner leaves, log it, follow the complaint routine; nobody shows → walk anyway, post honestly, change place/time for #2; site down → printed list.

### 4. First 30 days

Track weekly: Pack Day RSVPs and attendance; finished profiles within 3 miles; share → sign-up rate; AI spend; Stripe disputes. Break-even is irrelevant until Pro is live (costs ~$93/month).

- **Day 7**: How many attendees came back to the app? Which channel brought each one?
- **Day 14**: Did #2 fill faster than #1? If <6 RSVPs, change place, time or format.
- **Day 30**: Against the success line above: hit → ship Pet Twin Daily and open Pro at $4.99/$39; miss → re-run the offer, not the feature list.

_The panel is simulated buyers and the numbers are projections from your inputs. Confirm demand with real customers and costs with real quotes before you spend. Not financial, legal or tax advice._
