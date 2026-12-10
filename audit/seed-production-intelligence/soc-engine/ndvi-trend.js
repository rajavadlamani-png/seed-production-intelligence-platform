/**
 * KML-field NDVI trend summary for the SOC prototype.
 *
 * This module calculates a vegetation-greenness trend only. NDVI is not SOC,
 * soil carbon input, residue carbon, or a calibrated SOC-change coefficient.
 * It must never be converted to t C/ha or CO2e by this module.
 */
export const NDVI_TREND_VERSION = "ndvi-field-trend-0.1.0";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function validObservation(row) {
  if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(String(row.date || ""))) return false;
  const value = Number(row.ndvi);
  return Number.isFinite(value) && value >= -1 && value <= 1 &&
    row.quality_status !== "REJECTED" && row.quality_status !== "MISSING";
}

/**
 * Summarises 10-daily NDVI observations into annual medians and estimates
 * a Theil-Sen slope across annual medians. At least three annual summaries
 * and a configurable minimum number of valid observations per year are
 * required. Incomplete years are omitted rather than filled.
 */
export function calculateIndicativeVegetationTrend(observations, options = {}) {
  if (!Array.isArray(observations)) throw new Error("NDVI observations must be an array.");
  const minObservationsPerYear = options.minimumObservationsPerYear ?? 18;
  const minYears = options.minimumYears ?? 3;
  if (!Number.isInteger(minObservationsPerYear) || minObservationsPerYear < 1 ||
      !Number.isInteger(minYears) || minYears < 3) {
    throw new Error("Trend minimums are invalid; at least three annual periods are required.");
  }

  const grouped = new Map();
  let rejectedCount = 0;
  for (const row of observations) {
    if (!validObservation(row)) { rejectedCount++; continue; }
    const year = Number(row.date.slice(0, 4));
    if (!grouped.has(year)) grouped.set(year, []);
    grouped.get(year).push(Number(row.ndvi));
  }

  const annual = [...grouped.entries()]
    .sort(([a], [b]) => a - b)
    .filter(([, values]) => values.length >= minObservationsPerYear)
    .map(([year, values]) => ({
      year,
      median_ndvi: median(values),
      valid_observation_count: values.length
    }));

  if (annual.length < minYears) {
    return {
      version: NDVI_TREND_VERSION,
      status: "INSUFFICIENT_DATA",
      annual_summaries: annual,
      annual_slope_ndvi_per_year: null,
      first_to_last_change_ndvi: null,
      rejected_observation_count: rejectedCount,
      limitations: [
        "At least " + minYears + " complete annual summaries with " +
          minObservationsPerYear + " valid observations per year are required.",
        "No SOC stock change is calculated from NDVI."
      ]
    };
  }

  const slopes = [];
  for (let i = 0; i < annual.length; i++) {
    for (let j = i + 1; j < annual.length; j++) {
      const elapsed = annual[j].year - annual[i].year;
      if (elapsed > 0) slopes.push(
        (annual[j].median_ndvi - annual[i].median_ndvi) / elapsed
      );
    }
  }
  const slope = median(slopes);
  const first = annual[0], last = annual[annual.length - 1];
  return {
    version: NDVI_TREND_VERSION,
    status: "INDICATIVE_VEGETATION_TREND",
    annual_summaries: annual,
    annual_slope_ndvi_per_year: slope,
    first_to_last_change_ndvi: last.median_ndvi - first.median_ndvi,
    first_year: first.year,
    last_year: last.year,
    rejected_observation_count: rejectedCount,
    interpretation: slope > 0 ? "Increasing vegetation greenness" :
      slope < 0 ? "Decreasing vegetation greenness" : "No directional NDVI trend",
    limitations: [
      "NDVI describes vegetation greenness, not soil organic carbon.",
      "A vegetation trend may reflect crop choice, crop calendar, irrigation, weather, fallow periods or land-cover change.",
      "The trend is not converted to t C/ha, annual SOC change or CO2e.",
      "Annual medians are compared; changes in observation coverage and sensor/product processing may affect comparability.",
      "This is an indicative remote-sensing signal, not field measurement or independent validation."
    ]
  };
}
