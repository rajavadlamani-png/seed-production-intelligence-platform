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

const WH_SYN_026 = [
  ["2026-06-11",-8.5003,-18.5655],
  ["2026-06-23",-12.3119,-20.9853],
  ["2026-06-30",-10.4962,-20.0773],
  ["2026-07-12",-9.3688,-17.1156],
  ["2026-07-24",-12.8852,-24.6920],
  ["2026-08-05",-6.9060,-14.6654],
  ["2026-08-17",-8.4617,-15.1569],
  ["2026-08-29",-8.5869,-16.1444],
  ["2026-09-10",-11.1601,-16.3581],
  ["2026-09-22",-9.1482,-14.5784],
  ["2026-10-04",-12.5559,-15.6761],
  ["2026-10-16",-11.2813,-17.6747],
  ["2026-10-28",-11.4652,-16.1950],
  ["2026-11-09",-10.3801,-13.6357],
  ["2026-11-21",-6.9029,-12.7453]
];

function legacyBandState(vv, vh) {
  const bands = [
    { name: "flooded", vv: [-18,-15], vh: [-24,-21] },
    { name: "dry", vv: [-16,-13], vh: [-22,-19] },
    { name: "wet", vv: [-12,-8], vh: [-18,-15] },
    { name: "vegetated", vv: [-10,-6], vh: [-16,-12] }
  ];
  const matches = bands.filter(b => vv >= b.vv[0] && vv <= b.vv[1] && vh >= b.vh[0] && vh <= b.vh[1]);
  if (matches.length > 1) return "ambiguous";
  if (!matches.length) return "unclassified";
  if (matches[0].name === "dry") return "dry_compatible";
  if (matches[0].name === "vegetated") return "vegetated";
  return "wet";
}

test("WH-SYN-026 produces no drainage candidate and labels signature 3 end-of-season ambiguous", () => {
  const observations = WH_SYN_026.map(([date,vv,vh]) => ({
    acquiredAt: date + "T00:00:00Z",
    state: legacyBandState(vv,vh),
    vv,
    vh
  }));
  const result = screenDrainageSequences(observations, {
    minimumDays: 7,
    maximumDays: 14,
    cropCalendarAvailable: false,
    senescenceWindows: [{
      from: "2026-10-28T00:00:00Z",
      to: "2026-11-21T23:59:59Z",
      reason: "Late-season NDVI/NDMI decline is consistent with senescence/harvest; crop calendar is unavailable, so the transition is ambiguous."
    }]
  });
  assert.equal(observations.some(o => o.state === "dry_compatible"), false);
  assert.equal(result.finding, "Not supported");
  assert.equal(result.candidates.some(c => c.status === "candidate_sequence"), false);
  assert.equal(result.candidates.some(c => c.status === "end_of_season_ambiguous"), true);
  const signature1 = result.unclassifiedChanges.find(c => c.before.startsWith("2026-07-12"));
  assert.ok(signature1);
  assert.ok(Math.abs(signature1.vvDeltaDb - (-3.5164)) < 0.0001);
  assert.ok(Math.abs(signature1.vhDeltaDb - (-7.5764)) < 0.0001);
  assert.ok(signature1.qualityFlags.includes("POSSIBLE_FLOODING_DIRECTION_OR_NOISE_FLOOR_EFFECT"));
  assert.match(signature1.interpretation, /not a dry-compatible observation/);
});
