/**
 * coffee-freshness-model: a transparent, heuristic model of when roasted
 * specialty coffee is worth brewing, freezing, or marking down.
 *
 * The priors are reasonable defaults, not measured constants. Outputs are
 * starting hypotheses to calibrate against real tasting, not verdicts. See
 * MODEL.md for the math and assumptions.
 */

export * from "./profiles.js";
export * from "./freshness.js";
export * from "./pricing.js";
export * from "./inventory.js";
export * from "./recommend.js";

import type { CalcInputs } from "./recommend.js";

/** Sensible starting inputs: a medium roast two weeks off roast. */
export const DEFAULT_INPUTS: CalcInputs = {
  roastStyle: "light",
  ageDays: 14,
  opened: false,
  bagGrams: 250,
  priceUsd: 22,
  doseGrams: 16,
  cupsPerDay: 1,
  freezerAvailable: true,
};
