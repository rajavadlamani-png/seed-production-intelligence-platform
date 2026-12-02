# ANVORA SOC Audit Engine — prototype scope

## User workflow

1. Register a project and upload the original KML boundary.
2. Calculate an indicative 0–30 cm SOC baseline from the OpenLandMap-soildb spatial layer.
3. Assess historical vegetation greenness over the same KML boundary using a system-sourced satellite time series.
4. Present the vegetation trend alongside the SOC baseline as contextual evidence.
5. Generate a report with source dates, spatial resolution, valid coverage, provenance, assumptions and limitations.

KML is the only user-provided field input. No manual crop, irrigation, residue, FYM, soil-lab or management measurements are requested for this prototype.

## Baseline

OpenLandMap-soildb SOC density is used as the spatial baseline. The 30 m mean asset is area-weighted against the registered KML polygon in an equal-area projection. The minimum valid coverage remains 95%; no-data areas are not extrapolated. The 120 m p16/p84 layers are contextual source uncertainty only, not field-level confidence intervals.

Stock conversion for the stated 0–30 cm layer:

`SOC stock (t C/ha) = SOC density (kg C/m³) × 0.30 m × 10`

The exact STAC item, temporal metadata, asset href, source and processing hashes, valid coverage and geometry are retained.

## Indicative change evidence — Copernicus NDVI V3

Selected source: **Copernicus Land Monitoring Service (CLMS) Global NDVI 300 m, 10-daily, Version 3**.

- Temporal coverage: 21 January 2014 to present (subject to current product availability).
- Nominal spatial resolution: approximately 300 m.
- BYOC collection ID: `6303088f-3c19-4967-9038-119267c6d090`.
- Sentinel Hub data type: `byoc-6303088f-3c19-4967-9038-119267c6d090`.
- The product's official V3 evalscript uses NDVI and `dataMask`.
- NDVI decoding from source digital number: `DN × (1/250) − (2/25)`, equivalent to `DN × 0.004 − 0.08`.
- The official V3 evalscript excludes NDVI DN values 252, 253, 254 and 255, and pixels where `dataMask = 0`.

The implemented source contract in `copernicus-ndvi.js` builds a geometry-scoped Statistics API request using the official collection ID, DN decoding and NoData policy. The earlier speculative QFLAG/NOBS bit-screening has been removed; no undocumented QFLAG interpretation is applied. Source-specific tests are authored but not executed.

**Backend source code is now prepared, but not deployed.** `supabase/functions/copernicus-ndvi/index.ts` is an authenticated Supabase Edge Function source file. It validates the existing administrator's Supabase JWT, keeps Copernicus OAuth client credentials server-side, obtains an access token, and calls the Statistics API. It is designed for `verify_jwt = true` and allows the GitHub Pages app origin. It processes at most 366 days per call; longer histories must be split into yearly requests. The function has not been deployed and its required Copernicus secrets have not been independently confirmed in the project configuration.

The Statistics API returns per-dekad pixel-sample statistics for the submitted polygon. These are not exact area-weighted pixel-intersection statistics. The function records valid sample counts and flags low sample support; it does not convert NoData counts into a field-area coverage percentage. Small fields may have very few 300 m samples and must be interpreted cautiously, not filled from a centroid or neighbouring land.

The existing annual-median / Theil–Sen calculator is a trend summariser only. It must receive verified field-level observations after the authenticated retrieval and spatial aggregation stages are completed. Until then, no satellite trend is reported as processed.

This is a **vegetation trend**, not a direct measurement or calibrated estimate of SOC change. NDVI can respond to crop type, crop calendar, irrigation, weather, fallow periods, land-cover change and sensor/product differences. The application must not convert NDVI slope to t C/ha, CO2e or carbon credits without a separate validated calibration/model.

Official references:
- Copernicus product documentation: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/clms/bio-geophysical-parameters/vegetation/vegetation-indices/ndvi_global_300m_10daily_v3.html
- Product User Manual, NDVI 300 m V3.0, Issue I1.00, 26 November 2025: https://land.copernicus.eu/en/technical-library/product-user-manual-normalised-difference-vegetation-index-300m-version-3/
- STAC catalogue product listing: https://documentation.dataspace.copernicus.eu/APIs/STAC.html

## Explicitly out of scope for this prototype

- RothC simulation and its full monthly management-input readiness gate.
- Requests for open-pan evaporation, crop-residue quantities, plant/root carbon inputs, FYM or other manual management data.
- Carbon-credit eligibility, verified removals, CO2e issuance or audit assurance.
- Any claim that a change in NDVI is numerically equivalent to SOC stock change.

These inputs may be required for a scientifically complete SOC-change model. They are not requested from the user in this KML-only prototype and are not silently imputed.

## Quality and interpretation

- SOC baseline: provisional spatial model estimate, not a field laboratory measurement.
- NDVI change indicator: remote-sensing vegetation trend, not soil-carbon change.
- If fewer than three annual summaries meet the minimum valid-observation count, the trend is reported as insufficient data.
- The report must show the actual data period, product version, valid observation count, field coverage and data-quality limitations.
- Edge Function deployment, secure secret verification, live Copernicus requests, database migration, full-history orchestration, persistence and browser/report testing remain pending. The report-centre source integration is present but inactive until the function and migration are deployed.
- Source contract tests have been authored but have not yet been executed in this environment.
