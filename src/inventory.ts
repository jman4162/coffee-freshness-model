/**
 * Retail inventory risk: how much of a lot is likely to miss its premium
 * window at the current sell-through rate. This is the newsvendor side of the
 * problem (roast or stock too much and you carry stale bags; too little and
 * you stock out of profitable demand). It answers one question for a shop:
 * how many bags should I discount, freeze, or move to the brew bar now.
 */

import type { RoastProfile } from "./profiles.js";

export interface InventoryInputs {
  /** Current bags of this lot on hand. */
  bagsOnHand: number;
  /** Current age of the lot in days off roast. */
  ageDays: number;
  /** Expected bags sold per day at full price. */
  bagsPerDay: number;
}

export interface InventoryRisk {
  /** Days of premium window left before goodThroughDay. */
  daysToWindowEnd: number;
  /** Bags expected to sell at full price before the window closes. */
  expectedSellThrough: number;
  /** Bags expected to still be on hand when the window closes. */
  atRiskBags: number;
  /** Fraction of current stock that is at risk, in [0, 1]. */
  atRiskFraction: number;
}

/**
 * Project sell-through against the remaining premium window. At-risk bags are
 * the stock that demand will not clear before `goodThroughDay`; those are the
 * candidates for markdown, freezing, or brew-bar use.
 */
export function inventoryRisk(
  inputs: InventoryInputs,
  p: RoastProfile,
): InventoryRisk {
  const daysToWindowEnd = Math.max(0, p.goodThroughDay - inputs.ageDays);
  const expectedSellThrough = Math.min(
    inputs.bagsOnHand,
    inputs.bagsPerDay * daysToWindowEnd,
  );
  const atRiskBags = Math.max(0, inputs.bagsOnHand - expectedSellThrough);
  const atRiskFraction =
    inputs.bagsOnHand > 0 ? atRiskBags / inputs.bagsOnHand : 0;
  return {
    daysToWindowEnd,
    expectedSellThrough: round1(expectedSellThrough),
    atRiskBags: round1(atRiskBags),
    atRiskFraction: round2(atRiskFraction),
  };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
