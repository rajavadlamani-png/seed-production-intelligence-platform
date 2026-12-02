import test from "node:test";
import assert from "node:assert/strict";
import polygonClipping from "polygon-clipping";
import { multiPolygonArea, projectGeometry, processOpenLandMapSocBaseline } from "./baseline-processing.js";
import { OPENLANDMAP_SOC_ASSETS } from "./stac-assets.js";

const square = (x0, y0, x1, y1) => [[
  [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]
]];

test("equal-area polygon calculation subtracts interior holes", () => {
  const withHole = [[
    [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
    [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]
  ]];
  assert.equal(multiPolygonArea(withHole), 96);
});

test("multipolygon area sums disjoint polygon components", () => {
  const multi = [square(0, 0, 10, 10), square(20, 0, 25, 10)];
  assert.equal(multiPolygonArea(multi), 150);
});

test("polygon clipping returns exact partial pixel intersection area", () => {
  const field = [square(0, 0, 10, 10)];
  const pixel = [square(5, 0, 15, 10)];
  const intersection = polygonClipping.intersection(field, pixel);
  assert.equal(multiPolygonArea(intersection), 50);
});

test("projection preserves multipolygon components and ring holes", () => {
  const geometry = {
    type: "MultiPolygon",
    coordinates: [
      [
        [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]],
        [[0.2, 0.2], [0.4, 0.2], [0.4, 0.4], [0.2, 0.4], [0.2, 0.2]]
      ],
      [[[2, 0], [3, 0], [3, 1], [2, 1], [2, 0]]]
    ]
  };
  const projected = projectGeometry(geometry, "EPSG:6933", "EPSG:6933");
  assert.equal(projected.length, 2);
  assert.equal(projected[0].length, 2);
  assert.deepEqual(projected[0][1], geometry.coordinates[0][1]);
});

test("pixel entirely inside a field hole contributes no intersection area", () => {
  const fieldWithHole = [[
    [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
    [[2, 2], [8, 2], [8, 8], [2, 8], [2, 2]]
  ]];
  const pixelInsideHole = [square(3, 3, 4, 4)];
  const intersection = polygonClipping.intersection(fieldWithHole, pixelInsideHole);
  assert.equal(intersection.length, 0);
});

test("multipolygon clipping keeps both separated field components", () => {
  const field = [square(0, 0, 5, 5), square(10, 0, 15, 5)];
  const pixel = [square(0, 0, 15, 5)];
  const intersection = polygonClipping.intersection(field, pixel);
  assert.equal(multiPolygonArea(intersection), 50);
});


test("baseline processor reads a synthetic one-pixel GeoTIFF adapter and applies the coverage gate", async () => {
  const href = "https://fixture.invalid/soc-mean.tif";
  const band = { data_type: "uint16", unit: "kg/m3", scale: 0.1, offset: 0, nodata: 32767 };
  const assets = Object.fromEntries(Object.entries(OPENLANDMAP_SOC_ASSETS).map(([name, key]) => [
    key,
    { href: name === "mean30m" ? href : "https://fixture.invalid/" + name + ".tif", "raster:bands": [band] }
  ]));
  const stacItem = {
    id: "synthetic-soc-item",
    collection: "oc_iso.10694.1995.mg.cm3",
    properties: { start_datetime: "2020-01-01T00:00:00Z", end_datetime: "2021-12-31T00:00:00Z" },
    assets
  };
  const image = {
    getSamplesPerPixel: () => 1,
    getGeoKeys: () => ({ GeographicTypeGeoKey: 4326 }),
    getFileDirectory: () => ({}),
    getOrigin: () => [0, 0.001],
    getResolution: () => [0.001, -0.001],
    getBoundingBox: () => [0, 0, 0.001, 0.001],
    getWidth: () => 1,
    getHeight: () => 1,
    readRasters: async ({ window }) => {
      assert.deepEqual(window, [0, 0, 1, 1]);
      return [new Uint16Array([200])];
    }
  };
  const result = await processOpenLandMapSocBaseline({
    geometry: {
      type: "Polygon",
      coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]]
    },
    stacItem,
    resolvedAssets: {
      itemId: stacItem.id,
      collectionId: "oc_iso.10694.1995.mg.cm3",
      assets: { mean30m: { href } },
      periodStart: "2020-01-01T00:00:00Z",
      periodEnd: "2021-12-31T00:00:00Z"
    },
    openTiff: async (url) => {
      assert.equal(url, href);
      return { getImage: async () => image };
    }
  });
  assert.equal(result.status, "PROVISIONAL");
  assert.ok(result.validCoverageFraction >= 0.999);
  assert.equal(result.meanSocDensityKgM3, 20);
  assert.equal(result.baselineSocStockTHa, 60);
  assert.equal(result.processing.pixelIntersectionCount, 1);
  assert.equal(result.source.rasterCrs, "EPSG:4326");
});

test("baseline processor blocks a no-data pixel below the 95 percent coverage threshold", async () => {
  const href = "https://fixture.invalid/soc-mean.tif";
  const band = { data_type: "uint16", unit: "kg/m3", scale: 0.1, offset: 0, nodata: 32767 };
  const assets = Object.fromEntries(Object.entries(OPENLANDMAP_SOC_ASSETS).map(([name, key]) => [
    key,
    { href: name === "mean30m" ? href : "https://fixture.invalid/" + name + ".tif", "raster:bands": [band] }
  ]));
  const stacItem = { id: "synthetic-nodata-item", collection: "oc_iso.10694.1995.mg.cm3", assets };
  const image = {
    getSamplesPerPixel: () => 1,
    getGeoKeys: () => ({ GeographicTypeGeoKey: 4326 }),
    getFileDirectory: () => ({}),
    getOrigin: () => [0, 0.001],
    getResolution: () => [0.001, -0.001],
    getBoundingBox: () => [0, 0, 0.001, 0.001],
    getWidth: () => 1,
    getHeight: () => 1,
    readRasters: async () => [new Uint16Array([32767])]
  };
  const result = await processOpenLandMapSocBaseline({
    geometry: {
      type: "Polygon",
      coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]]
    },
    stacItem,
    resolvedAssets: { itemId: stacItem.id, collectionId: "oc_iso.10694.1995.mg.cm3", assets: { mean30m: { href } } },
    openTiff: async () => ({ getImage: async () => image })
  });
  assert.equal(result.status, "BLOCKED_LOW_COVERAGE");
  assert.equal(result.validCoverageFraction, 0);
  assert.equal(result.baselineSocStockTHa, null);
});
