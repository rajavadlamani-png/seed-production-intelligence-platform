'use strict';

/**
 * OpenLandMap-soildb 0–30 cm SOC-density adapter.
 *
 * Input pixel values must already be decoded to physical kg C/m3 by the
 * raster reader. This module deliberately does not fetch or decode COG files.
 * The published SOC-density layer already incorporates SOC content, fine-earth
 * bulk density and coarse-fragment volume fraction; do not apply those again.
 */
const PROVIDER = 'OpenLandMap-soildb';
const PRODUCT = 'soil organic carbon density';
const LICENSE = 'CC-BY-4.0';
const SOURCE_RESOLUTION_M = 30;
const DEPTH_TOP_CM = 0;
const DEPTH_BOTTOM_CM = 30;
const SOURCE_PERIOD = '2020–2022+';

function validateOpenLandMapMetadata(metadata) {
  if (!metadata || metadata.provider !== PROVIDER) {
    throw new Error('Provider must be OpenLandMap-soildb');
  }
  if (metadata.product !== PRODUCT) throw new Error('Product must be soil organic carbon density');
  if (metadata.units !== 'kg C/m3') throw new Error('SOC density must be decoded to kg C/m3');
  if (metadata.depthTopCm !== DEPTH_TOP_CM || metadata.depthBottomCm !== DEPTH_BOTTOM_CM) {
    throw new Error('Only the published 0–30 cm SOC-density interval is supported');
  }
  if (metadata.nativeResolutionM !== SOURCE_RESOLUTION_M) {
    throw new Error('Native source resolution must be recorded as 30 m');
  }
  if (metadata.license !== LICENSE) throw new Error('Dataset licence must be recorded as CC-BY-4.0');
  for (const key of ['datasetVersion', 'retrievedAt', 'sourceReference']) {
    if (typeof metadata[key] !== 'string' || metadata[key].trim() === '') {
      throw new Error('Missing required source provenance: ' + key);
    }
  }
  if (metadata.temporalPeriod !== SOURCE_PERIOD) {
    throw new Error('Temporal period must identify the 2020–2022+ product');
  }
  return true;
}

function socSummarizeOpenLandMapField(input) {
  validateOpenLandMapMetadata(input && input.metadata);
  if (!Number.isFinite(input.fieldAreaM2) || input.fieldAreaM2 <= 0) {
    throw new Error('fieldAreaM2 must be a positive finite number');
  }
  if (!Number.isFinite(input.minimumCoverageFraction) ||
      input.minimumCoverageFraction <= 0 || input.minimumCoverageFraction > 1) {
    throw new Error('minimumCoverageFraction must be greater than 0 and at most 1');
  }
  if (!Array.isArray(input.pixelSamples) || input.pixelSamples.length === 0) {
    throw new Error('At least one valid intersecting pixel sample is required');
  }

  let validAreaM2 = 0;
  let areaWeightedDensity = 0;
  for (const [index, sample] of input.pixelSamples.entries()) {
    if (!Number.isFinite(sample.overlapAreaM2) || sample.overlapAreaM2 <= 0) {
      throw new Error('Pixel sample ' + (index + 1) + ' overlapAreaM2 must be positive');
    }
    if (!Number.isFinite(sample.socDensityKgM3) || sample.socDensityKgM3 < 0) {
      throw new Error('Pixel sample ' + (index + 1) + ' SOC density must be a non-negative physical value');
    }
    validAreaM2 += sample.overlapAreaM2;
    areaWeightedDensity += sample.overlapAreaM2 * sample.socDensityKgM3;
  }

  const areaToleranceM2 = Math.max(0.01, input.fieldAreaM2 * 0.000001);
  if (validAreaM2 - input.fieldAreaM2 > areaToleranceM2) {
    throw new Error('Summed pixel overlap area exceeds the field area; check duplicate or overlapping pixels');
  }
  const coverageFraction = Math.min(1, validAreaM2 / input.fieldAreaM2);
  const sufficientCoverage = coverageFraction >= input.minimumCoverageFraction;
  const meanSocDensityKgM3 = areaWeightedDensity / validAreaM2;

  // kg C/m3 × 0.30 m × 10,000 m2/ha ÷ 1,000 kg/t = t C/ha
  const stockTCPerHa = meanSocDensityKgM3 * 3;
  const fieldAreaHa = input.fieldAreaM2 / 10000;

  return {
    status: sufficientCoverage ? 'CALCULATED' : 'INSUFFICIENT_SPATIAL_COVERAGE',
    provider: PROVIDER,
    product: PRODUCT,
    depthTopCm: DEPTH_TOP_CM,
    depthBottomCm: DEPTH_BOTTOM_CM,
    sourceResolutionM: SOURCE_RESOLUTION_M,
    temporalPeriod: SOURCE_PERIOD,
    fieldAreaM2: input.fieldAreaM2,
    fieldAreaHa,
    validSourceAreaM2: validAreaM2,
    validCoverageFraction: coverageFraction,
    minimumCoverageFraction: input.minimumCoverageFraction,
    meanSocDensityKgM3: sufficientCoverage ? meanSocDensityKgM3 : null,
    baselineStockTCPerHa: sufficientCoverage ? stockTCPerHa : null,
    estimatedFieldCarbonTC: sufficientCoverage ? stockTCPerHa * fieldAreaHa : null,
    uncertainty: {
      status: 'NOT_AVAILABLE_AT_30M',
      predictionIntervalResolutionM: 120,
      note: 'The provider documents prediction intervals at 120 m, not 30 m. No 30 m uncertainty interval is inferred.'
    },
    qualityFlags: [
      'MODELLED_GRID_BASELINE_NOT_LABORATORY_VERIFIED',
      '30M_GRID_SUPPORT_NOT_FIELD_MEASUREMENT',
      'PROVIDER_SOC_DENSITY_USED_WITHOUT_SECOND_BULK_DENSITY_OR_COARSE_FRAGMENT_CORRECTION'
    ],
    provenance: {
      ...input.metadata,
      transformation: 'AREA_WEIGHTED_SOC_DENSITY_TO_0_30CM_STOCK_V1',
      stockConversion: 'kg C/m3 × 0.30 m × 10,000 m2/ha ÷ 1,000 kg/t'
    }
  };
}

module.exports = { validateOpenLandMapMetadata, socSummarizeOpenLandMapField };
