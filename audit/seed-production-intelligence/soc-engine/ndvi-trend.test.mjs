import test from "node:test";
import assert from "node:assert/strict";
import { calculateIndicativeVegetationTrend } from "./ndvi-trend.js";

function series(years, valueForYear = (year) => 0.4 + (year - years[0]) * 0.02) {
  return years.flatMap((year) => Array.from({length: 36}, (_, i) => ({
    date: year + "-" + String(Math.floor(i / 3) + 1).padStart(2, "0") + "-" +
      String((i % 3) * 10 + 1).padStart(2, "0"),
    ndvi: valueForYear(year),
    quality_status: "AVAILABLE"
  })));
}

test("calculates annual medians and a positive Theil-Sen vegetation trend", () => {
  const result = calculateIndicativeVegetationTrend(series([2022, 2023, 2024, 2025]));
  assert.equal(result.status, "INDICATIVE_VEGETATION_TREND");
  assert.ok(Math.abs(result.annual_slope_ndvi_per_year - 0.02) < 1e-10);
  assert.equal(result.annual_summaries.length, 4);
});

test("does not turn an NDVI trend into SOC stock change", () => {
  const result = calculateIndicativeVegetationTrend(series([2022, 2023, 2024]));
  assert.equal("modelled_soc_change_t_ha" in result, false);
  assert.equal("co2e_equivalent_t_ha_year" in result, false);
});

test("insufficient annual coverage remains explicitly insufficient", () => {
  const observations = series([2024, 2025]).slice(0, 20);
  const result = calculateIndicativeVegetationTrend(observations);
  assert.equal(result.status, "INSUFFICIENT_DATA");
  assert.equal(result.annual_slope_ndvi_per_year, null);
});

test("rejects invalid NDVI and quality-rejected observations", () => {
  const observations = [
    ...series([2022, 2023, 2024]),
    {date:"2024-12-31", ndvi:1.8, quality_status:"AVAILABLE"},
    {date:"2024-12-30", ndvi:0.9, quality_status:"REJECTED"}
  ];
  const result = calculateIndicativeVegetationTrend(observations);
  assert.equal(result.rejected_observation_count, 2);
});
