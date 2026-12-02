import test from "node:test";
import assert from "node:assert/strict";
import {
  COPERNICUS_NDVI_V3,
  decodeCopernicusNdviDn,
  buildCopernicusNdviStatisticsRequest
} from "./copernicus-ndvi.js";

const polygon = {
  type: "Polygon",
  coordinates: [[[78, 17], [78.01, 17], [78.01, 17.01], [78, 17.01], [78, 17]]]
};

test("uses the official CLMS NDVI V3 BYOC collection and Statistics API", () => {
  assert.equal(COPERNICUS_NDVI_V3.collectionId, "6303088f-3c19-4967-9038-119267c6d090");
  assert.equal(COPERNICUS_NDVI_V3.dataType, "byoc-6303088f-3c19-4967-9038-119267c6d090");
  assert.equal(COPERNICUS_NDVI_V3.statisticsEndpoint, "https://sh.dataspace.copernicus.eu/statistics/v1");
});

test("decodes DN using the product-maintainer's published V3 scale and offset", () => {
  assert.ok(Math.abs(decodeCopernicusNdviDn(125) - 0.42) < 1e-12);
  for (const dn of [252, 253, 254, 255]) assert.equal(decodeCopernicusNdviDn(dn), null);
  assert.equal(decodeCopernicusNdviDn(125, 0), null);
  assert.equal(decodeCopernicusNdviDn(300), null);
});

test("builds a 10-day Statistics API request for the supplied polygon", () => {
  const request = buildCopernicusNdviStatisticsRequest({
    geometry: polygon, from: "2024-01-01", to: "2024-12-31"
  });
  assert.equal(request.input.data[0].type, COPERNICUS_NDVI_V3.dataType);
  assert.equal(request.aggregation.aggregationInterval.of, "P10D");
  assert.match(request.aggregation.evalscript, /\[252, 253, 254, 255\]/);
  assert.match(request.aggregation.evalscript, /1 \/ 250/);
  assert.equal(request.calculations.ndvi.statistics.default.percentiles.k[1], 50);
  assert.ok(request.aggregation.resx > 0 && request.aggregation.resy > 0);
});

test("rejects invalid geometry and date windows over 366 days", () => {
  assert.throws(() => buildCopernicusNdviStatisticsRequest({
    geometry: { type: "Point", coordinates: [78, 17] },
    from: "2024-01-01", to: "2024-12-31"
  }), /Polygon or MultiPolygon/);
  assert.throws(() => buildCopernicusNdviStatisticsRequest({
    geometry: polygon, from: "2024-01-01", to: "2025-02-01"
  }), /366 days/);
  assert.throws(() => buildCopernicusNdviStatisticsRequest({
    geometry: polygon, from: "2010-01-01", to: "2010-12-31"
  }), /availability window/);
});
