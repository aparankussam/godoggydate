# Pricing

## Read this first: the panel curve is not usable as-is

`pricing-curve.md` (PMC $5.05, OPP $10.30, IPP $14.95, PME $38.95) mixes units: 4 buyers answered per month, 6 answered for the one-time $39, 2 said they never pay. Split by hand from `panel/answers/`:

| group | buyers | too cheap | a bargain | getting expensive | too expensive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Per month (P001, P005, P011, P012) | 4 | $1.50 | $3 | **$7.50** | $13.50 |
| One-time / lifetime (P003, P006–P010) | 6 | $6.50 | $17 | **$39.50** | $69.50 |
| Never pay (P002, P004) | 2 | $0 | $0 | $1 | $3 |

(medians). Twelve simulated buyers, zero of whom bought: this tells you where resistance starts, not what anyone will pay.

## What competitors charge (from `competitors.md`)

Matching and community: low $0, median $0, high $20/mo (Sniffspot Bronze, which bundles yard credits). Every direct rival except Sniffspot is free. Sniffspot's own reviews are dominated by paywall anger (24 of 29 low-star reviews in the sample).

## What the business needs (CFO tool, `numbers.json`)

Fixed costs are about $93/month (estimates), so break-even is 1–2 paid member-months a day at any candidate price:

| price per member-month | plan it maps to | contribution | year-1 profit (base ramp) |
| ---: | --- | ---: | ---: |
| $3.25 | $39/yr | $2.93 | $698 |
| $5.00 | $59.99/yr | $4.68 | $1,783 |
| $5.75 | $69/yr | $5.43 | $2,248 |
| $6.99 | $6.99/mo | $6.67 | $3,017 |

Price is not the constraint: costs are tiny. The ramp (how many people pay at all) is. At 25% of the base ramp, year 1 loses $393.

## 1. The price

**Keep matching, chat and Pack Day free forever** (category norm; Sniffspot shows what a paywall on access does). Charge only for Pro, and only once one Pro feature is live.

**Pro: $4.99/month or $39/year.** $4.99 sits between "a bargain" ($3) and "getting expensive" ($7.50) for the monthly group; $39/yr sits at the one-time group's "getting expensive" line, so it must be sold as a year, not lifetime. Margin at $3.25/member-month (annual) is still 90%.

**Fix now:** the ladder says $69/yr after member #1000 (`shared/founding.ts:81`) while Pro is coded at $59.99/yr (`shared/pro.ts:26`). Pick one. Recommendation: $39/yr and $4.99/mo for everyone until there is evidence people pay more; drop the $69 rung until then.

## 2. The ladder

- **Free**: Dogtype, cards, matching, chat, Pack Day. The reason to join.
- **Pro ($4.99/mo, $39/yr)**: the first live feature (daily Pet Twin card is the cheapest to ship and already promised), then stage alerts and Year in Dog. Reason to step up: something new about your dog every day.
- **Founding Member**: keep the first 50 free-for-life (it buys density, not revenue). Stop selling $39 *lifetime* until Pro has a live feature; 5 of 12 buyers passed on "trust" with words like "it feels like a donation".

## 3. The opening offer

Founding badge + first year of Pro at $29 for the first 100 paid members in the launch city, ending 30 days after the first Pack Day. The badge number is the real scarcity (already coded); no countdown.

## 4. What to test with real buyers

Two annual prices, $29 and $39, on the Pro checkout, split by user id, only after Pet Twin Daily is live. Success line: 3% of weekly active profiles start a trial within 14 days.

## 5. The panel's price objections, verbatim

- "Founding Member and Pro are for features that don't exist yet, so it feels like a donation." (P001)
- "I wouldn't pay $39 for lifetime on a brand-new app when none of the Pro features are live yet. If it shuts down, my money is gone." (P003)
- "I delete apps that start asking for money." (P002)
