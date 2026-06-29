import { describe, it, expect } from "vitest";
import {
  PROFILES,
  PROFILES_VERSION,
  restingScore,
  stalingScore,
  freshnessScore,
  effectiveAge,
  buyerValue,
  qualityMultiplier,
  recommendedPrice,
  markdownSchedule,
  freshnessStateAt,
  inventoryRisk,
  computeResult,
  DEFAULT_INPUTS,
  type CalcInputs,
} from "../src/index.js";

const medium = PROFILES.medium;
const nordic = PROFILES.nordic;

describe("resting score", () => {
  it("rises monotonically with age", () => {
    let prev = -1;
    for (let a = 0; a <= 40; a += 2) {
      const r = restingScore(a, medium);
      expect(r).toBeGreaterThan(prev);
      prev = r;
    }
  });
  it("is ~0.5 at startDay", () => {
    expect(restingScore(medium.startDay, medium)).toBeCloseTo(0.5, 5);
  });
});

describe("staling score", () => {
  it("is 1 at or before peak", () => {
    expect(stalingScore(0, medium)).toBe(1);
    expect(stalingScore(medium.peakDay, medium)).toBe(1);
  });
  it("decays after peak", () => {
    expect(stalingScore(medium.peakDay + 20, medium)).toBeLessThan(1);
    expect(stalingScore(medium.peakDay + 40, medium)).toBeLessThan(
      stalingScore(medium.peakDay + 20, medium),
    );
  });
});

describe("freshness curve", () => {
  it("is hump shaped: peak beats too-young and stale", () => {
    const young = freshnessScore(1, medium);
    const atPeak = freshnessScore(medium.peakDay, medium);
    const old = freshnessScore(medium.goodThroughDay + 40, medium);
    expect(atPeak).toBeGreaterThan(young);
    expect(atPeak).toBeGreaterThan(old);
  });
  it("stays high deep into a nordic age where medium has faded", () => {
    const day40 = 40;
    expect(freshnessScore(day40, nordic)).toBeGreaterThan(
      freshnessScore(day40, medium),
    );
  });
});

describe("effective age clock", () => {
  it("counts opened time faster and frozen time slower", () => {
    const a = effectiveAge({ sealedDays: 10, openDays: 5, frozenDays: 20 });
    // 10 + 2*5 + 0.05*20 = 21
    expect(a).toBeCloseTo(21, 5);
  });
});

describe("buyer value", () => {
  it("averages quality over the consumption window", () => {
    const v = buyerValue(medium.peakDay, medium, 0, 1);
    expect(v).toBeCloseTo(freshnessScore(medium.peakDay, medium), 5);
  });
  it("is between the endpoints' freshness for a forward window", () => {
    const start = medium.startDay;
    const v = buyerValue(start, medium, 10, 1);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThanOrEqual(1);
  });
});

describe("pricing", () => {
  it("clamps the quality multiplier to the band", () => {
    expect(qualityMultiplier(0)).toBeGreaterThanOrEqual(0.65);
    expect(qualityMultiplier(1)).toBeLessThanOrEqual(1.15);
  });
  it("marks down a low-value bag and never below the floor", () => {
    const base = 24;
    const low = recommendedPrice(base, 0.2);
    expect(low).toBeLessThan(base);
    expect(low).toBeGreaterThanOrEqual(base * 0.65 - 0.01);
  });
  it("builds an ordered markdown schedule with a free salvage tier", () => {
    const bands = markdownSchedule(24, medium);
    expect(bands.map((b) => b.state)).toEqual([
      "too-young",
      "peak",
      "late-peak",
      "past-premium",
      "stale",
    ]);
    expect(bands[1].price).toBe(24);
    expect(bands[4].price).toBe(0);
  });
});

describe("freshness state", () => {
  it("classifies boundaries", () => {
    expect(freshnessStateAt(medium.startDay - 1, medium)).toBe("too-young");
    expect(freshnessStateAt(medium.peakDay, medium)).toBe("peak");
    expect(freshnessStateAt(medium.goodThroughDay, medium)).toBe("late-peak");
    expect(freshnessStateAt(medium.goodThroughDay + 1, medium)).toBe(
      "past-premium",
    );
  });
});

describe("inventory risk", () => {
  it("flags bags that will not clear before the window closes", () => {
    const risk = inventoryRisk(
      { bagsOnHand: 24, ageDays: 20, bagsPerDay: 2 },
      medium,
    );
    // 8 days left * 2/day = 16 sell-through, 8 at risk
    expect(risk.daysToWindowEnd).toBe(8);
    expect(risk.expectedSellThrough).toBe(16);
    expect(risk.atRiskBags).toBe(8);
    expect(risk.atRiskFraction).toBeCloseTo(0.33, 2);
  });
});

describe("computeResult recommendations", () => {
  it("says wait for a too-young bag", () => {
    const r = computeResult({ ...DEFAULT_INPUTS, roastStyle: "nordic", ageDays: 5 });
    expect(r.recommendation).toBe("wait");
  });
  it("says brew now inside the window with quick consumption", () => {
    const r = computeResult({
      ...DEFAULT_INPUTS,
      roastStyle: "medium",
      ageDays: 12,
      bagGrams: 100,
      doseGrams: 16,
      cupsPerDay: 2,
    });
    expect(r.recommendation).toBe("brew-now");
  });
  it("recommends freezing a slow-consumed bag when a freezer is available", () => {
    const r = computeResult({
      ...DEFAULT_INPUTS,
      roastStyle: "medium",
      ageDays: 20,
      bagGrams: 340,
      doseGrams: 16,
      cupsPerDay: 0.5,
      freezerAvailable: true,
    });
    expect(["freeze-part", "buy-less"]).toContain(r.recommendation);
  });
  it("treats nordic age as a feature, not a defect", () => {
    const r = computeResult({
      ...DEFAULT_INPUTS,
      roastStyle: "nordic",
      ageDays: 35,
      bagGrams: 250,
      doseGrams: 16,
      cupsPerDay: 1.5,
    });
    expect(r.freshnessToday).toBeGreaterThan(0.8);
    expect(["brew-now", "drink-soon"]).toContain(r.recommendation);
  });
  it("populates the roaster block only when roaster inputs are present", () => {
    const consumer = computeResult({ ...DEFAULT_INPUTS });
    expect(consumer.roaster).toBeUndefined();
    const shop = computeResult({
      ...DEFAULT_INPUTS,
      roaster: { basePrice: 22, bagsOnHand: 24, bagsPerDay: 2 },
    });
    expect(shop.roaster?.schedule.length).toBe(5);
    expect(shop.roaster?.risk.atRiskBags).toBeGreaterThanOrEqual(0);
  });
  it("reports cost per good cup at or above plain cost per cup", () => {
    const r = computeResult({ ...DEFAULT_INPUTS, roastStyle: "light", ageDays: 20 });
    expect(r.costPerGoodCup).toBeGreaterThanOrEqual(r.costPerCup);
  });
});

describe("metadata", () => {
  it("exposes a profiles version", () => {
    expect(PROFILES_VERSION).toMatch(/\d+\.\d+\.\d+/);
  });
});
