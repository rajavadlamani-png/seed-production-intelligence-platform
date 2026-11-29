import test from "node:test";
import assert from "node:assert/strict";
import { acquisitionIntersectionProbability, acquisitionSamplingOpportunity, screenDrainageSequences } from "../src/detection/sequence.js";

const obs = states => states.map(([day, state]) => ({
  acquiredAt: `2026-06-${String(day).padStart(2, "0")}T05:30:00Z`,
  state
}));

test("wet to unclassified is not a drainage candidate", () => {
  const result = screenDrainageSequences(obs([[1,"wet"],[7,"unclassified"],[13,"wet"]]));
  assert.equal(result.candidates.length, 0);
  assert.equal(result.unclassifiedChanges.length, 1);
});

test("one dry-compatible observation cannot establish a 7-day duration", () => {
  const result = screenDrainageSequences(obs([[1,"wet"],[7,"dry_compatible"],[13,"wet"]]));
  assert.equal(result.candidates[0].status, "insufficient_temporal_evidence");
  assert.equal(result.candidates[0].minimumObservedDays, 0);
});

test("two dry-compatible acquisitions spanning seven days followed by wet is a candidate", () => {
  const result = screenDrainageSequences(obs([[5,"wet"],[7,"dry_compatible"],[14,"dry_compatible"],[15,"wet"]]));
  assert.equal(result.candidates[0].status, "candidate_sequence");
  assert.equal(result.finding, "Possible");
  assert.equal(result.candidates[0].minimumObservedDays, 7);
});

test("end of crop cycle is labelled ambiguous, not mid-season drainage", () => {
  const result = screenDrainageSequences(obs([[1,"wet"],[7,"dry_compatible"],[14,"dry_compatible"]]), {
    cropCycleEnd: true,
    cropCycleEndAt: "2026-06-20T00:00:00Z"
  });
  assert.equal(result.candidates[0].status, "end_of_season_ambiguous");
});

test("acquisition-intersection probability for regular 12-day revisit and 7-day event is about 7/12", () => {
  const p = acquisitionIntersectionProbability([
    "2026-06-01T00:00:00Z","2026-06-13T00:00:00Z","2026-06-25T00:00:00Z","2026-07-07T00:00:00Z"
  ], 7);
  assert.ok(p > 0.57 && p < 0.60);
});

test("uncertain observation interrupts a dry-compatible run", () => {
  const result = screenDrainageSequences(obs([[1,"wet"],[7,"dry_compatible"],[10,"unclassified"],[14,"dry_compatible"],[20,"wet"]]));
  assert.equal(result.candidates[0].status, "interrupted_by_uncertain_observation");
});

test("sampling opportunity distinguishes one acquisition from two", () => {
  const times = ["2026-06-01","2026-06-13","2026-06-25","2026-07-07"].map(d => d+"T00:00:00Z");
  const seven = acquisitionSamplingOpportunity(times, 7);
  const fourteen = acquisitionSamplingOpportunity(times, 14);
  assert.ok(Math.abs(seven.probabilityAtLeastOneObservation - 7/12) < 1e-9);
  assert.equal(seven.probabilityAtLeastTwoObservations, 0);
  assert.equal(fourteen.probabilityAtLeastOneObservation, 1);
  assert.ok(Math.abs(fourteen.probabilityAtLeastTwoObservations - 2/12) < 1e-9);
});

test("6-day revisit yields higher opportunity for a 7-day event than 12-day revisit", () => {
  const sixDay = ["2026-06-01","2026-06-07","2026-06-13","2026-06-19"].map(d => d+"T00:00:00Z");
  const twelveDay = ["2026-06-01","2026-06-13","2026-06-25","2026-07-07"].map(d => d+"T00:00:00Z");
  const p6 = acquisitionSamplingOpportunity(sixDay,7);
  const p12 = acquisitionSamplingOpportunity(twelveDay,7);
  assert.equal(p6.probabilityAtLeastOneObservation,1);
  assert.ok(Math.abs(p6.probabilityAtLeastTwoObservations - 1/6) < 1e-9);
  assert.ok(Math.abs(p12.probabilityAtLeastOneObservation - 7/12) < 1e-9);
  assert.equal(p12.probabilityAtLeastTwoObservations,0);
});

test("12-day revisit, 10-day event: one observation opportunity is 10/12, two-observation opportunity is zero", () => {
  const times = ["2026-06-01","2026-06-13","2026-06-25","2026-07-07"].map(d => d+"T00:00:00Z");
  const p = acquisitionSamplingOpportunity(times, 10);
  assert.ok(Math.abs(p.probabilityAtLeastOneObservation - 10/12) < 1e-9);
  assert.equal(p.probabilityAtLeastTwoObservations, 0);
});
