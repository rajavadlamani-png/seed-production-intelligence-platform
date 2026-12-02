import test from "node:test";
import assert from "node:assert/strict";
import {
  COPERNICUS_NDVI_V3,
  decodeCopernicusNdviDn,
  assessCopernicusNdviQuality,
  buildCopernicusNdviProcessRequest
} from "./copernicus-ndvi.js";

test("documents the exact CLMS NDVI V3 BYOC collection and bands", () => {
  assert.equal(COPERNICUS_NDVI_V3.collectionId, "6303088f-3c19-4967-9038-119267c6d090");
  assert.equal(COPERNICUS_NDVI_V3.bands.ndvi.scale, 0.004);
  assert.equal(COPERNICUS_NDVI_V3.bands.ndvi.offset, -0.08);
  assert.deepEqual(COPERNICUS_NDVI_V3.bands.ndvi.noData, [252, 253, 254, 255]);
});

test("decodes documented NDVI DN scale and offset", () => {
  assert.ok(Math.abs(decodeCopernicusNdviDn(125) - 0.42) < 1e-12);
  assert.equal(decodeCopernicusNdviDn(252), null);
  assert.equal(decodeCopernicusNdviDn(255), null);
  assert.equal(decodeCopernicusNdviDn(300), null);
});

test("rejects no-observation, snow and extreme-warning quality flags", () => {
  assert.equal(assessCopernicusNdviQuality({ndviDn:125,nobs:0,qflag:0}).accepted, false);
  assert.equal(assessCopernicusNdviQuality({ndviDn:125,nobs:4,qflag:2}).accepted, false);
  assert.equal(assessCopernicusNdviQuality({ndviDn:125,nobs:4,qflag:8}).accepted, false);
  assert.equal(assessCopernicusNdviQuality({ndviDn:125,nobs:4,qflag:32}).accepted, false);
});

test("retains ordinary BRDF warning with an explicit warning status", () => {
  const result = assessCopernicusNdviQuality({ndviDn:125,nobs:4,qflag:4});
  assert.equal(result.accepted, true);
  assert.equal(result.status, "AVAILABLE_WITH_WARNING");
  assert.ok(result.reasons.includes("BRDF_WARNING"));
});

test("builds a geometry-scoped Process API request with bounded dimensions", () => {
  const geometry = {type:"Polygon",coordinates:[[[78,17],[78.01,17],[78.01,17.01],[78,17.01],[78,17]]]};
  const request = buildCopernicusNdviProcessRequest({
    geometry, from:"2024-01-01", to:"2024-01-10", width:32, height:32
  });
  assert.equal(request.input.data[0].type, COPERNICUS_NDVI_V3.dataType);
  assert.equal(request.output.width, 32);
  assert.match(request.evalscript, /NDVI_unc/);
  assert.throws(() => buildCopernicusNdviProcessRequest({
    geometry, from:"2024-02-01", to:"2024-01-01", width:32, height:32
  }), /date range/);
  assert.throws(() => buildCopernicusNdviProcessRequest({
    geometry, from:"2024-01-01", to:"2024-01-10", width:2000, height:2000
  }), /dimensions/);
});
