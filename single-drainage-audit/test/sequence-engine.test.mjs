import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  classifyObservation,
  classifyTransition,
  acquisitionDetectionProbability,
  acquisitionDetectionProbabilityAtLeastTwo,
  findDrainageScreeningSequences
} from "../src/sequence-engine.mjs";

const DAY = 86400000;
const at = (day) => new Date(Date.UTC(2026, 0, 1) + day * DAY).toISOString();
const wh026 = JSON.parse(readFileSync(new URL("./fixtures/wh-syn-026-report-regression.json", import.meta.url), "utf8"));

test("unconfigured state thresholds fail closed", () => {
  const result = classifyObservation({ sensedAt: at(0), stateProbabilities: { dry_compatible: 0.9 } }, {});
  assert.equal(result.state, "unclassified");
});

test("overlapping state probabilities become ambiguous", () => {
  const result = classifyObservation(
    { sensedAt: at(0), stateProbabilities: { dry_compatible: 0.52, wet_compatible: 0.48 } },
    { minimumStateProbability: 0.7, minimumTopTwoProbabilityMargin: 0.15 }
  );
  assert.equal(result.state, "ambiguous");
});

test("unclassified transition cannot create a drainage candidate", () => {
  const observations = [
    { sensedAt: at(0), state: "wet_compatible" },
    { sensedAt: at(12), state: "unclassified" },
    { sensedAt: at(24), state: "vegetation_dominated" }
  ];
  assert.deepEqual(findDrainageScreeningSequences(observations, {
    minimumDurationDays: 7, maximumDurationDays: 14
  }), []);
});

test("wet-dry-wet sequence is bounded and never assigns a single event date", () => {
  const observations = [
    { sensedAt: at(0), state: "wet_compatible" },
    { sensedAt: at(6), state: "dry_compatible" },
    { sensedAt: at(12), state: "dry_compatible" },
    { sensedAt: at(18), state: "wet_compatible" }
  ];
  const [event] = findDrainageScreeningSequences(observations, {
    minimumDurationDays: 7, maximumDurationDays: 14
  });
  assert.equal(event.candidate, true);
  assert.equal(event.observedDryCompatibleSpanDays, 6);
  assert.equal(event.possibleEventWindowDays, 18);
  assert.equal(event.provisionalGrade, "Possible");
  assert.equal("eventDate" in event, false);
});

test("one dry observation cannot establish a 7-day observed span", () => {
  const observations = [
    { sensedAt: at(0), state: "wet_compatible" },
    { sensedAt: at(10), state: "dry_compatible" },
    { sensedAt: at(20), state: "wet_compatible" }
  ];
  const [event] = findDrainageScreeningSequences(observations, {
    minimumDurationDays: 7, maximumDurationDays: 14
  });
  assert.equal(event.observedDryCompatibleSpanDays, 0);
  assert.equal(event.candidate, true);
  assert.ok(event.reasons.includes("observed_dry_span_does_not_establish_minimum_duration"));
});

test("crop-cycle end is labelled end-of-season, not a mid-season candidate", () => {
  const observations = [
    { sensedAt: at(0), state: "wet_compatible" },
    { sensedAt: at(8), state: "dry_compatible" },
    { sensedAt: at(20), state: "crop_cycle_end" }
  ];
  const [event] = findDrainageScreeningSequences(observations, {
    minimumDurationDays: 7, maximumDurationDays: 14, allowCropCycleEnd: true
  });
  assert.equal(event.sequenceType, "END_OF_SEASON_AMBIGUOUS");
  assert.equal(event.candidate, false);
});

test("regular 12-day schedule gives approximately D/12 single-observation opportunity away from edges", () => {
  const acquisitions = Array.from({ length: 101 }, (_, i) => at(i * 12));
  const p = acquisitionDetectionProbability(acquisitions, 7, { start: at(120), end: at(1080) });
  assert.ok(Math.abs(p - 7 / 12) < 0.015, "expected approximately 7/12, got " + p);
});

test("regular 6-day schedule gives near-certain at-least-one opportunity for a 7-day event", () => {
  const acquisitions = Array.from({ length: 201 }, (_, i) => at(i * 6));
  const p = acquisitionDetectionProbability(acquisitions, 7, { start: at(120), end: at(1080) });
  assert.ok(p > 0.99, "expected >0.99, got " + p);
});

test("at-least-two probability is not greater than at-least-one probability", () => {
  const acquisitions = Array.from({ length: 101 }, (_, i) => at(i * 12));
  const window = { start: at(120), end: at(1080) };
  const p1 = acquisitionDetectionProbability(acquisitions, 14, window);
  const p2 = acquisitionDetectionProbabilityAtLeastTwo(acquisitions, 14, window);
  assert.ok(p2 <= p1);
  assert.ok(p2 >= 0 && p2 <= 1);
});

test("WH-SYN-026 report regression: no dry-compatible observation means no candidate", () => {
  const observations = wh026.observations;
  assert.equal(observations.filter((o) => o.state === "dry_compatible").length, 0);
  assert.deepEqual(findDrainageScreeningSequences(observations, {
    minimumDurationDays: 7, maximumDurationDays: 14
  }), []);
  const signature1 = classifyTransition(observations[3], observations[4]);
  assert.equal(signature1.transition, "UNCLASSIFIED_CHANGE");
  assert.equal(signature1.candidate, false);
  const signature3 = classifyTransition(observations[12], observations[13]);
  assert.equal(signature3.transition, "UNCLASSIFIED_CHANGE");
  assert.equal(signature3.candidate, false);
  const opticalDrop = wh026.sentinel2_context.ndvi_p50_early - wh026.sentinel2_context.ndvi_p50_late;
  assert.ok(opticalDrop > 0.4);
  assert.match(wh026.sentinel2_context.interpretation, /senescence\/harvest confounder/);
  assert.equal(wh026.expected.candidate_count, 0);
});

test("7-, 10- and 14-day event observation opportunity at 12- and 6-day revisit", () => {
  const expected = {
    12: { 7: [7/12, 0], 10: [10/12, 0], 14: [1, 2/12] },
    6: { 7: [1, 1/6], 10: [1, 4/6], 14: [1, 1] }
  };
  for (const revisit of [12, 6]) {
    const acquisitions = Array.from({ length: 201 }, (_, i) => at(i * revisit));
    const window = { start: at(120), end: at(1080) };
    for (const duration of [7, 10, 14]) {
      const [expectedOne, expectedTwo] = expected[revisit][duration];
      const pOne = acquisitionDetectionProbability(acquisitions, duration, window);
      const pTwo = acquisitionDetectionProbabilityAtLeastTwo(acquisitions, duration, window);
      assert.ok(Math.abs(pOne - expectedOne) < 0.02, revisit + "d/" + duration + "d at least one: " + pOne);
      assert.ok(Math.abs(pTwo - expectedTwo) < 0.02, revisit + "d/" + duration + "d at least two: " + pTwo);
    }
  }
});
