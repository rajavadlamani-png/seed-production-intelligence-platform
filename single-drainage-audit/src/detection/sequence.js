/**
 * Single Drainage Audit — deterministic temporal screening primitives.
 *
 * This module intentionally does not convert raw VV/VH values into physical
 * water states. A separately validated, versioned sensor-state model must
 * provide observation.state and observation.quality before this module runs.
 *
 * Satellite-inferred surface signature only; never proof of drainage or
 * subsurface soil dryness.
 */

export const DEFAULT_SCREENING_WINDOW = Object.freeze({
  minimumDays: 7,
  maximumDays: 14,
  configurationStatus: "ENGINEERING_PROPOSAL_NOT_METHODOLOGY_PRESCRIBED"
});

const DAY_MS = 86_400_000;

function validDate(value) {
  const n = Date.parse(value);
  if (!Number.isFinite(n)) throw new TypeError(`Invalid observation timestamp: ${value}`);
  return n;
}

function daysBetween(a, b) {
  return (validDate(b) - validDate(a)) / DAY_MS;
}

function mergeIntervals(intervals) {
  const sorted = intervals
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (!last || interval[0] > last[1]) merged.push([...interval]);
    else last[1] = Math.max(last[1], interval[1]);
  }
  return merged;
}

/**
 * Probability that a randomly-started D-day event, fully contained in the
 * monitoring window, intersects >=1 actual acquisition. Event start is
 * uniform over [first acquisition, last acquisition - D].
 *
 * This is an acquisition-sampling opportunity, not classifier accuracy.
 */
export function acquisitionIntersectionProbability(acquisitionTimes, durationDays) {
  if (!Array.isArray(acquisitionTimes) || acquisitionTimes.length < 2) return null;
  if (!Number.isFinite(durationDays) || durationDays <= 0) {
    throw new RangeError("durationDays must be positive");
  }

  const times = [...new Set(acquisitionTimes.map(validDate))].sort((a, b) => a - b);
  if (times.length < 2) return null;
  const first = times[0];
  const last = times[times.length - 1];
  const start = first - durationDays * DAY_MS;
  const end = last - durationDays * DAY_MS;
  const denominator = end - start;
  if (denominator <= 0) return null;

  const windows = mergeIntervals(times.map(t => [
    Math.max(start, t - durationDays * DAY_MS),
    Math.min(end, t)
  ]));
  const covered = windows.reduce((sum, [a, b]) => sum + (b - a), 0);
  return Math.max(0, Math.min(1, covered / denominator));
}

/**
 * Gap-weighted acquisition sampling opportunity under a steady-state random
 * event-start phase assumption. At-least-two is the opportunity to obtain
 * two acquisitions within the event, not a claim that two observations prove
 * continuity. For irregular schedules this is an interval-weighted summary.
 */
export function acquisitionSamplingOpportunity(acquisitionTimes, durationDays) {
  if (!Array.isArray(acquisitionTimes) || acquisitionTimes.length < 2) return null;
  if (!Number.isFinite(durationDays) || durationDays <= 0) {
    throw new RangeError("durationDays must be positive");
  }
  const times = [...new Set(acquisitionTimes.map(validDate))].sort((a, b) => a - b);
  const gaps = times.slice(1).map((t, i) => (t - times[i]) / DAY_MS);
  const totalDays = gaps.reduce((sum, gap) => sum + gap, 0);
  if (totalDays <= 0) return null;
  const atLeastOne = gaps.reduce((sum, gap) => sum + Math.min(durationDays, gap), 0) / totalDays;
  const atLeastTwo = gaps.reduce((sum, gap) =>
    sum + Math.min(Math.max(durationDays - gap, 0), gap), 0) / totalDays;
  return {
    assumption: "Steady-state random event-start phase; gap-weighted approximation for the supplied acquisition schedule.",
    durationDays,
    acquisitionGapsDays: gaps,
    probabilityAtLeastOneObservation: Math.max(0, Math.min(1, atLeastOne)),
    probabilityAtLeastTwoObservations: Math.max(0, Math.min(1, atLeastTwo)),
    interpretation: "Sampling opportunity only; not classifier accuracy, event probability, or proof of continuous conditions."
  };
}

/**
 * Detects a candidate sequence only from already-classified observations.
 *
 * Accepted states:
 *   wet              observed water/flood-compatible state
 *   dry_compatible   modelled non-inundation-compatible surface signature
 *   vegetated        vegetation-dominated / water state indeterminate
 *   ambiguous        overlapping/borderline state
 *   unclassified     no defensible state
 *
 * The caller must pass an explicit cropCycleEnd flag backed by a dated
 * planting/harvest record. The function does not infer harvest from NDVI.
 */
export function screenDrainageSequences(observations, options = {}) {
  const minimumDays = options.minimumDays ?? DEFAULT_SCREENING_WINDOW.minimumDays;
  const maximumDays = options.maximumDays ?? DEFAULT_SCREENING_WINDOW.maximumDays;

  if (!Number.isFinite(minimumDays) || !Number.isFinite(maximumDays) ||
      minimumDays < 1 || maximumDays < minimumDays) {
    throw new RangeError("Invalid duration window");
  }
  if (!Array.isArray(observations) || observations.length < 2) {
    return { finding: "Not supported", reason: "Insufficient observations", candidates: [], unclassifiedChanges: [] };
  }

  const rows = observations.map(row => ({ ...row, _time: validDate(row.acquiredAt) }))
    .sort((a, b) => a._time - b._time);
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]._time === rows[i - 1]._time) {
      throw new Error("Duplicate acquisition timestamps must be resolved before screening");
    }
  }

  const candidates = [];
  const unclassifiedChanges = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].state !== "wet") continue;

    let j = i + 1;
    while (j < rows.length && rows[j].state !== "wet") j++;
    const segment = rows.slice(i + 1, j);
    const dryRows = segment.filter(r => r.state === "dry_compatible");
    if (!dryRows.length) {
      const senescenceObservation = segment.find(r =>
        r.state === "vegetated" &&
        (options.senescenceWindows || []).some(window =>
          r._time >= validDate(window.from) && r._time <= validDate(window.to)
        )
      );
      if (senescenceObservation) {
        candidates.push({
          status: "end_of_season_ambiguous",
          reason: options.senescenceWindows.find(window =>
            senescenceObservation._time >= validDate(window.from) &&
            senescenceObservation._time <= validDate(window.to)
          )?.reason || "Vegetation-dominated transition overlaps a configured senescence window; not classified as mid-season drainage.",
          precedingWetAt: rows[i].acquiredAt,
          firstDryCompatibleAt: null,
          lastDryCompatibleAt: null,
          followingWetAt: null,
          minimumObservedDays: 0,
          maximumPossibleDays: null,
          dryObservationCount: 0,
          cropStageUnknown: options.cropCalendarAvailable !== true,
          evidenceType: "phenology_context_not_drainage_evidence"
        });
      } else if (segment.some(r => ["unclassified", "ambiguous", "vegetated"].includes(r.state))) {
        const next = segment[0] ?? null;
        const vvDeltaDb = Number.isFinite(rows[i].vv) && Number.isFinite(next?.vv)
          ? next.vv - rows[i].vv : null;
        const vhDeltaDb = Number.isFinite(rows[i].vh) && Number.isFinite(next?.vh)
          ? next.vh - rows[i].vh : null;
        const bothChannelsDecreased = vvDeltaDb !== null && vhDeltaDb !== null &&
          vvDeltaDb < 0 && vhDeltaDb < 0;
        unclassifiedChanges.push({
          before: rows[i].acquiredAt,
          after: next?.acquiredAt ?? null,
          label: "Unclassified or vegetation-dominated change — not a drainage candidate",
          vvDeltaDb,
          vhDeltaDb,
          qualityFlags: bothChannelsDecreased
            ? ["POSSIBLE_FLOODING_DIRECTION_OR_NOISE_FLOOR_EFFECT"]
            : [],
          interpretation: bothChannelsDecreased
            ? "VV and VH both decreased. This is not a dry-compatible observation; a flooding-direction change or possible noise-floor effect is an alternative explanation, not a drainage finding."
            : "The next observation is not dry-compatible; this transition is not a drainage finding."
        });
      }
      continue;
    }

    const firstDry = dryRows[0];
    const lastDry = dryRows[dryRows.length - 1];
    const interrupted = segment.some(r => r.state !== "dry_compatible");
    const minimumObservedDays = Math.max(0, daysBetween(firstDry.acquiredAt, lastDry.acquiredAt));
    const nextWet = rows[j] ?? null;
    const endOfCycle = !nextWet && options.cropCycleEnd === true;
    if (endOfCycle && !options.cropCycleEndAt) {
      throw new Error("cropCycleEndAt is required when cropCycleEnd is true");
    }
    const maximumPossibleDays = nextWet
      ? Math.max(0, daysBetween(rows[i].acquiredAt, nextWet.acquiredAt))
      : endOfCycle
        ? Math.max(0, daysBetween(rows[i].acquiredAt, options.cropCycleEndAt))
        : null;

    let status = "insufficient_temporal_evidence";
    let reason = "Dry-compatible observations do not establish the minimum duration bound.";
    if (endOfCycle) {
      status = "end_of_season_ambiguous";
      reason = "Dry-compatible observations occur at the recorded crop-cycle end; not classified as mid-season drainage.";
    } else if (interrupted) {
      status = "interrupted_by_uncertain_observation";
      reason = "An ambiguous, unclassified or vegetation-dominated observation interrupts the dry-compatible run; continuity is not established.";
    } else if (!nextWet) {
      status = "open_sequence";
      reason = "No subsequent wet observation or verified crop-cycle end; duration remains open.";
    } else if (minimumObservedDays > maximumDays) {
      status = "duration_outside_window";
      reason = "Minimum observed dry-compatible span already exceeds the configured maximum duration.";
    } else if (minimumObservedDays >= minimumDays && maximumPossibleDays !== null && maximumPossibleDays <= maximumDays) {
      status = "candidate_sequence";
      reason = "The minimum observed dry-compatible span meets the configured lower bound and the maximum possible duration is within the configured upper bound; followed by re-wetting.";
    } else if (minimumObservedDays >= minimumDays && maximumPossibleDays !== null && maximumPossibleDays > maximumDays) {
      status = "duration_upper_bound_exceeds_window";
      reason = "The minimum observed span meets the lower bound, but the maximum possible duration exceeds the configured upper bound.";
    }

    candidates.push({
      status,
      reason,
      precedingWetAt: rows[i].acquiredAt,
      firstDryCompatibleAt: firstDry.acquiredAt,
      lastDryCompatibleAt: lastDry.acquiredAt,
      followingWetAt: nextWet?.acquiredAt ?? null,
      minimumObservedDays,
      maximumPossibleDays,
      durationWindowDays: { minimumDays, maximumDays },
      dryObservationCount: dryRows.length,
      ambiguousOrUnclassifiedCount: segment.filter(r => ["ambiguous", "unclassified"].includes(r.state)).length,
      evidenceType: "satellite_inferred_surface_signature"
    });
    i = Math.max(i, j - 1);
  }

  const hasCandidate = candidates.some(c => c.status === "candidate_sequence");
  const finding = hasCandidate ? "Possible" : "Not supported";
  return { finding, candidates, unclassifiedChanges, limitations: [
    "Satellite-inferred surface signature only; not proof of drainage.",
    "No subsurface soil-moisture or water-table conclusion is made.",
    "Duration bounds use actual acquisition timestamps; no daily interpolation."
  ] };
}
