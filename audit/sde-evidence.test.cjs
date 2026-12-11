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
