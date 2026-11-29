# Methods note — Single Drainage Audit Workbench

**Version:** 0.1.0-draft  
**Status:** engineering design / synthetic-tested only  
**Intended use:** organize and screen evidence relevant to possible surface-water recession in rice fields.  
**Prohibited use:** standalone proof of drainage, soil dryness, water-table depth, farmer action, methane reduction, VCU quantification, or methodology compliance.

## 1. Methodology relationship

Verra VM0051, Improved Management in Rice Production Systems, version 1.1, is the primary methodology reference selected for this rice water-management use case. Verra lists v1.1 as active since 14 July 2026. Verra's VCS Version 5 effective-date notice states that most Version 5 requirements become mandatory from 1 July 2027, with project-specific transition provisions. The applicable program version and template family must therefore be selected from the project's start date, request dates, registration status and applicable transition rules.

This software does not implement the full VM0051 methodology and does not establish that a project is eligible. Before use for a named project, an authorised methodology specialist and the project's VVB must map each required monitoring parameter, frequency, instrument, QA/QC requirement, sampling design, record-retention requirement and calculation to the project's approved project description and monitoring plan.

## 2. Measurement vocabulary

- **Surface-water / inundation indicator:** a remote-sensing observation that may be sensitive to open water or wet surface conditions.
- **Dry-compatible surface signature:** a model interpretation consistent with reduced detectable surface water. It is not a measurement of subsurface soil moisture.
- **Soil below saturation / water-table depth:** not established by Sentinel-1 and Sentinel-2 indices alone.
- **Observed span:** elapsed time between first and last dry-compatible satellite observations. It does not prove continuous conditions between acquisitions.
- **Possible event window:** interval bounded by the last preceding wet-compatible observation and the first following wet-compatible observation. It is not a precise event date.
- **Acquisition probability:** probability that the actual acquisition schedule would intersect an event under a stated random-start assumption. It is not the probability that an event occurred.

## 3. Evidence streams

### Sentinel-1
Retain product identifier/name, platform, sensing start/end time, relative orbit, pass direction, polarisation, acquisition mode, incidence-angle metadata where available, provider processing options, geometry, valid-pixel count, coverage, distribution statistics and raw response. Keep orbit/pass series separate until a documented normalization procedure is validated. Do not treat 10 m output pixel spacing as 10 m effective spatial resolution: Sentinel-1 IW GRD high-resolution products have approximately 20 x 22 m spatial resolution and 10 x 10 m pixel spacing.

### Sentinel-2
Retain product/acquisition identity, sensing time, processing level, scene metadata, SCL/cloud/shadow mask version, valid-pixel count and percentage, polygon-level coverage, and per-index distributions. NDVI/NDMI/NDRE/EVI/SAVI are not water-level measurements. NDWI/MNDWI may be evaluated as surface-water indicators, but thresholds must be locally tested and canopy/soil effects documented. Scene-level cloud percentage is not a substitute for field-level cloud/shadow screening.

### Rainfall
CHIRPS v3 Final pentad totals are the registered primary rainfall context source, with CC BY 4.0 attribution. GPM IMERG Final is retained as an independent gridded comparison stream, not as a field gauge. The database source register also records daily RNL values derived from ERA5 ratios and daily SAT values derived from IMERG Late V07 ratios to partition pentad totals. Those daily labels are derived allocations, are not independent daily station observations, and do not represent uniform local-day measurement windows. For retrospective evidence, retain pentad totals as the primary temporal support; only use derived daily allocations with their method and limitations visibly recorded. Never make a field-scale rainfall claim from these grid products. Preserve dataset version, grid cell, temporal support, units, access date, source hash and citation. No rainfall threshold is frozen.

### Crop calendar and field records
Planting, transplanting, irrigation, drainage, rainfall, harvest and crop-stage dates must retain source, author, timestamp and supporting record. Missing crop-calendar data must be explicit and restrict interpretation. User-entered records are not silently treated as independently verified.

## 4. Observation-state model

Each acquisition is assigned one of:
- wet/flood-compatible
- dry-compatible surface signature
- vegetation-dominated
- transitional
- ambiguous
- unclassified
- invalid / insufficient coverage

The state engine consumes calibrated per-state scores from a separately versioned observation model. The sequence engine does not invent VV/VH or optical thresholds. If state scores are absent, below the configured acceptance threshold, too close to one another, or marked borderline, the observation is ambiguous/unclassified and cannot count as dry-compatible.

The existing fixed VV/VH reference bands are legacy exploratory rules only. They are not adopted as validated classification thresholds.

## 5. Candidate sequence logic

A candidate sequence requires:
1. A wet/flood-compatible observation before the dry-compatible run.
2. At least one dry-compatible observation; ambiguous, unclassified and vegetation-only observations cannot satisfy this condition.
3. A subsequent wet/flood-compatible observation, or an explicit crop-cycle-end boundary. Crop-cycle-end cases are labelled end-of-season and are not treated as mid-season drainage.
4. The possible duration window must intersect the configured screening window.

The sequence reports:
- preceding wet observation time;
- first and last dry-compatible observation times;
- following wet observation time, if present;
- observed dry-compatible span (first to last dry-compatible acquisition);
- possible event-window bounds (last preceding wet to first following wet);
- acquisition schedule detection probability.

A single dry-compatible acquisition has zero observed span. It cannot establish a continuous 7-day condition. No daily interpolation is performed. Duration bounds are observation bounds, not proof of continuous field condition.

## 6. Acquisition-schedule probability

For a proposed duration D and an actual acquisition schedule, calculate the proportion of possible event start times for which one or more acquisitions would fall within the D-day interval. The implementation uses the union of valid event-start intervals and explicitly assumes a uniformly random event start over the declared analysis window.

The result describes observation opportunity only. It does not estimate event likelihood, classification accuracy or compliance. Edge handling and analysis-window definition are recorded with the result. A separate probability for at least two acquisitions is calculated where requested.

## 7. Evidence grades

Grades are: Not supported, Possible, Probable and Satellite-consistent. The production grade policy is intentionally capped at **Possible** until local calibration, independent reference observations, and project-specific methodology/VVB mapping are complete. Higher grades must not be enabled merely because two correlated satellite products agree. Independent evidence means independently sourced measurements or records with documented independence.

A location mismatch, synthetic/demo designation, unresolved geometry issue, or material provenance failure blocks suitability for evidence use regardless of the satellite score.

## 8. Quality controls

At minimum, evaluate:
- polygon validity, CRS, area and geometry hash;
- field area and mixed-pixel risk relative to sensor effective resolution;
- actual acquisition timestamp and interval;
- relative orbit, pass, platform and incidence-angle consistency;
- valid-pixel count and percentage;
- thermal-noise / low-signal warnings where supported by source metadata;
- cloud/shadow masking and optical coverage;
- ambiguous, borderline and unclassified observations;
- missing crop calendar;
- rainfall data gaps and grid representativeness;
- polygon vs inward-buffer sensitivity;
- location match and source version;
- model/configuration version and hash.

A summary may say no quality flags only after every applicable check has been evaluated. Missing checks are NOT_EVALUATED, not PASS.

## 9. Pre-registration and reproducibility

Before a run, freeze:
- methodology reference and project applicability status;
- model and rule versions;
- thresholds, margins, windows and grade policy;
- permitted orbit/pass handling;
- geometry and pixel coverage rules;
- rainfall and optical data source versions;
- date range and crop-calendar inputs.

Canonicalize and hash the configuration. Store raw provider responses, normalized observations, source file hashes, code version, run timestamp, authenticated actor and output hashes. A rerun with changed parameters creates a new run; it does not overwrite prior evidence.

## 10. Limitations

Satellite observations are affected by canopy, crop stage, soil texture, surface roughness, incidence geometry, mixed pixels, cloud/shadow, acquisition gaps and processing choices. Small fields may be substantially affected by mixed pixels. A missing satellite signature does not prove wetness or dryness. A surface-water indicator does not establish soil moisture below the surface or water-table depth. Remote sensing does not independently establish that a farmer carried out a drainage operation.

## 11. Validation status

This v0.1 document and its software tests are not scientific validation. Required next validation steps include independent field reference observations, spatial/temporal holdouts, confusion matrices, false-positive/false-negative assessment, sensitivity analysis, independent reviewer sign-off, and VVB review of the project-specific monitoring plan mapping.
