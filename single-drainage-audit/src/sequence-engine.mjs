/**
 * Deterministic temporal sequence utilities.
 * This module does not infer physical states from raw VV/VH or optical values.
 * It consumes calibrated state probabilities from a separately validated model.
 */
const DAY_MS = 86400000;
const STATES = ["wet_compatible", "dry_compatible", "vegetation_dominated", "transitional"];

function asTime(value, label) {
  const n = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(n)) throw new TypeError("Invalid " + label);
  return n;
}

function validateProbabilityMap(probabilities) {
  if (!probabilities || typeof probabilities !== "object" || Array.isArray(probabilities)) {
    throw new TypeError("stateProbabilities must be an object");
  }
  const entries = STATES.map((state) => [state, Number(probabilities[state] ?? 0)]);
  if (entries.some(([, value]) => !Number.isFinite(value) || value < 0 || value > 1)) {
    throw new RangeError("State probabilities must be finite values between 0 and 1");
  }
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  if (total <= 0) throw new RangeError("At least one state probability must be positive");
  return entries.map(([state, value]) => [state, value / total]).sort((a, b) => b[1] - a[1]);
}

export function classifyObservation(observation, config) {
  if (!observation || !config) throw new TypeError("Observation and config are required");
  if (observation.valid === false || observation.validPixelCount === 0) {
    return { ...observation, state: "invalid", stateConfidence: null, classificationReason: "invalid_or_no_valid_pixels" };
  }
  if (observation.borderline === true) {
    return { ...observation, state: "ambiguous", stateConfidence: null, classificationReason: "within_configured_borderline_margin" };
  }
  const minProbability = Number(config.minimumStateProbability);
  const minMargin = Number(config.minimumTopTwoProbabilityMargin);
  if (!Number.isFinite(minProbability) || minProbability <= 0 || minProbability > 1 ||
      !Number.isFinite(minMargin) || minMargin < 0 || minMargin > 1) {
    return { ...observation, state: "unclassified", stateConfidence: null, classificationReason: "validated_classification_thresholds_not_configured" };
  }
  let ranked;
  try { ranked = validateProbabilityMap(observation.stateProbabilities); }
  catch {
    return { ...observation, state: "unclassified", stateConfidence: null, classificationReason: "missing_or_invalid_state_probabilities" };
  }
  const best = ranked[0];
  const second = ranked[1];
  const margin = best[1] - (second?.[1] ?? 0);
  if (best[1] < minProbability || margin < minMargin) {
    return { ...observation, state: "ambiguous", stateConfidence: best[1], classificationReason: "low_confidence_or_overlapping_states" };
  }
  return { ...observation, state: best[0], stateConfidence: best[1], classificationReason: "configured_probability_rule" };
}

export function classifyTransition(previous, next) {
  if (!previous || !next) throw new TypeError("Both observations are required");
  if (previous.state !== "wet_compatible") {
    return { transition: "NOT_A_WET_EXIT", candidate: false };
  }
  if (next.state === "dry_compatible") {
    return { transition: "DRY_COMPATIBLE_ENTRY", candidate: false, reason: "A dry-compatible entry alone does not establish a persistent sequence." };
  }
  if (next.state === "unclassified" || next.state === "ambiguous" || next.state === "invalid") {
    return { transition: "UNCLASSIFIED_CHANGE", candidate: false, reason: "An unclassified or ambiguous exit from a wet-compatible state is not a drainage candidate." };
  }
  if (next.state === "vegetation_dominated") {
    return { transition: "VEGETATION_DOMINANCE_CHANGE", candidate: false, reason: "Vegetation-dominated change is not a dry-compatible surface-water observation." };
  }
  return { transition: "OTHER_CHANGE", candidate: false };
}

function mergeIntervals(intervals) {
  if (!intervals.length) return [];
  const sorted = intervals.map(([a, b]) => [Math.min(a, b), Math.max(a, b)]).sort((x, y) => x[0] - y[0]);
  const merged = [sorted[0]];
  for (const interval of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (interval[0] <= last[1]) last[1] = Math.max(last[1], interval[1]);
    else merged.push(interval);
  }
  return merged;
}

function unionLength(intervals) {
  return mergeIntervals(intervals).reduce((sum, [a, b]) => sum + Math.max(0, b - a), 0);
}

export function acquisitionDetectionProbability(acquisitionTimes, durationDays, window) {
  const duration = Number(durationDays);
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError("durationDays must be positive");
  const start = asTime(window.start, "window.start");
  const end = asTime(window.end, "window.end");
  const latestStart = end - duration * DAY_MS;
  if (latestStart <= start) throw new RangeError("Observation window must be longer than the event duration");
  const acquisitions = [...new Set(acquisitionTimes.map((x) => asTime(x, "acquisition time")))]
    .filter((t) => t >= start && t <= end).sort((a, b) => a - b);
  if (!acquisitions.length) return 0;
  const intervals = acquisitions.map((t) => [Math.max(start, t - duration * DAY_MS), Math.min(latestStart, t)]);
  return Math.max(0, Math.min(1, unionLength(intervals) / (latestStart - start)));
}

export function acquisitionDetectionProbabilityAtLeastTwo(acquisitionTimes, durationDays, window) {
  const duration = Number(durationDays);
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError("durationDays must be positive");
  const start = asTime(window.start, "window.start");
  const end = asTime(window.end, "window.end");
  const latestStart = end - duration * DAY_MS;
  if (latestStart <= start) throw new RangeError("Observation window must be longer than the event duration");
  const acquisitions = [...new Set(acquisitionTimes.map((x) => asTime(x, "acquisition time")))]
    .filter((t) => t >= start && t <= end).sort((a, b) => a - b);
  const intervals = [];
  for (let i = 0; i < acquisitions.length; i++) {
    for (let j = i + 1; j < acquisitions.length; j++) {
      if (acquisitions[j] - acquisitions[i] <= duration * DAY_MS) {
        intervals.push([Math.max(start, acquisitions[j] - duration * DAY_MS), Math.min(latestStart, acquisitions[i])]);
      }
    }
  }
  return Math.max(0, Math.min(1, unionLength(intervals) / (latestStart - start)));
}

export function findDrainageScreeningSequences(observations, config) {
  const minDays = Number(config?.minimumDurationDays);
  const maxDays = Number(config?.maximumDurationDays);
  if (!Number.isFinite(minDays) || !Number.isFinite(maxDays) || minDays <= 0 || maxDays < minDays) {
    throw new RangeError("A valid configured duration window is required");
  }
  const sorted = observations.map((o) => ({ ...o, _time: asTime(o.sensedAt, "sensedAt") }))
    .sort((a, b) => a._time - b._time);
  const output = [];
  let i = 0;
  while (i < sorted.length) {
    if (sorted[i].state !== "dry_compatible") { i++; continue; }
    const dryStart = i;
    while (i + 1 < sorted.length && sorted[i + 1].state === "dry_compatible") i++;
    const dryEnd = i;
    const preceding = [...sorted.slice(0, dryStart)].reverse().find((o) => o.state === "wet_compatible");
    const following = sorted.slice(dryEnd + 1).find((o) => o.state === "wet_compatible");
    const cycleEnd = sorted.slice(dryEnd + 1).find((o) => o.state === "crop_cycle_end");
    const cropCycleEnd = !following && config.allowCropCycleEnd === true && Boolean(cycleEnd);
    const dryFirst = sorted[dryStart];
    const dryLast = sorted[dryEnd];
    const observedSpanDays = (dryLast._time - dryFirst._time) / DAY_MS;
    const possibleStart = preceding?._time ?? null;
    const possibleEnd = following?._time ?? (cropCycleEnd ? cycleEnd._time : null);
    const possibleWindowDays = possibleStart !== null && possibleEnd !== null
      ? (possibleEnd - possibleStart) / DAY_MS : null;
    const intersectsDurationWindow = possibleWindowDays !== null &&
      possibleWindowDays >= minDays && observedSpanDays <= maxDays;
    const endOfSeason = Boolean(cropCycleEnd);
    const reasons = [];
    if (!preceding) reasons.push("no_preceding_wet_compatible_observation");
    if (!following && !cropCycleEnd) reasons.push("no_following_wet_observation_or_crop_cycle_end");
    if (observedSpanDays < minDays) reasons.push("observed_dry_span_does_not_establish_minimum_duration");
    if (endOfSeason) reasons.push("end_of_season_sequence_not_mid_season_drainage");
    output.push({
      sequenceStart: dryFirst.sensedAt,
      sequenceEnd: dryLast.sensedAt,
      precedingWetAt: preceding?.sensedAt ?? null,
      followingWetAt: following?.sensedAt ?? null,
      cropCycleEndAt: cropCycleEnd ? cycleEnd.sensedAt : null,
      observedDryCompatibleSpanDays: observedSpanDays,
      possibleEventWindowDays: possibleWindowDays,
      dryObservationCount: dryEnd - dryStart + 1,
      sequenceType: endOfSeason ? "END_OF_SEASON_AMBIGUOUS" : "MID_SEASON_SCREENING",
      candidate: Boolean(intersectsDurationWindow && preceding && (following || cropCycleEnd) && !endOfSeason),
      provisionalGrade: intersectsDurationWindow && preceding && (following || cropCycleEnd) && !endOfSeason ? "Possible" : "Not supported",
      reasons,
      statement: "Satellite screening only; observations do not prove continuous non-inundation, soil dryness or farmer drainage activity."
    });
    i++;
  }
  return output;
}

export function summarizeObservationStates(observations) {
  return observations.reduce((summary, observation) => {
    const key = observation.state || "unclassified";
    summary[key] = (summary[key] || 0) + 1;
    return summary;
  }, {});
}
