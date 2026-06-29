/**
 * Decision layer: turn raw inputs into the things a person actually wants to
 * know. What state is this bag in, should I brew or wait or freeze, how many
 * good cups are left, what does a good cup cost, and (for a shop) what is at
 * risk. All math lives here and in the curve/pricing modules; renderers only
 * read `CalcResult`.
 */

import type { RoastStyle, RoastProfile, StorageMultipliers } from "./profiles.js";
import {
  PROFILES,
  STORAGE_MULTIPLIERS,
  PRICING_DEFAULTS,
  DEFAULT_MIN_GOOD_SCORE,
  QUALITY_THRESHOLDS,
} from "./profiles.js";
import {
  freshnessScore,
  buyerValue,
  forwardMultiplier,
  sampleCurve,
  type CurvePoint,
} from "./freshness.js";
import {
  recommendedPrice,
  markdownSchedule,
  freshnessStateAt,
  type MarkdownBand,
  type FreshnessState,
} from "./pricing.js";
import { inventoryRisk, type InventoryRisk } from "./inventory.js";

/** Overrides exposed in the calculator's "advanced assumptions" drawer. */
export interface ProfileOverrides {
  startDay?: number;
  peakDay?: number;
  goodThroughDay?: number;
  ramp?: number;
  staleLambda?: number;
  openedMultiplier?: number;
  frozenMultiplier?: number;
}

/** Optional roaster/cafe inputs that turn on markdown + inventory output. */
export interface RoasterInputs {
  basePrice: number;
  bagsOnHand: number;
  bagsPerDay: number;
}

/** Everything the model needs to produce a full result. */
export interface CalcInputs {
  roastStyle: RoastStyle;
  /** Days off roast today. */
  ageDays: number;
  /** Whether the working bag is open (affects how fast it ages as you drink). */
  opened: boolean;
  bagGrams: number;
  priceUsd: number;
  doseGrams: number;
  cupsPerDay: number;
  freezerAvailable: boolean;
  minGoodScore?: number;
  overrides?: ProfileOverrides;
  roaster?: RoasterInputs;
}

export type Recommendation =
  | "wait"
  | "brew-now"
  | "drink-soon"
  | "freeze-part"
  | "buy-less"
  | "past-premium";

/** Cups in the bag sorted by the quality they will be drunk at. */
export interface CupBuckets {
  peak: number;
  good: number;
  declining: number;
  stale: number;
}

/** No-freeze vs freeze-half comparison of good cups recovered. */
export interface FreezeComparison {
  goodCupsNoFreeze: number;
  goodCupsFreezeHalf: number;
  gain: number;
  freezeGrams: number;
  helps: boolean;
}

export interface CalcResult {
  profileLabel: string;
  state: FreshnessState;
  recommendation: Recommendation;
  /** One-line recommendation headline. */
  headline: string;
  /** Short explanation tied to the numbers. */
  detail: string;

  freshnessToday: number;
  buyerValueScore: number;

  startDay: number;
  peakDay: number;
  goodThroughDay: number;
  todayDay: number;
  /** Projected days off roast when the last cup is drunk (calendar days). */
  finishDay: number;
  daysToFinish: number;

  cupsInBag: number;
  goodCups: number;
  costPerCup: number;
  costPerGoodCup: number;
  buckets: CupBuckets;
  freeze: FreezeComparison;

  /** Chart sampling, days off roast on x, freshness on y. */
  curve: CurvePoint[];
  domainDays: number;

  /** Suggested freshness-adjusted price for one bag (consumer-side reference). */
  suggestedPrice: number;

  /** Present only when roaster inputs are supplied. */
  roaster?: {
    schedule: MarkdownBand[];
    risk: InventoryRisk;
    suggestedPrice: number;
  };
}

/** Apply advanced overrides on top of the roast-style prior. */
export function resolveProfile(inputs: CalcInputs): RoastProfile {
  const base = PROFILES[inputs.roastStyle];
  const o = inputs.overrides ?? {};
  return {
    label: base.label,
    startDay: o.startDay ?? base.startDay,
    peakDay: o.peakDay ?? base.peakDay,
    goodThroughDay: o.goodThroughDay ?? base.goodThroughDay,
    ramp: o.ramp ?? base.ramp,
    staleLambda: o.staleLambda ?? base.staleLambda,
  };
}

function resolveMultipliers(inputs: CalcInputs): StorageMultipliers {
  const o = inputs.overrides ?? {};
  return {
    opened: o.openedMultiplier ?? STORAGE_MULTIPLIERS.opened,
    frozen: o.frozenMultiplier ?? STORAGE_MULTIPLIERS.frozen,
  };
}

/** Count cups that will be drunk at or above the good-cup threshold. */
function countGoodCups(
  startAge: number,
  nCups: number,
  cupsPerDay: number,
  fwdMult: number,
  p: RoastProfile,
  minGood: number,
): number {
  let good = 0;
  for (let i = 0; i < nCups; i++) {
    const age = startAge + (i / cupsPerDay) * fwdMult;
    if (freshnessScore(age, p) >= minGood) good++;
  }
  return good;
}

function bucketCups(
  startAge: number,
  nCups: number,
  cupsPerDay: number,
  fwdMult: number,
  p: RoastProfile,
): CupBuckets {
  const b: CupBuckets = { peak: 0, good: 0, declining: 0, stale: 0 };
  for (let i = 0; i < nCups; i++) {
    const score = freshnessScore(startAge + (i / cupsPerDay) * fwdMult, p);
    if (score >= QUALITY_THRESHOLDS.peak) b.peak++;
    else if (score >= QUALITY_THRESHOLDS.good) b.good++;
    else if (score >= QUALITY_THRESHOLDS.declining) b.declining++;
    else b.stale++;
  }
  return b;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/**
 * Run the full model. Pure: same inputs always give the same result, no DOM,
 * no clock. The caller supplies `ageDays`, so date math stays outside the
 * engine.
 */
export function computeResult(inputs: CalcInputs): CalcResult {
  const p = resolveProfile(inputs);
  const mult = resolveMultipliers(inputs);
  const minGood = inputs.minGoodScore ?? DEFAULT_MIN_GOOD_SCORE;
  const fwd = forwardMultiplier(inputs.opened ? "opened" : "sealed", mult);

  const cupsInBag = Math.max(0, inputs.bagGrams / inputs.doseGrams);
  const wholeCups = Math.floor(cupsInBag);
  const cupsPerDay = Math.max(0.01, inputs.cupsPerDay);
  const daysToFinish = cupsInBag / cupsPerDay;
  const finishAge = inputs.ageDays + daysToFinish * fwd;

  const freshnessToday = freshnessScore(inputs.ageDays, p);
  const buyerValueScore = buyerValue(inputs.ageDays, p, daysToFinish, fwd);

  const buckets = bucketCups(inputs.ageDays, wholeCups, cupsPerDay, fwd, p);
  const goodCups = countGoodCups(
    inputs.ageDays,
    wholeCups,
    cupsPerDay,
    fwd,
    p,
    minGood,
  );
  const costPerCup = cupsInBag > 0 ? inputs.priceUsd / cupsInBag : 0;
  const costPerGoodCup =
    goodCups > 0 ? inputs.priceUsd / goodCups : Number.POSITIVE_INFINITY;

  // Freeze half now vs drink it all through.
  const firstHalf = Math.floor(wholeCups / 2);
  const secondHalf = wholeCups - firstHalf;
  const goodFirst = countGoodCups(
    inputs.ageDays,
    firstHalf,
    cupsPerDay,
    fwd,
    p,
    minGood,
  );
  const daysFrozen = firstHalf / cupsPerDay;
  const frozenAgeAtThaw = inputs.ageDays + daysFrozen * mult.frozen;
  const goodSecond = countGoodCups(
    frozenAgeAtThaw,
    secondHalf,
    cupsPerDay,
    fwd,
    p,
    minGood,
  );
  const goodFreezeHalf = goodFirst + goodSecond;
  const freeze: FreezeComparison = {
    goodCupsNoFreeze: goodCups,
    goodCupsFreezeHalf: goodFreezeHalf,
    gain: goodFreezeHalf - goodCups,
    freezeGrams: Math.round(secondHalf * inputs.doseGrams),
    helps: goodFreezeHalf - goodCups >= 1,
  };

  const state = freshnessStateAt(inputs.ageDays, p);
  const { recommendation, headline, detail } = decide(
    inputs,
    p,
    finishAge,
    buyerValueScore,
    freeze,
  );

  const domainDays = Math.max(
    Math.round(p.goodThroughDay * 1.6),
    Math.ceil(finishAge) + 5,
  );
  const curve = sampleCurve(p, domainDays, 1);

  const result: CalcResult = {
    profileLabel: p.label,
    state,
    recommendation,
    headline,
    detail,
    freshnessToday: round2(freshnessToday),
    buyerValueScore: round2(buyerValueScore),
    startDay: p.startDay,
    peakDay: p.peakDay,
    goodThroughDay: p.goodThroughDay,
    todayDay: inputs.ageDays,
    finishDay: round2(finishAge),
    daysToFinish: round2(daysToFinish),
    cupsInBag: round2(cupsInBag),
    goodCups,
    costPerCup: round2(costPerCup),
    costPerGoodCup: Number.isFinite(costPerGoodCup)
      ? round2(costPerGoodCup)
      : Number.POSITIVE_INFINITY,
    buckets,
    freeze,
    curve,
    domainDays,
    suggestedPrice: recommendedPrice(
      inputs.priceUsd,
      buyerValueScore,
      PRICING_DEFAULTS,
    ),
  };

  if (inputs.roaster) {
    const r = inputs.roaster;
    result.roaster = {
      schedule: markdownSchedule(r.basePrice, p),
      risk: inventoryRisk(
        { bagsOnHand: r.bagsOnHand, ageDays: inputs.ageDays, bagsPerDay: r.bagsPerDay },
        p,
      ),
      suggestedPrice: recommendedPrice(r.basePrice, buyerValueScore, PRICING_DEFAULTS),
    };
  }

  return result;
}

function decide(
  inputs: CalcInputs,
  p: RoastProfile,
  finishAge: number,
  buyerValueScore: number,
  freeze: FreezeComparison,
): { recommendation: Recommendation; headline: string; detail: string } {
  const age = inputs.ageDays;
  if (age < p.startDay) {
    return {
      recommendation: "wait",
      headline: "Wait before opening",
      detail: `At ${age} days off roast this ${p.label.toLowerCase()} is likely still resting. Give it until about day ${p.startDay}.`,
    };
  }
  if (age <= p.goodThroughDay && finishAge <= p.goodThroughDay) {
    return {
      recommendation: "brew-now",
      headline: "Brew now",
      detail: `This is inside the good window (about day ${p.startDay} to ${p.goodThroughDay}) and you will finish it before it fades.`,
    };
  }
  if (age <= p.goodThroughDay && finishAge > p.goodThroughDay) {
    if (inputs.freezerAvailable && freeze.helps) {
      return {
        recommendation: "freeze-part",
        headline: "Freeze part of the bag",
        detail: `You will not finish this before it slips past peak. Freezing about ${freeze.freezeGrams} g now recovers roughly ${freeze.gain} more good cups.`,
      };
    }
    return {
      recommendation: "buy-less",
      headline: "Buy a smaller bag next time",
      detail: `At ${inputs.cupsPerDay} cup(s) a day you will not finish this bag before quality declines. A smaller bag would land more cups in the good window.`,
    };
  }
  if (buyerValueScore >= 0.7) {
    return {
      recommendation: "drink-soon",
      headline: "Drink soon",
      detail: `This is past the center of its window but still drinking well. Use it over the next several days rather than holding it.`,
    };
  }
  return {
    recommendation: "past-premium",
    headline: "Past the premium window",
    detail: `This is well past peak for a ${p.label.toLowerCase()}. It is fine for batch brew or cold brew, but do not expect peak clarity.`,
  };
}
