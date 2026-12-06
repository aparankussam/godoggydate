# GoDoggyDate competitors (as of 2026-12-06)

Sources are public. App Store ratings and counts come from Apple's public lookup and customer-reviews feeds read on 2026-12-06 (e.g. [DogHood lookup](https://itunes.apple.com/lookup?id=1547568850&country=us)). Starting links come from `research_notes/GoDoggyDate next five features/pet_apps.md`; items marked "(notes)" were not re-verified. Facts and links per row are in `competitors.csv`.

**Could not reach:** BarkHappy and WoofUp App Store pages (404; Apple's US lookup returns nothing for either, so current availability is unconfirmed), BarkBox official site (403), Embark official page (429), Facebook groups (login wall, not read), the StreetInsider DogHood release (403, notes).

## 1. Table, most direct first (22 CSV rows: 11 direct, 9 indirect, 2 substitutes; some table rows group several apps)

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

## 2. Price range

For the item closest to GoDoggyDate (access to dog matching and community): low $0, median $0, high $20/mo (Sniffspot Bronze, which includes yard credits, not just matching). Most direct and indirect rivals are free. Paid adjacent items run $7.99 (quiz), $21.45 per walk (Rover), $35/mo (BarkBox) and about $139 to $159 once (Embark kit).

GoDoggyDate's plan (idea.md): free matching, $39 once for members #51 to #150, $39/yr for #151 to #1,000 ($3.25/mo), $69/yr standard. That is below Sniffspot's $20/mo, but above every free rival. Rover and Embark are not like-for-like prices.

## 3. Positioning map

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

## 4. Complaints, ranked

Counts use the latest reviews in Apple's public feed (reviews of the App Store listing, 2026-12-06; Sniffspot sample is the latest 50 reviews, 2026-08-24 to 2026-12-04; Pawmates sample is the latest 50, 2021 to 2026; DogHood sample is the latest 50, 2021 to 2026). Quotes are verbatim. Review feeds: [Sniffspot](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1437699295/sortby=mostrecent/json), [Pawmates](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1397983772/sortby=mostrecent/json), [DogHood](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1547568850/sortby=mostrecent/json).

1. **Paywall and surprise charges (Sniffspot): 24 of 29 reviews rated 3 stars or less in the sample (of 50).** Not about matching itself; the Playmate Finder sits behind this membership. "I cannot commit to yet another monthly membership service." (1 star, 2026-10-12). "You can't even look at availability without purchasing a membership." (1 star, 2026-09-04). One reviewer who downloaded it "for my dogs to be able to find playmates" was charged $150 (1 star, 2026-10-03). Only 1 of 29 low reviews mentions playmates, so how Playmate Finder alone is received is thin evidence.
2. **Empty local map (Pawmates, DogHood): 8 reviews across three of the apps' samples.** Pawmates: 6 of 50 (e.g. "theres absolutely nobody active" 2 stars 2022-03-19; "there's no one on it in my area" 3 stars 2025-02-22). DogHood: 2, one saying the app "wouldn't let me past the zip code screen because it insisted I live in New York City" (1 star, 2026-01-04), one wishing "more people in my community, near me were on it" (4 stars, 2023-06-29). This matches the notes' earlier finding (WoofUp reviewer, Canine Journal forum).
3. **Thin or irrelevant profiles and a dating-app feel (Pawmates): 4 of 50.** "Literally NOBODY has any description written about them or their dog" (1 star, 2024-01-26). "I'm looking for playmates for my pup, not myself!" (1 star, 2026-08-09). Also 2022-11-03 and 2026-09-14 reviews call it a dating-app template.
4. **Cannot message to arrange playdates (DogHood): 1 review, thin.** "You can't message other users." (1 star, 2026-01-10).
5. **Notification spam (DogHood 1, Sniffspot 1): thin.** 2024 and 2026.
6. **Breeding and selling content (Pawmates): 1 review, thin.** "Backyard Breeders" (1 star, 2025-11-25).

Not found: any complaint about reactive-dog safety or no-shows in these samples; Sniffspot's reviews praise it for reactive dogs (e.g. "Best place for a reactive dog to play", 5 stars, 2026-11-16), which supports the notes' point that Playmate Finder itself excludes reactive dogs.

Samples are the newest 50 reviews per app, so older themes may be missed.

## 5. The gap

**A narrow gap, not a wide-open market.**

- Evidence for: Pawmates users complain about empty profiles and no descriptions (4 of 50 reviews); DogHood users could not message (1 review, thin); Sniffspot's matching is behind a $20/mo to $120/mo membership and mobile only (page and help text in notes), and its own reviewers are angry about the subscription (24 reviews). A free, web plus iPhone matcher with a real personality profile (Dogtype, size, energy) and shareable cards is not offered by any rival I found.
- Evidence against: the dominant complaint about the free apps is that nobody is nearby (8 reviews), and that is a supply problem, not a missing feature. GoDoggyDate has no launch city and no users, so it inherits the same problem. DogHood's own claim of 18,000 users across 400+ cities shows how thin supply gets when you launch broad.
- What would make the gap real: launch in one city and seed it (shareable cards, public Pack Day RSVP pages), then check complaints 2 and 3 in your own reviews. Until a city is dense, "better profiles" is a hypothesis, not a gap. I found no verified evidence that people want personality-based matching more than free, dense-and-dumb matching.

## 6. Copy threat

1. **Sniffspot (highest).** About 100,000 users (notes), paid base, 4.9 from 25,689 ratings, supply of neutral venues, and a swipe-match-chat feature already live. It could add a personality quiz and free web access fast. It would have to drop its membership paywall to win on price, which its own reviews push against.
2. **DogHood.** Same US-wide target, 4.73 from 311 ratings, iOS, Android and web, and a company-reported 67% download-to-profile rate (notes). It already posts events and "playdate broadcasts". Adding direct messaging and a Dogtype-style quiz is small work for it.
3. **Quiz apps and Embark.** They own the fun personality-card behavior (best known: 7,888 ratings) but not local matching; they could add share cards cheaply but not supply. Low threat.

Not verified: Sniffspot's actual match counts, DogHood's 18,000 figure, BarkHappy's current status, and any competitor's revenue.
