# Model Card — SDE Temporal Sequence Screening v0.1.1

| Attribute | Value |
|---|---|
| Model key | `sde-temporal-sequence-screening` |
| Version | `0.1.1` |
| Model type | Deterministic rule-based sequence screen |
| Registry ID | `d11a8509-f4b8-4d32-a336-0971ce50f30f` |
| Status | `SYNTHETIC_TESTED` |
| Source-code SHA-256 | `587f629ce36c1bed0388e715b411f1afb749b6899cd3ca963b83fb6ac74679af` |
| Validation fixture | WH-SYN-026 legacy report regression fixture |
| Fixture SHA-256 | `e155c8ae3098cee894d214aec5b39fa1689aa64de5ca15e995238f544c2b02d3` |
| Sample observations | 15 |
| Validation result | `SYNTHETIC_TEST_ONLY` |

## Intended use

Screening for a satellite-observable surface-water recession and non-inundation-compatible temporal sequence in rice fields. The engine is designed to reject unclassified wet-band exits, single dry-looking observations, interrupted dry runs and end-of-season transitions as mid-season drainage candidates.

## Prohibited uses

This version must not be used to assert:
- proof of a farmer's drainage action;
- subsurface soil dryness or water-table depth;
- methane reduction or carbon-credit quantity;
- Verra methodology compliance or VVB acceptance;
- field-level accuracy, sensitivity, specificity or predictive probability.

## Inputs and feature relevance

| Feature | Role |
|---|---|
| Actual acquisition timestamp | Orders observations and establishes temporal bounds; no daily interpolation |
| Per-observation state | Core input from a separate sensor-state classifier; thresholds are not locally calibrated |
| VV median (dB) | Descriptive backscatter-change diagnostic only |
| VH median (dB) | Descriptive backscatter-change diagnostic only |
| Senescence window | Identifies phenology-related ambiguity; not drainage evidence |
| Crop-calendar availability | Missing crop calendar is explicitly recorded and limits interpretation |

The model does not assume that drainage always increases or decreases VV/VH. The sign of a change is descriptive and alternative explanations must be evaluated.

## Sequence logic

1. A preceding wet-compatible state is required.
2. Every intervening observation in a qualifying run must be dry-compatible.
3. A single dry-compatible observation cannot establish duration.
4. Minimum observed duration is first-to-last dry-compatible acquisition.
5. Maximum possible duration is bounded by the preceding wet and following wet observations.
6. A qualifying mid-season sequence requires re-wetting after the dry run and duration bounds inside the configured 7–14-day engineering window.
7. A crop-cycle-end or senescence-overlapping transition is labelled end-of-season ambiguous.
8. Unclassified or vegetation-dominated transitions are not drainage candidates.

The 7–14-day window is an engineering pilot configuration, not a VM0051-prescribed duration.

## Synthetic validation result

WH-SYN-026 fixture:
- 15 Sentinel-1 observations.
- 0 observations matched the legacy paired dry-like band.
- 0 drainage candidates.
- Signature 1: VV change -3.5164 dB and VH change -7.5764 dB; both channels decreased. Flagged as a possible flooding-direction or noise-floor alternative, not drainage.
- Signature 3: end-of-season ambiguous due late-season NDVI/NDMI decline and missing crop calendar.
- Overall finding: Not supported.

This test demonstrates that the known wet-band-exit defect is not reproduced on this synthetic fixture. It is not physical ground truth and does not estimate accuracy.

## Validation gaps

- No independent field reference data.
- No spatial holdout or spatial cross-validation.
- No locally calibrated sensor-state thresholds.
- No verified Sentinel-1 acquisition/orbit isolation.
- Sentinel-2 SCL/dataMask provider behaviour still requires integration testing.
- No false-positive rate across a representative batch of real fields.
- No independent VVB review.

## Release gate

The database prevents this model from being used on non-synthetic fields. A future model version must be independently validated against suitable reference data, preferably using spatial holdout/cross-validation, before its status can be changed to `INDEPENDENTLY_VALIDATED`.
