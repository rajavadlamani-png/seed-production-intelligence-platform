'use strict';

/**
 * Deterministic SOC baseline stock calculator.
 * Units: SOC g C/kg fine earth; bulk density g/cm3; depth cm;
 * coarseFragmentVolumeFraction is a volume fraction from 0 to 1.
 * Layer stock (t C/ha) = SOC * bulk density * thickness * 0.1 * (1 - CF).
 * This is arithmetic, not a soil-carbon model. No missing values are inferred.
 */
function socValidateLayer(layer, index) {
  const label = 'layer ' + (index + 1);
  for (const key of ['depthTopCm', 'depthBottomCm', 'socConcentrationGKg', 'bulkDensityGCm3']) {
    if (!Number.isFinite(layer[key])) throw new Error(label + ': ' + key + ' must be a finite number');
  }
  if (layer.depthTopCm < 0 || layer.depthBottomCm <= layer.depthTopCm || layer.depthBottomCm > 30) {
    throw new Error(label + ': depth must be an increasing interval within 0–30 cm');
  }
  if (layer.socConcentrationGKg < 0) throw new Error(label + ': SOC concentration cannot be negative');
  if (layer.bulkDensityGCm3 <= 0) throw new Error(label + ': bulk density must be greater than zero');
  if (layer.socConcentrationBasis !== 'FINE_EARTH' || layer.bulkDensityBasis !== 'FINE_EARTH') {
    throw new Error(label + ': SOC concentration and bulk density must both use the documented FINE_EARTH basis');
  }
  if (layer.coarseFragmentVolumeFraction !== undefined &&
      (!Number.isFinite(layer.coarseFragmentVolumeFraction) ||
       layer.coarseFragmentVolumeFraction < 0 || layer.coarseFragmentVolumeFraction > 1)) {
    throw new Error(label + ': coarseFragmentVolumeFraction must be between 0 and 1');
  }
  if (layer.coarseFragmentVolumeFraction === undefined &&
      layer.coarseFragmentCorrection !== 'NOT_APPLICABLE') {
    throw new Error(label + ': provide a volume-based coarse-fragment fraction or explicitly set coarseFragmentCorrection to NOT_APPLICABLE');
  }
}

function socCalculateBaselineStock(input) {
  if (!input || !Array.isArray(input.layers) || input.layers.length === 0) {
    throw new Error('At least one depth-resolved soil layer is required');
  }
  if (input.depthTopCm !== 0 || input.depthBottomCm !== 30) {
    throw new Error('This calculator is restricted to the 0–30 cm assessment interval');
  }
  const layers = input.layers.map(layer => ({ ...layer }));
  layers.forEach(socValidateLayer);
  layers.sort((a, b) => a.depthTopCm - b.depthTopCm);
  const toleranceCm = 0.000001;
  if (Math.abs(layers[0].depthTopCm) > toleranceCm ||
      Math.abs(layers[layers.length - 1].depthBottomCm - 30) > toleranceCm) {
    throw new Error('Soil layers must cover the complete 0–30 cm interval');
  }
  for (let i = 1; i < layers.length; i++) {
    const gap = layers[i].depthTopCm - layers[i - 1].depthBottomCm;
    if (Math.abs(gap) > toleranceCm) {
      throw new Error(gap > 0 ? 'Soil layers contain a depth gap' : 'Soil layers overlap');
    }
  }
  const calculated = layers.map((layer, index) => {
    const thicknessCm = layer.depthBottomCm - layer.depthTopCm;
    const factor = layer.coarseFragmentVolumeFraction === undefined
      ? 1 : 1 - layer.coarseFragmentVolumeFraction;
    return {
      layerOrder: index + 1,
      depthTopCm: layer.depthTopCm,
      depthBottomCm: layer.depthBottomCm,
      thicknessCm,
      stockTCPerHa: layer.socConcentrationGKg * layer.bulkDensityGCm3 * thicknessCm * 0.1 * factor,
      coarseFragmentCorrectionApplied: layer.coarseFragmentVolumeFraction !== undefined
    };
  });
  return {
    status: 'CALCULATED',
    depthTopCm: 0,
    depthBottomCm: 30,
    unit: 't C/ha',
    totalStockTCPerHa: calculated.reduce((sum, layer) => sum + layer.stockTCPerHa, 0),
    layers: calculated,
    qualityFlags: ['MODELLED_OR_GRIDDED_BASELINE_NOT_LABORATORY_VERIFIED'],
    calculationMethod: 'LAYERED_SOC_CONCENTRATION_BULK_DENSITY_DEPTH_STOCK_V1'
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { socCalculateBaselineStock };
