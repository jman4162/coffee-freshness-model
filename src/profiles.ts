/**
 * Roast-style priors and pricing defaults.
 *
 * These numbers are heuristic starting points, not measured constants. They are
 * informed by the SCA staling literature review and BeanBench's coffee-resting
 * guide, but the real curve for a given bean depends on density, process, and
 * packaging. Treat every output built on these as a hypothesis to calibrate
 * against your own tasting, not a verdict. See MODEL.md.
 */

/** Coarse roast buckets the model carries priors for. */
export type RoastStyle = "dark" | "medium" | "light" | "nordic" | "espresso";

/** How a bag is being held, which sets how fast its effective age advances. */
export type StorageMode = "sealed" | "opened" | "frozen";

/** Shape of one roast-style prior. All day fields are days off roast. */
export interface RoastProfile {
  /** Human label for UI. */
  label: string;
  /** Day the coffee starts drinking well (resting curve midpoint region). */
  startDay: number;
  /** Expected peak day. Staling begins to bite after this. */
  peakDay: number;
  /** Last day still inside the premium drinking window. */
  goodThroughDay: number;
  /** How gradually the resting curve opens up (larger = slower rise). */
  ramp: number;
  /** Staling decay rate per day past peak (larger = fades faster). */
  staleLambda: number;
}

/**
 * Bump this when any prior below changes so a recalibration is a clean
 * before/after rather than a silent edit.
 */
export const PROFILES_VERSION = "0.1.0";

export const PROFILES: Record<RoastStyle, RoastProfile> = {
  dark: {
    label: "Dark / oily roast",
    startDay: 1,
    peakDay: 5,
    goodThroughDay: 14,
    ramp: 1.5,
    staleLambda: 0.08,
  },
  medium: {
    label: "Medium specialty",
    startDay: 5,
    peakDay: 14,
    goodThroughDay: 28,
    ramp: 3,
    staleLambda: 0.04,
  },
  light: {
    label: "Light filter",
    startDay: 10,
    peakDay: 24,
    goodThroughDay: 42,
    ramp: 5,
    staleLambda: 0.025,
  },
  nordic: {
    label: "Nordic / ultra-light / dense",
    startDay: 21,
    peakDay: 42,
    goodThroughDay: 63,
    ramp: 7,
    staleLambda: 0.018,
  },
  espresso: {
    label: "Espresso",
    startDay: 14,
    peakDay: 28,
    goodThroughDay: 45,
    ramp: 6,
    staleLambda: 0.03,
  },
};

/**
 * Effective-age multipliers by storage mode. Sealed room temperature is the
 * reference clock (1.0). An opened bag ages faster because oxygen gets in; a
 * sealed frozen portion ages much slower. These are tunable assumptions, not
 * universal constants.
 */
export interface StorageMultipliers {
  /** Multiplier for an opened bag at room temperature. */
  opened: number;
  /** Multiplier for a sealed, frozen portion. */
  frozen: number;
}

export const STORAGE_MULTIPLIERS: StorageMultipliers = {
  opened: 2.0,
  frozen: 0.05,
};

/** Bounded-multiplier pricing knobs for quality-adjusted price. */
export interface PricingDefaults {
  /** Sensitivity of price to the gap between buyer value and target. */
  alpha: number;
  /** Buyer-value level treated as "full price deserved". */
  target: number;
  /** Lowest fraction of base price the model will recommend. */
  floor: number;
  /** Highest fraction of base price the model will recommend. */
  ceiling: number;
}

export const PRICING_DEFAULTS: PricingDefaults = {
  alpha: 0.25,
  target: 0.85,
  floor: 0.65,
  ceiling: 1.15,
};

/** Freshness-score cutoffs that sort cups into quality buckets. */
export const QUALITY_THRESHOLDS = {
  peak: 0.85,
  good: 0.7,
  declining: 0.5,
} as const;

/** Default freshness score at or above which a cup counts as "good". */
export const DEFAULT_MIN_GOOD_SCORE = QUALITY_THRESHOLDS.good;
