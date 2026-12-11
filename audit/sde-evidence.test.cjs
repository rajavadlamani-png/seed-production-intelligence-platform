const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require("node:path").join(__dirname, "sde-pdf.js"), "utf8");
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox, { filename: "sde-pdf.js" });
const rules = sandbox.window.sdeEvidenceRules;

test("VWC bands use the agreed inclusive boundaries", () => {
  assert.equal(rules.vwcBand(0.1499), "Dry / near-dry");
  assert.equal(rules.vwcBand(0.15), "Intermediate moisture");
  assert.equal(rules.vwcBand(0.25), "Intermediate moisture");
  assert.equal(rules.vwcBand(0.2501), "Very wet / potentially flooded");
  assert.equal(rules.vwcBand(0.40), "Very wet / potentially flooded");
  assert.equal(rules.vwcBand(0.4001), "Heavily saturated / potentially waterlogged");
});

test("VWC transition requires actual qualified wet-to-dry observations within 18 days", () => {
  const rows = [
    {date:"2026-06-01",value_m3_m3:0.31,quality_flag:"model_estimate"},
    {date:"2026-06-13",value_m3_m3:0.12,quality_flag:"model_estimate"}
  ];
  assert.equal(rules.vwcDrainageEvents(rows).length, 1);
  assert.equal(rules.vwcDrainageEvents([
    rows[0],{...rows[1],date:"2026-06-20"}
  ]).length, 0);
  assert.equal(rules.vwcDrainageEvents([
    rows[0],{...rows[1],value_m3_m3:0.15}
  ]).length, 0);
  assert.equal(rules.vwcDrainageEvents([
    rows[0],{...rows[1],quality_flag:"field_measured"}
  ]).length, 0);
  assert.equal(rules.vwcDrainageEvents([
    rows[0],{...rows[1],value_m3_m3:null}
  ]).length, 0);
});

test("Sentinel-1 candidate uses adjacent actual acquisitions and the existing paired-band rule", () => {
  const rows = [
    {date:"2026-06-01",vvDb:-17,vhDb:-22},
    {date:"2026-06-13",vvDb:-7,vhDb:-14}
  ];
  assert.equal(rules.singleDrainageEvents(rows).length, 1);
  assert.equal(rules.singleDrainageEvents([
    rows[0],{...rows[1],date:"2026-06-20"}
  ]).length, 0);
});

test("historical ERA5-Land chart plots actual extraction dates and values separately", () => {
  const svg = rules.historicalSoilMoistureChartSvg({observations:[
    {date:"2026-01-07",value_m3_m3:0.161},
    {date:"2026-01-08",value_m3_m3:0.159},
    {date:"2026-03-08",value_m3_m3:0.135}
  ]});
  assert.match(svg,/ERA5-Land historical soil-moisture reference/);
  assert.match(svg,/2026-01-07/);
  assert.match(svg,/2026-03-08/);
  assert.match(svg,/0\.1610 m³\/m³/);
  assert.match(svg,/no interpolation/);
});

test("historical chart excludes null and non-numeric observations", () => {
  const svg = rules.historicalSoilMoistureChartSvg({observations:[
    {date:"2026-01-07",value_m3_m3:null},
    {date:"2026-01-08",value_m3_m3:"not-a-number"}
  ]});
  assert.match(svg,/No valid historical soil-moisture observations/);
  assert.doesNotMatch(svg,/2026-01-07/);
});

test("moisture chart uses ERA5-Land reference when no field-registered VWC exists", () => {
  const svg = rules.vwcChartSvg([], {observations:[
    {date:"2026-01-07",value_m3_m3:0.161},
    {date:"2026-01-08",value_m3_m3:0.159},
    {date:"2026-03-08",value_m3_m3:0.135}
  ]});
  assert.match(svg,/ERA5-Land historical soil-moisture reference/);
  assert.match(svg,/Field-registered VWC remains unavailable/);
  assert.doesNotMatch(svg,/FIELD-MATCHED VWC DATA UNAVAILABLE/);
  assert.match(svg,/2026-01-07/);
  assert.match(svg,/2026-03-08/);
});

test("moisture chart does not invent a series when both sources are empty", () => {
  const svg = rules.vwcChartSvg([], null);
  assert.match(svg,/NO MOISTURE SERIES AVAILABLE FOR THIS REPORT/);
  assert.doesNotMatch(svg,/FIELD-MATCHED VWC DATA UNAVAILABLE/);
});
