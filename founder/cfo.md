# CFO's note (read first)

- **The margin**: 84% profit margin at plan (about 200 paying members, 6.67 member-months a day); each paid member-month leaves **$4.68** after Stripe, AI and Firebase costs. Software margins are not the problem.
- **The line to watch: the ramp.** Fixed costs are only ~$93/month (all estimates), so the business lives or dies on how many people pay. At 25% of the base ramp, year 1 loses **-$393** and the startup money is not earned back. The buyer panel's buy rate was **0 of 12**, so even the base ramp (120 paying members by month 12) is unproven.
- **Cash**: **$639** before it pays for itself on the base ramp; $982 at 25% volume. Small, because founder time is costed at $0.
- **Three ways to improve it** (tool what-ifs): (1) price per member-month $5.00 → $6.99 (monthly plan) lifts year-1 profit $1,783 → $3,017; (2) $69/yr ($5.75) gives $2,248, but the panel's "getting expensive" line is ~$39/yr, so this probably costs volume; (3) cutting the $30/month free-user AI estimate (cache cards, cap generations) moves break-even below 1 member-month a day.
- **Board's money conditions**: not met. No live Pro feature, two annual prices in code, no guarantee costed.
- **Not in these numbers**: founder pay (0), Apple's commission if Pro is ever sold in the iPhone app via in-app purchase (15–30% would cut contribution sharply; today checkout is Stripe on web), taxes, and any paid acquisition. Revenue is before sales tax. Have an accountant check structure and tax before money moves; this is not financial advice.

# Unit economics: GoDoggyDate (paid tier: Pro / Founding membership)

Every number below comes from the input file. Nothing is looked up or guessed.

## One paid member-month

| line | per paid member-month |
| --- | ---: |
| Price | $5.00 |
| Stripe fee (2.9% + $0.30 on a $59.99 annual plan, spread over 12 months) | -$0.17 |
| AI card generation per paid member (Gemini Flash) - estimate | -$0.10 |
| Firebase reads/storage per member - estimate | -$0.05 |
| **Contribution** (what each paid member-month leaves to pay the fixed costs) | **$4.68** (94%) |

## The margin that matters

Fixed costs: $93 a month (Apple Developer Program ($99/yr) $8, Web hosting (Vercel Pro) - estimate $20, Firebase Blaze base usage - estimate $25, AI usage by free users - estimate $30, Domain, email, misc SaaS - estimate $10, Founder pay (not stated; set to 0) $0).

- **Break-even: 1 paid member-months a day.** Below that you lose money every month.
- **Profit margin at your plan** (7 a day): **84%** of every sale, after every cost.

## Year 1, month by month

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

## What if

| scenario | margin at plan | break-even a day | year 1 profit |
| --- | ---: | ---: | ---: |
| Base plan | 84% | 1 | $1,783 |
| Price -10% | 83% | 1 | $1,473 |
| Volume -20% | 82% | 1 | $1,203 |
| Unit costs +15% | 83% | 1 | $1,753 |

No red flags in these numbers. They are only as good as the inputs: check every cost against a real quote.
