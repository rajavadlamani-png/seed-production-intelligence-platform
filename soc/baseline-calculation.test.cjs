'use strict';
const assert = require('node:assert/strict');
const { socCalculateBaselineStock } = require('./baseline-calculation');
const result = socCalculateBaselineStock({
  depthTopCm: 0, depthBottomCm: 30,
  layers: [
    { depthTopCm: 0, depthBottomCm: 10, socConcentrationGKg: 8, bulkDensityGCm3: 1.3, socConcentrationBasis: 'FINE_EARTH', bulkDensityBasis: 'FINE_EARTH', coarseFragmentVolumeFraction: 0.1 },
    { depthTopCm: 10, depthBottomCm: 30, socConcentrationGKg: 6, bulkDensityGCm3: 1.4, socConcentrationBasis: 'FINE_EARTH', bulkDensityBasis: 'FINE_EARTH', coarseFragmentVolumeFraction: 0.05 }
  ]
});
assert.ok(Math.abs(result.layers[0].stockTCPerHa - 9.36) < 1e-10);
assert.ok(Math.abs(result.layers[1].stockTCPerHa - 15.96) < 1e-10);
assert.ok(Math.abs(result.totalStockTCPerHa - 25.32) < 1e-10);
assert.equal(result.unit, 't C/ha');
assert.equal(result.status, 'CALCULATED');
const unsorted = socCalculateBaselineStock({
  depthTopCm: 0, depthBottomCm: 30,
  layers: [
    { depthTopCm: 15, depthBottomCm: 30, socConcentrationGKg: 6, bulkDensityGCm3: 1.4, socConcentrationBasis: 'FINE_EARTH', bulkDensityBasis: 'FINE_EARTH', coarseFragmentCorrection: 'NOT_APPLICABLE' },
    { depthTopCm: 0, depthBottomCm: 15, socConcentrationGKg: 8, bulkDensityGCm3: 1.3, socConcentrationBasis: 'FINE_EARTH', bulkDensityBasis: 'FINE_EARTH', coarseFragmentCorrection: 'NOT_APPLICABLE' }
  ]
});
assert.equal(unsorted.layers[0].depthTopCm, 0);
const rejects = (input, pattern) => assert.throws(() => socCalculateBaselineStock(input), pattern);
const base = { depthTopCm: 0, depthBottomCm: 30, layers: [
  { depthTopCm: 0, depthBottomCm: 30, socConcentrationGKg: 8, bulkDensityGCm3: 1.3, socConcentrationBasis: 'FINE_EARTH', bulkDensityBasis: 'FINE_EARTH', coarseFragmentVolumeFraction: 0 }
]};
rejects({ ...base, layers: [{ ...base.layers[0], coarseFragmentVolumeFraction: undefined }] }, /volume-based coarse-fragment/);
rejects({ ...base, layers: [{ ...base.layers[0], coarseFragmentVolumeFraction: 1.2 }] }, /between 0 and 1/);
rejects({ ...base, layers: [{ ...base.layers[0], bulkDensityGCm3: 0 }] }, /greater than zero/);
rejects({ ...base, layers: [{ ...base.layers[0], depthBottomCm: 31 }] }, /within 0–30/);
rejects({ ...base, layers: [
  { ...base.layers[0], depthBottomCm: 10 },
  { ...base.layers[0], depthTopCm: 11 }
]}, /depth gap/);
rejects({ ...base, layers: [
  { ...base.layers[0], depthBottomCm: 20 },
  { ...base.layers[0], depthTopCm: 19 }
]}, /overlap/);
rejects({ ...base, layers: [{ ...base.layers[0], depthTopCm: 2 }] }, /complete 0–30/);
rejects({ ...base, depthBottomCm: 20 }, /restricted to the 0–30/);
console.log('SOC baseline layer-stock calculation tests passed.');
