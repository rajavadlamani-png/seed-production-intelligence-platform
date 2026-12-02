import test from "node:test";
import assert from "node:assert/strict";
import {
  OPENLANDMAP_SOC_ASSETS,
  decodeScaledSocDensity,
  resolveOpenLandMapSocAssets,
} from "./stac-assets.js";

test("resolves 30 m mean and 120 m contextual uncertainty assets separately", () => {
  const assets = Object.fromEntries(Object.entries(OPENLANDMAP_SOC_ASSETS).map(([name,key]) => [
    key, {
      href: "https://data.example/" + name + ".tif",
      type: "image/tiff; application=geotiff",
      "raster:bands": [{ data_type: "uint16", unit: "kg/m3", scale: 0.1, offset: 0, nodata: 32767 }]
    }
  ]));
  const result = resolveOpenLandMapSocAssets({
    id: "soc-item-2020-2021",
    collection: "oc_iso.10694.1995.mg.cm3",
    properties: { start_datetime: "2020-01-01T00:00:00Z", end_datetime: "2021-12-31T00:00:00Z" },
    assets
  });
  assert.equal(result.assets.mean30m.key, OPENLANDMAP_SOC_ASSETS.mean30m);
  assert.equal(result.assets.p16_120m.key, OPENLANDMAP_SOC_ASSETS.p16_120m);
  assert.equal(result.assets.p84_120m.key, OPENLANDMAP_SOC_ASSETS.p84_120m);
  assert.equal(result.assets.mean30m.band.scale, 0.1);
  assert.equal(result.periodStart, "2020-01-01T00:00:00Z");
  assert.equal(result.periodEnd, "2021-12-31T00:00:00Z");
});

test("decodes scaled SOC density and excludes provider nodata", () => {
  const band = { scale: 0.1, offset: 0, nodata: 32767 };
  assert.equal(decodeScaledSocDensity(200, band), 20);
  assert.equal(decodeScaledSocDensity(32767, band), null);
});

test("refuses to guess a missing raster scale", () => {
  assert.throws(() => decodeScaledSocDensity(200, { nodata: 32767 }), /scale is missing/);
});

test("rejects a missing mean COG asset", () => {
  assert.throws(() => resolveOpenLandMapSocAssets({
    id: "incomplete",
    assets: {}
  }), /Required OpenLandMap COG asset is missing/);
});

test("rejects an unexpected collection", () => {
  assert.throws(() => resolveOpenLandMapSocAssets({
    collection: "wrong-collection",
    assets: {}
  }), /collection is missing or does not match/);
});

test("rejects null and zero raster scales rather than decoding them as zero", () => {
  assert.throws(() => decodeScaledSocDensity(200, { scale: null }), /scale is missing/);
  assert.throws(() => decodeScaledSocDensity(200, { scale: 0 }), /scale is missing/);
});

test("refuses to decode when STAC NoData metadata is absent", () => {
  assert.throws(() => decodeScaledSocDensity(200, { scale: 0.1, offset: 0 }), /NoData metadata is missing/);
});


test("rejects a STAC item with a missing collection identity", () => {
  assert.throws(() => resolveOpenLandMapSocAssets({
    id: "item-without-collection",
    assets: {}
  }), /collection is missing or does not match/);
});

test("rejects a STAC item with no stable item ID", () => {
  assert.throws(() => resolveOpenLandMapSocAssets({
    collection: "oc_iso.10694.1995.mg.cm3",
    assets: {}
  }), /no valid item ID/);
});
