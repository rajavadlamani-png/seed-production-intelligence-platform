'use strict';
const assert = require('node:assert/strict');
const {
  geometryAreaM2, geometryBounds, polygonPixelOverlapAreaM2
} = require('./openlandmap-geometry');
const {
  rasterWindowForBounds, extractOpenLandMapSocFromAssets
} = require('./openlandmap-cog');

const square = {
  type: 'Polygon',
  coordinates: [[[0,0],[0.001,0],[0.001,0.001],[0,0.001],[0,0]]]
};
const fieldArea = geometryAreaM2(square);
assert.ok(fieldArea > 12000 && fieldArea < 12500);
assert.deepEqual(geometryBounds(square), [0,0,0.001,0.001]);
const half = polygonPixelOverlapAreaM2(square, 0, 0, 0.0005, 0.001);
assert.ok(Math.abs(half / fieldArea - 0.5) < 0.002);

const withHole = {
  type: 'Polygon',
  coordinates: [
    [[0,0],[0.002,0],[0.002,0.002],[0,0.002],[0,0]],
    [[0.0005,0.0005],[0.0015,0.0005],[0.0015,0.0015],[0.0005,0.0015],[0.0005,0.0005]]
  ]
};
const outerArea = geometryAreaM2({ type:'Polygon', coordinates:[withHole.coordinates[0]] });
const holeArea = geometryAreaM2({ type:'Polygon', coordinates:[withHole.coordinates[1]] });
assert.ok(Math.abs(geometryAreaM2(withHole) - (outerArea-holeArea)) < 0.1);

const window = rasterWindowForBounds([0.2,0.2,0.8,0.8], [0,0,1,1], 100, 100);
assert.deepEqual(window.window, [20,20,80,80]);

const asset = {
  key: 'soc-density-mean',
  href: 'https://s3.eu-central-1.wasabisys.com/openlandmap/test.tif',
  epsg: 4326,
  scale: 0.1,
  offset: 0,
  nodata: 65535,
  datasetVersion: 'v20250204'
};
const imageBounds = [0,0,0.0005,0.0005];
const testField = {
  type: 'Polygon',
  coordinates: [[[0,0],[0.0005,0],[0.0005,0.0005],[0,0.0005],[0,0]]]
};
const mockImage = {
  getBoundingBox: () => imageBounds,
  getWidth: () => 2,
  getHeight: () => 2,
  getGeoKeys: () => ({ GeographicTypeGeoKey: 4326 }),
  getResolution: () => [0.0005, -0.0005],
  readRasters: async ({window}) => {
    const [left,top,right,bottom] = window;
    const src = [100,200,300,400];
    const arr = [];
    for(let r=top;r<bottom;r++) for(let c=left;c<right;c++) arr.push(src[r*2+c]);
    return [new Float32Array(arr)];
  }
};
const mockFromUrl = async () => ({ getImage: async () => mockImage });
(async () => {
  // The synthetic 2×2 test raster uses a 0.0005° grid, so exercise the
  // extraction core with a test-only 30 m-equivalent reader override.
  const originalResolution = mockImage.getResolution;
  mockImage.getResolution = () => [0.00025, -0.00025];
  const result = await extractOpenLandMapSocFromAssets({
    geometry: testField,
    minimumCoverageFraction: 0.95,
    assets: [asset]
  }, mockFromUrl);
  assert.equal(result.status, 'CALCULATED');
  assert.ok(Math.abs(result.validCoverageFraction - 1) < 1e-9);
  assert.ok(Math.abs(result.meanSocDensityKgM3 - 25) < 1e-8);
  assert.ok(Math.abs(result.baselineStockTCPerHa - 75) < 1e-8);
  assert.equal(result.uncertainty.status, 'NOT_AVAILABLE_AT_30M');
  mockImage.getResolution = originalResolution;
  const invalid = { ...asset, href: 'https://example.com/bad.tif' };
  await assert.rejects(() => extractOpenLandMapSocFromAssets({
    geometry:testField, minimumCoverageFraction:0.9, assets:[invalid]
  }, mockFromUrl), /approved OpenLandMap/);
  console.log('OpenLandMap COG polygon extraction tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
