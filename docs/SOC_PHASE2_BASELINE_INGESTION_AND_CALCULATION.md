# Soil Carbon Intelligence — Phase 2 baseline ingestion and calculation

## Scope

This phase establishes a provider-neutral ingestion contract and a deterministic, unit-explicit calculation component for a 0–30 cm baseline. It does not fetch SoilGrids data, call external APIs, alter the SDE audit, run RothC, calculate annual change, or make carbon-credit claims. Baseline values must be labelled **modelled estimate — not laboratory verified**.

## Ingestion contract

The ingestion adapter must preserve both the provider-native response and a normalized representation. Each baseline record must retain:

- assessment ID and immutable field-boundary version ID;
- provider, product, dataset/version, retrieval timestamp and source reference;
- native grid-cell/pixel resolution and spatial support;
- source geometry or cell identifier, spatial aggregation method and coverage fraction;
- native depth intervals and native units for every property;
- SOC concentration, bulk density, coarse-fragment property and clay where supplied;
- uncertainty values and provider uncertainty semantics, without converting them into confidence percentages;
- transformation/version identifiers and a content hash for the source payload.

The adapter must fail closed when units, depth bounds, spatial resolution or uncertainty semantics are missing or ambiguous. It must not silently substitute a regional average, infer bulk density, treat missing coarse fragments as zero, or claim that a coarse grid is a field measurement. Phase 1 tables store provenance and normalized depth-layer properties; a future migration may add payload/object-storage references after storage policy and retention are reviewed.

## Spatial interpretation

The source native resolution must be displayed. If a field is smaller than a source grid cell, the baseline is a grid-supported estimate associated with the field polygon, not a true field-scale observation. Record valid source-cell coverage and aggregation rule. Do not upsample a coarse source and describe it as finer-resolution information.

## Layer harmonisation

The calculator accepts contiguous, non-overlapping layers that exactly cover 0–30 cm. It does not interpolate partial layers, extrapolate below 30 cm, or fill gaps. If a source has intervals such as 0–5, 5–15 and 15–30 cm, retain those intervals. If provider layers do not cover 0–30 cm, retain raw evidence but withhold stock calculation until a reviewed harmonisation method exists.

Required normalized units:
- SOC concentration: g C/kg fine earth;
- bulk density: g dry soil/cm³, with fine-earth/whole-soil basis documented;
- depth: cm;
- coarse fragments: volume fraction from 0 to 1. A mass fraction is not accepted by this calculator.

## Baseline stock calculation

For each layer:

SOC stock (t C/ha) = SOC concentration (g/kg) × bulk density (g/cm³) × layer thickness (cm) × 0.1 × (1 − coarse-fragment volume fraction)

The coarse-fragment multiplier is applied only when the supplied fraction is explicitly volume-based and the SOC concentration/bulk-density basis is compatible with that correction. If coarse fragments are not applicable, the adapter must explicitly mark coarseFragmentCorrection as NOT_APPLICABLE; missing data must not be silently interpreted as zero.

The implementation is soc/baseline-calculation.js. It validates numeric ranges, fixed 0–30 cm scope, full contiguous coverage, layer ordering, overlap/gap conditions and coarse-fragment convention. It returns per-layer stocks and a 0–30 cm total in t C/ha. It does not estimate missing values or propagate provider uncertainty into a numeric interval.

## Worked arithmetic test vector

Illustrative values only:

- 0–10 cm: 8 g/kg SOC, 1.3 g/cm³ bulk density, 0.10 coarse-fragment volume fraction → 9.36 t C/ha.
- 10–30 cm: 6 g/kg SOC, 1.4 g/cm³ bulk density, 0.05 coarse-fragment volume fraction → 15.96 t C/ha.
- 0–30 cm total → 25.32 t C/ha.

This verifies arithmetic and units only. It is not a measured field baseline or a validation of any provider product.

## Validation gates before provider ingestion is enabled

1. Confirm selected provider current access method, licence, dataset version and native resolution.
2. Confirm each property definition, depth interval, units and uncertainty semantics from provider documentation.
3. Confirm whether bulk density is fine-earth or whole-soil basis.
4. Confirm coarse-fragment property is volume-based and compatible with correction; otherwise withhold calculation or use a separately reviewed method.
5. Verify layer coverage and spatial coverage against field boundary.
6. Compare outputs against independently prepared reference calculations and preserve test vectors.
7. Record provider version, adapter version, calculation version and source-payload hash for reproducibility.
8. Keep baseline status separate from model-validation status; arithmetic passing does not validate source data.

## Explicit exclusions

- No direct SOC retrieval from Sentinel-1 or Sentinel-2.
- No claim that satellite reflectance measures subsoil SOC at 0–30 cm.
- No RothC pool initialisation or annual SOC change in this phase.
- No laboratory replacement claim.
- No carbon-credit eligibility, additionality, permanence, leakage or verification determination.
- No production database migration or deployment is authorised by this phase.

## Next decision gate

Before a live provider adapter is built, select and approve the baseline dataset/provider and confirm its current field-level access/licence and property conventions. Until then, the module accepts only explicitly normalized, validated layer inputs.
