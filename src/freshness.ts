/**
 * Core freshness curves: resting benefit times staling cost.
 *
 * The model treats roasted coffee as two competing processes. Resting raises
 * drinkability after roast as CO2 escapes and extraction evens out. Staling
 * lowers it as aromatics oxidize and fade. Their product is a hump-shaped
 * quality curve. See MODEL.md for the derivation.
 */

import type { RoastProfile, StorageMultipliers } from "./profiles.js";
import { STORAGE_MULTIPLIERS } from "./profiles.js";

/**
 * Resting score in [0, 1): a logistic rise that approaches 1 as the coffee
 * opens up. `startDay` is the midpoint, `ramp` sets how gradual the rise is.
 */
export function restingScore(age: number, p: RoastProfile): number {
  return 1 / (1 + Math.exp(-(age - p.startDay) / p.ramp));
}

/**
 * Staling score in (0, 1]: flat at 1 until the peak day, then exponential
 * decay at `staleLambda` per day. Coffee does not stale meaningfully before
 * its peak, so the penalty only applies to days past it.
 */
export function stalingScore(age: number, p: RoastProfile): number {
  const lateDays = Math.max(age - p.peakDay, 0);
  return Math.exp(-p.staleLambda * lateDays);
}

/** Combined drink-now quality at a given effective age, in [0, 1). */
export function freshnessScore(age: number, p: RoastProfile): number {
  return restingScore(age, p) * stalingScore(age, p);
}

/** Days a bag has spent in each storage state since roast. */
export interface AgeBreakdown {
  /** Days sealed at room temperature. */
  sealedDays: number;
  /** Days opened at room temperature. */
  openDays: number;
  /** Days sealed and frozen. */
  frozenDays: number;
}

/**
 * Effective age in days: sealed time runs the clock at 1x, opened time runs
 * faster, frozen time runs much slower. This is the age fed to the freshness
 * curves, not raw calendar age.
 */
export function effectiveAge(
  parts: AgeBreakdown,
  mult: StorageMultipliers = STORAGE_MULTIPLIERS,
): number {
  return (
    parts.sealedDays +
    mult.opened * parts.openDays +
    mult.frozen * parts.frozenDays
  );
}

/**
 * Forward effective-age multiplier for a bag being consumed under a given
 * storage mode. Sealed is the reference; a working (opened) bag ages faster;
 * a frozen portion barely ages.
 */
export function forwardMultiplier(
  storage: "sealed" | "opened" | "frozen",
  mult: StorageMultipliers = STORAGE_MULTIPLIERS,
): number {
  if (storage === "opened") return mult.opened;
  if (storage === "frozen") return mult.frozen;
  return 1;
}

/**
 * Buyer value: the average drink-now quality across the days the buyer will
 * actually own and brew the bag, with effective age advancing by `fwdMult`
 * each calendar day. This is what should drive a purchase or pricing decision,
 * because a bag is consumed over time, not in one cup.
 */
export function buyerValue(
  currentAge: number,
  p: RoastProfile,
  consumptionDays: number,
  fwdMult = 1,
): number {
  const n = Math.max(0, Math.floor(consumptionDays));
  let total = 0;
  for (let d = 0; d <= n; d++) {
    total += freshnessScore(currentAge + d * fwdMult, p);
  }
  return total / (n + 1);
}

/** One sampled point on the freshness curve, for charting. */
export interface CurvePoint {
  day: number;
  resting: number;
  staling: number;
  fresh: number;
}

/**
 * Sample the freshness curve from day 0 to `maxDay` at `step`-day spacing.
 * Pure data for a renderer to draw; carries no DOM dependency.
 */
export function sampleCurve(
  p: RoastProfile,
  maxDay: number,
  step = 1,
): CurvePoint[] {
  const points: CurvePoint[] = [];
  for (let day = 0; day <= maxDay; day += step) {
    points.push({
      day,
      resting: restingScore(day, p),
      staling: stalingScore(day, p),
      fresh: freshnessScore(day, p),
    });
  }
  return points;
}
