import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateAreaWeightedBaseline,
  densityKgM3ToStockTPerHa,
  describeContextualUncertainty,
} from "./stock-calculations.js";

test("0-30 cm SOC density converts to t C/ha without a second bulk-density correction", () => {
  assert.equal(densityKgM3ToStockTPerHa(20), 60);
});

test("area-weighted mean uses pixel/polygon intersection area", () => {
  const result = calculateAreaWeightedBaseline([
    { intersectionAreaM2: 25, socDensityKgM3: 10 },
    { intersectionAreaM2: 75, socDensityKgM3: 20 },
  ], 100);
  assert.equal(result.meanSocDensityKgM3, 17.5);
  assert.equal(result.baselineSocStockTHa, 52.5);
  assert.equal(result.baselineSocStockTotalTC, 0.525);
  assert.equal(result.baselineSocStockCoveredAreaTC, 0.525);
  assert.equal(result.wholeFieldTotalAvailable, true);
  assert.equal(result.status, "PROVISIONAL");
});

test("coverage below 95 percent blocks stock output and does not extrapolate", () => {
  const result = calculateAreaWeightedBaseline([
    { intersectionAreaM2: 9400, socDensityKgM3: 20 },
  ], 10000);
  assert.equal(result.validCoverageFraction, 0.94);
  assert.equal(result.status, "BLOCKED_LOW_COVERAGE");
  assert.equal(result.baselineSocStockTHa, null);
  assert.equal(result.baselineSocStockTotalTC, null);
  assert.equal(result.baselineSocStockCoveredAreaTC, null);
});

test("95 percent coverage allows a density baseline but withholds the whole-field total", () => {
  const result = calculateAreaWeightedBaseline([
    { intersectionAreaM2: 9500, socDensityKgM3: 20 },
  ], 10000);
  assert.equal(result.status, "PROVISIONAL");
  assert.equal(result.baselineSocStockTHa, 60);
  assert.equal(result.baselineSocStockCoveredAreaTC, 0.57);
  assert.equal(result.baselineSocStockTotalTC, null);
  assert.equal(result.wholeFieldTotalAvailable, false);
});

test("120 m uncertainty is described as contextual, not 30 m per-pixel uncertainty", () => {
  const result = describeContextualUncertainty(12, 28);
  assert.equal(result.resolutionM, 120);
  assert.match(result.interpretation, /not a 30 m per-pixel uncertainty interval/);
});

test("invalid and missing density, depth and area are rejected", () => {
  assert.throws(() => densityKgM3ToStockTPerHa(-1));
  assert.throws(() => densityKgM3ToStockTPerHa(null), /required/);
  assert.throws(() => densityKgM3ToStockTPerHa("   "), /required/);
  assert.throws(() => densityKgM3ToStockTPerHa(20, null), /required/);
  assert.throws(() => densityKgM3ToStockTPerHa(20, "  "), /required/);
  assert.throws(() => calculateAreaWeightedBaseline([], 0));
});

test("missing 120 m uncertainty values are not interpreted as zero", () => {
  const result = describeContextualUncertainty(null, null);
  assert.equal(result.available, false);
  assert.equal(result.resolutionM, 120);
});

test("rejects duplicated pixel intersections that exceed field area", () => {
  assert.throws(() => calculateAreaWeightedBaseline([
    { intersectionAreaM2: 60, socDensityKgM3: 20 },
    { intersectionAreaM2: 50, socDensityKgM3: 20 },
  ], 100), /exceeds the field area/);
});
