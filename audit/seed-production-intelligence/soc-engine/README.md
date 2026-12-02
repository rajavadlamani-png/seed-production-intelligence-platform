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

## Indicative change evidence

The prototype's practical change indicator is a field-level satellite vegetation-greenness trend derived from Copernicus Global Land Service NDVI observations (300 m, 10-daily, 2014–present, version 3). It is calculated from quality-screened annual medians and a Theil-Sen slope across annual summaries.

This is a **vegetation trend**, not a direct measurement or calibrated estimate of SOC change. NDVI can respond to crop type, crop calendar, irrigation, weather, fallow periods, land-cover change and sensor/product differences. The application must not convert NDVI slope to t C/ha, CO2e or carbon credits without a separate validated calibration/model.

Copernicus product reference: https://land.copernicus.eu/en/products/vegetation/normalised-difference-vegetation-index-v3-0-300m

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
