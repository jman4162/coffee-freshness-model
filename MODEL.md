# The model

The canonical specification of the model lives here. The blog posts and the web
calculator link to it rather than restating the math.

## What it represents

Roasted coffee does not simply decline from the roast date. It usually improves
during a resting period, reaches a peak, and then loses aroma and sweetness.
The model treats drinkability as the product of two curves: a resting score
that rises after roast, and a staling score that falls after the peak.

All ages below are **effective age** in days, not raw calendar age. Storage
changes how fast effective age advances (see "Storage").

## Curves

Resting score, a logistic rise toward 1:

```
R(a) = 1 / (1 + exp(-(a - startDay) / ramp))
```

Staling score, flat until the peak then exponential decay:

```
S(a) = exp(-staleLambda * max(a - peakDay, 0))
```

Drink-now quality is their product:

```
Q(a) = R(a) * S(a)
```

`Q` is hump shaped: low when too young, rising through the rest period, near 1
at peak, then declining. It is the quality of a single cup brewed today at
effective age `a`.

## Buyer value

A bag is consumed over many days, so a purchase or pricing decision should use
the average quality across the days the buyer will own and brew it, not just
today's value. With effective age advancing by a forward multiplier `m` per
calendar day:

```
V(a, N) = (1 / (N + 1)) * sum over d in 0..N of Q(a + d * m)
```

`N` is the number of days to finish the bag. Using `V` instead of `Q` keeps the
model from unfairly discounting a slightly-too-fresh bag that will peak while
the customer still owns it.

## Storage

Sealed storage at room temperature is the reference clock (multiplier 1.0). An
opened bag ages faster because oxygen gets in. A sealed frozen portion ages much
slower. Effective age from a storage history is:

```
a_eff = sealedDays + openedMult * openedDays + frozenMult * frozenDays
```

Defaults: `openedMult = 2.0`, `frozenMult = 0.05`. Both are tunable
assumptions rather than measured constants. Best practice is to rest first, then freeze
airtight in small portions, so the model does not assume useful degassing
happens in the freezer.

## Roast-style priors

Each roast style carries a prior, drawn from the SCA staling literature review
and BeanBench's resting guide and calibrated by judgment rather than
measurement. The set is versioned by `PROFILES_VERSION` so a future
recalibration is a clean before-and-after.

| Style | startDay | peakDay | goodThroughDay | ramp | staleLambda |
| --- | --- | --- | --- | --- | --- |
| Dark / oily | 1 | 5 | 14 | 1.5 | 0.080 |
| Medium specialty | 5 | 14 | 28 | 3 | 0.040 |
| Light filter | 10 | 24 | 42 | 5 | 0.025 |
| Nordic / ultra-light | 21 | 42 | 63 | 7 | 0.018 |
| Espresso | 14 | 28 | 45 | 6 | 0.030 |

## Cups by quality

Each whole cup in the bag is scored at the effective age it will be drunk,
`a + (i / cupsPerDay) * m` for cup `i`. Cups are sorted into buckets by `Q`:
peak at `Q >= 0.85`, good at `Q >= 0.70`, declining at `Q >= 0.50`, otherwise
stale. A cup counts as "good" at or above a configurable threshold
(`0.70` by default). Cost per good cup is bag price divided by good cups, which
is a better value signal than price per bag when a slow drinker lets a large bag
fade.

## Freeze decision

The freeze comparison counts good cups two ways: drinking the whole bag through
at the working rate, versus drinking the first half now and freezing the second
half (which holds its effective age nearly constant until thawed). When freezing
recovers at least one good cup, the model recommends it and reports the grams to
freeze. The comparison puts a number on the option value of a freezer, while
staying honest that freezing only slows staling.

## Pricing

The retail side is a freshness-adjusted markdown, not surge pricing. It follows
finite-stock, finite-horizon perishable-inventory pricing (Gallego and van
Ryzin 1994). The bounded quality multiplier on base price is:

```
M = clamp(1 + alpha * (V - target), floor, ceiling)
```

Defaults: `alpha = 0.25`, `target = 0.85`, `floor = 0.65`, `ceiling = 1.15`. The
clamp keeps the model from producing erratic prices, which matters more for a
premium brand than squeezing the last dollar from stale stock. The markdown
schedule maps lifecycle state to a posted label and price: full price while
resting and at peak, a small "drink soon" discount in late peak, a larger
discount for batch-brew use past the premium window, and removal from premium
retail after that.

The empirical case that transparent markdowns reduce perishable waste comes from
Sanders (2024), who found dynamic pricing cut waste in a grocery bread category
by about 21 percent.

## Inventory risk

For a lot of `bagsOnHand` selling at `bagsPerDay`, the model projects how many
bags clear before `goodThroughDay` and flags the rest as at risk. At-risk bags
are the candidates for markdown, freezing, or brew-bar use before they miss the
premium window. This is the newsvendor tradeoff: hold too much and you carry
stale stock, too little and you stock out of profitable demand.

## What the model does not know

It does not know a given bean's chemistry, your water, your grinder, or your
palate. The priors are coarse buckets. The right use is to take the output as a
hypothesis and confirm it by tasting. Over time, logged tasting outcomes can fit
per-roaster or per-bean curves that beat these defaults.

## References

- SCA, "What is the Shelf Life of Roasted Coffee? A Literature Review on Coffee
  Staling."
- Uman et al., "The effect of bean origin and temperature on grinding roasted
  coffee," Scientific Reports 6:24483 (2016).
- Gallego and van Ryzin, "Optimal Dynamic Pricing of Inventories with Stochastic
  Demand over Finite Horizons," Management Science 40(8):999-1020 (1994).
- Sanders, "Dynamic Pricing and Organic Waste Bans: A Study of Grocery
  Retailers' Incentives to Reduce Food Waste," Marketing Science 43(2) (2024).
