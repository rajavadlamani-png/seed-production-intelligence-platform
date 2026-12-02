'use strict';
const assert = require('node:assert/strict');
const { validateOpenLandMapMetadata, socSummarizeOpenLandMapField } = require('./openlandmap-adapter');

const metadata = {
  provider: 'OpenLandMap-soildb',
  product: 'soil organic carbon density',
  units: 'kg C/m3',
  depthTopCm: 0,
  depthBottomCm: 30,
  nativeResolutionM: 30,
  temporalPeriod: '2020–2022+',
  datasetVersion: 'v20250204',
  retrievedAt: '2026-12-02T00:00:00Z',
  sourceReference: 'https://doi.org/10.5281/zenodo.15470431',
  license: 'CC-BY-4.0'
};
assert.equal(validateOpenLandMapMetadata(metadata), true);

const result = socSummarizeOpenLandMapField({
  metadata,
  fieldAreaM2: 10000,
  minimumCoverageFraction: 0.95,
  pixelSamples: [
    { overlapAreaM2: 6000, socDensityKgM3: 12 },
    { overlapAreaM2: 4000, socDensityKgM3: 18 }
  ]
});
assert.equal(result.status, 'CALCULATED');
assert.equal(result.validCoverageFraction, 1);
assert.equal(result.meanSocDensityKgM3, 14.4);
assert.equal(result.baselineStockTCPerHa, 43.2);
assert.equal(result.estimatedFieldCarbonTC, 43.2);
assert.equal(result.sourceResolutionM, 30);
assert.equal(result.uncertainty.status, 'NOT_AVAILABLE_AT_30M');

const insufficient = socSummarizeOpenLandMapField({
  metadata,
  fieldAreaM2: 10000,
  minimumCoverageFraction: 0.95,
  pixelSamples: [{ overlapAreaM2: 8000, socDensityKgM3: 10 }]
});
assert.equal(insufficient.status, 'INSUFFICIENT_SPATIAL_COVERAGE');
assert.equal(insufficient.baselineStockTCPerHa, null);

const rejects = (fn, pattern) => assert.throws(fn, pattern);
rejects(() => validateOpenLandMapMetadata({ ...metadata, units: 'mg/cm3' }), /decoded to kg C\/m3/);
rejects(() => validateOpenLandMapMetadata({ ...metadata, depthBottomCm: 60 }), /0–30 cm/);
rejects(() => validateOpenLandMapMetadata({ ...metadata, nativeResolutionM: 120 }), /30 m/);
rejects(() => validateOpenLandMapMetadata({ ...metadata, license: 'UNKNOWN' }), /CC-BY-4.0/);
rejects(() => socSummarizeOpenLandMapField({
  metadata, fieldAreaM2: 1000, minimumCoverageFraction: 0.9,
  pixelSamples: [{ overlapAreaM2: 1200, socDensityKgM3: 10 }]
}), /exceeds the field area/);
rejects(() => socSummarizeOpenLandMapField({
  metadata, fieldAreaM2: 1000, minimumCoverageFraction: 0.9,
  pixelSamples: [{ overlapAreaM2: 1000, socDensityKgM3: -1 }]
}), /non-negative/);
console.log('OpenLandMap SOC adapter and field aggregation tests passed.');
