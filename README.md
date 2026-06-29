# coffee-freshness-model

A small, transparent model of when roasted specialty coffee is worth brewing,
freezing, or marking down. It treats a bag of coffee as a perishable asset with
a hump-shaped quality curve: too young, then resting, then a peak window, then
staling. Light and Nordic roasts can keep improving for weeks; dark roasts fade
in days.

The model powers the [BeanBench freshness calculator](https://beanbench.coffee/tools/coffee-freshness-calculator/).
The math and assumptions are written up in [MODEL.md](./MODEL.md).

> **These priors are heuristic, and should be read as rough defaults.** They come
> from the SCA staling review and BeanBench's resting guide, calibrated by
> judgment rather than measured in a lab. Treat every output as a starting
> hypothesis to confirm by tasting. The priors are coarse, so the package avoids
> reporting precision it cannot back up.

## Install

```bash
npm install @beanbench/coffee-freshness
```

## Use

```ts
import { computeResult, DEFAULT_INPUTS } from "@beanbench/coffee-freshness";

const result = computeResult({
  ...DEFAULT_INPUTS,
  roastStyle: "nordic",
  ageDays: 31,
  bagGrams: 250,
  priceUsd: 28,
  doseGrams: 16,
  cupsPerDay: 1,
  freezerAvailable: true,
});

console.log(result.headline);     // e.g. "Freeze part of the bag"
console.log(result.goodCups, "good cups");
console.log("$" + result.costPerGoodCup, "per good cup");
```

Add roaster inputs to get a markdown schedule and inventory risk:

```ts
const shop = computeResult({
  ...DEFAULT_INPUTS,
  roastStyle: "light",
  ageDays: 30,
  roaster: { basePrice: 22, bagsOnHand: 24, bagsPerDay: 2 },
});

console.log(shop.roaster?.risk.atRiskBags, "bags at risk");
console.table(shop.roaster?.schedule);
```

## API

- `computeResult(inputs)` returns the full `CalcResult`: state, recommendation,
  freshness today, buyer value, cups by quality bucket, cost per good cup, a
  freeze comparison, the sampled freshness curve for charting, and an optional
  roaster block.
- Lower-level functions are exported too: `restingScore`, `stalingScore`,
  `freshnessScore`, `buyerValue`, `effectiveAge`, `sampleCurve`,
  `qualityMultiplier`, `recommendedPrice`, `markdownSchedule`, `inventoryRisk`.
- `PROFILES` holds the roast-style priors; `PROFILES_VERSION` tracks changes.

The engine is pure and dependency-free. It takes `ageDays` as an input, so all
date and clock logic stays in the caller.

## Develop

```bash
npm install
npm test          # vitest
npm run build     # tsc to dist/
```

## License

MIT
