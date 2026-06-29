/**
 * Freshness-adjusted markdown pricing.
 *
 * This is deliberately not "surge pricing". It maps where a bag sits on its
 * freshness curve to a transparent price band a shop can show a customer
 * ("Best after July 10", "Drink soon"), bounded so the model never produces
 * erratic prices. The logic follows finite-horizon perishable-inventory
 * pricing (Gallego and van Ryzin 1994); the empirical case that markdowns cut
 * perishable waste is Sanders (2024). See MODEL.md.
 */

import type { RoastProfile, PricingDefaults } from "./profiles.js";
import { PRICING_DEFAULTS } from "./profiles.js";
import { freshnessScore } from "./freshness.js";

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

/**
 * Bounded quality multiplier on base price. A bag at the target buyer value
 * sells at full price; below target it is marked down, above it can carry a
 * small premium, both clamped to keep prices sane.
 */
export function qualityMultiplier(
  buyerValueScore: number,
  defaults: PricingDefaults = PRICING_DEFAULTS,
): number {
  const raw = 1 + defaults.alpha * (buyerValueScore - defaults.target);
  return clamp(raw, defaults.floor, defaults.ceiling);
}

/** Recommended price = base price times the bounded quality multiplier. */
export function recommendedPrice(
  basePrice: number,
  buyerValueScore: number,
  defaults: PricingDefaults = PRICING_DEFAULTS,
): number {
  return roundCents(basePrice * qualityMultiplier(buyerValueScore, defaults));
}

function roundCents(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Lifecycle state used for both consumer guidance and retail labels. */
export type FreshnessState =
  | "too-young"
  | "peak"
  | "late-peak"
  | "past-premium"
  | "stale";

/** A single row in a retail markdown schedule. */
export interface MarkdownBand {
  state: FreshnessState;
  /** Inclusive start day of this band (days off roast). */
  fromDay: number;
  /** Exclusive end day, or null for "and after". */
  toDay: number | null;
  /** Customer-facing label. */
  label: string;
  /** Fraction of base price for this band (1 = full price). */
  priceMultiplier: number;
  /** Base price times the multiplier, rounded to cents. */
  price: number;
}

/**
 * Classify a single effective age into a lifecycle state against a profile.
 */
export function freshnessStateAt(age: number, p: RoastProfile): FreshnessState {
  if (age < p.startDay) return "too-young";
  if (age <= p.peakDay) return "peak";
  if (age <= p.goodThroughDay) return "late-peak";
  const score = freshnessScore(age, p);
  if (score >= 0.5) return "past-premium";
  return "stale";
}

/**
 * Build a retail markdown schedule for a profile: the day ranges, customer
 * labels, and price multipliers a shop can post. Multipliers are conservative
 * defaults a roaster can tune; the goal is a trust-preserving, legible policy,
 * not last-dollar optimization.
 */
export function markdownSchedule(
  basePrice: number,
  p: RoastProfile,
): MarkdownBand[] {
  const staleStart = Math.round(p.goodThroughDay * 1.4);
  const rows: Omit<MarkdownBand, "price">[] = [
    {
      state: "too-young",
      fromDay: 0,
      toDay: p.startDay,
      label: `Resting, best after day ${p.startDay}`,
      priceMultiplier: 1,
    },
    {
      state: "peak",
      fromDay: p.startDay,
      toDay: p.peakDay + 1,
      label: "Peak drinking window",
      priceMultiplier: 1,
    },
    {
      state: "late-peak",
      fromDay: p.peakDay + 1,
      toDay: p.goodThroughDay + 1,
      label: "Drink soon",
      priceMultiplier: 0.9,
    },
    {
      state: "past-premium",
      fromDay: p.goodThroughDay + 1,
      toDay: staleStart,
      label: "Best for batch brew or cold brew",
      priceMultiplier: 0.7,
    },
    {
      state: "stale",
      fromDay: staleStart,
      toDay: null,
      label: "Not premium retail; sample, staff, or donate",
      priceMultiplier: 0,
    },
  ];
  return rows.map((b) => ({
    ...b,
    price: roundCents(basePrice * b.priceMultiplier),
  }));
}
