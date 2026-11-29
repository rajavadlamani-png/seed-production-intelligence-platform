import test from "node:test";
import assert from "node:assert/strict";
import { acquisitionIntersectionProbability, screenDrainageSequences } from "../src/detection/sequence.js";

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
  const result = screenDrainageSequences(obs([[1,"wet"],[7,"dry_compatible"],[14,"dry_compatible"],[20,"wet"]]));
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
