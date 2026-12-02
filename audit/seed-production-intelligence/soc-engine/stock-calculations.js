export const SOC_DEPTH_CM = 30;
export const SOC_DEPTH_M = SOC_DEPTH_CM / 100;
export const MIN_VALID_COVERAGE = 0.95;

/**
 * OpenLandMap-soildb SOC density is kg C / m3 for the stated soil layer.
 * For 0-30 cm: stock (t C/ha) = density (kg/m3) * 0.30 m * 10.
 * Do not multiply by bulk density or coarse-fragment correction again:
 * those factors are already included in the provider's SOC-density product.
 */
export function densityKgM3ToStockTPerHa(densityKgM3, depthM = SOC_DEPTH_M) {
  const density = Number(densityKgM3);
  const depth = Number(depthM);
  if (!Number.isFinite(density) || density < 0) throw new Error("SOC density must be a finite non-negative value.");
  if (!Number.isFinite(depth) || depth <= 0) throw new Error("Soil depth must be a positive value in metres.");
  return density * depth * 10;
}

/**
 * Each pixel must carry its polygon-intersection area in an equal-area CRS.
 * Missing/no-data pixels contribute to total field area but not valid area.
 * The function never extrapolates missing pixels.
 */
export function calculateAreaWeightedBaseline(pixels, fieldAreaM2, options = {}) {
  const minCoverage = options.minimumCoverage ?? MIN_VALID_COVERAGE;
  const depthM = options.depthM ?? SOC_DEPTH_M;
  const totalArea = Number(fieldAreaM2);
  if (!Number.isFinite(totalArea) || totalArea <= 0) throw new Error("Field area must be a positive finite value.");
  if (!Array.isArray(pixels) || pixels.length === 0) throw new Error("No raster pixel intersections were supplied.");
  if (!Number.isFinite(minCoverage) || minCoverage <= 0 || minCoverage > 1) throw new Error("Minimum valid coverage must be in (0, 1].");

  let validAreaM2 = 0;
  let weightedDensity = 0;
  let validPixelCount = 0;
  for (const pixel of pixels) {
    const area = Number(pixel?.intersectionAreaM2);
    if (!Number.isFinite(area) || area <= 0) continue;
    const density = pixel?.socDensityKgM3;
    if (density === null || density === undefined || density === "") continue;
    const value = Number(density);
    if (!Number.isFinite(value) || value < 0) continue;
    validAreaM2 += area;
    weightedDensity += value * area;
    validPixelCount += 1;
  }

  const areaToleranceM2 = Math.max(0.01, totalArea * 1e-8);
  if (validAreaM2 > totalArea + areaToleranceM2) {
    throw new Error("Valid pixel intersection area exceeds the field area; overlapping or duplicated pixel coverage was detected.");
  }
  const coverage = Math.min(1, validAreaM2 / totalArea);
  const result = {
    fieldAreaM2: totalArea,
    validAreaM2,
    validCoverageFraction: coverage,
    validPixelCount,
    minimumValidCoverage: minCoverage,
    depthCm: depthM * 100,
    status: coverage >= minCoverage ? "PROVISIONAL" : "BLOCKED_LOW_COVERAGE",
    meanSocDensityKgM3: validAreaM2 > 0 ? weightedDensity / validAreaM2 : null,
    baselineSocStockTHa: null,
    baselineSocStockTotalTC: null,
    noDataTreatment: "No-data pixels are excluded from the mean and count against the valid-coverage gate; no spatial extrapolation is applied.",
    areaWeightingMethod: "Equal-area polygon/pixel intersection area",
  };

  if (coverage >= minCoverage && validAreaM2 > 0) {
    result.baselineSocStockTHa = densityKgM3ToStockTPerHa(result.meanSocDensityKgM3, depthM);
    result.baselineSocStockTotalTC = result.meanSocDensityKgM3 * depthM * totalArea / 1000;
  }
  return result;
}

/**
 * Provider p16/p84 assets are 120 m context layers. They are deliberately
 * returned separately and are not represented as 30 m pixel uncertainty.
 */
export function describeContextualUncertainty(p16, p84) {
  const lower = Number(p16), upper = Number(p84);
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || lower < 0 || upper < lower) {
    return { available: false, resolutionM: 120, interpretation: "No valid provider p16/p84 bounds were available." };
  }
  return {
    available: true,
    lowerSocDensityKgM3: lower,
    upperSocDensityKgM3: upper,
    resolutionM: 120,
    interpretation: "Provider p16/p84 context at 120 m; not a 30 m per-pixel uncertainty interval or a field-level confidence interval.",
  };
}
