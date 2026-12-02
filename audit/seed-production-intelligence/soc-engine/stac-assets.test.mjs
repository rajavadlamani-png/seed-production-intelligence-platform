import test from "node:test";
import assert from "node:assert/strict";
import { OPENLANDMAP_SOC_ASSETS, resolveOpenLandMapSocAssets } from "./stac-assets.js";

test("resolves the 30 m mean and 120 m contextual uncertainty assets separately", () => {
  const assets = Object.fromEntries(Object.entries(OPENLANDMAP_SOC_ASSETS).map(([name,key]) => [
    key, { href: "https://data.example/" + name + ".tif", type: "image/tiff; application=geotiff" }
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
  assert.equal(result.periodStart, "2020-01-01T00:00:00Z");
  assert.equal(result.periodEnd, "2021-12-31T00:00:00Z");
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
  }), /Unexpected OpenLandMap collection/);
});
