# ANVORA Audit Workbench

## Development branch

`soc-audit-workbench-dev`

Production deployment is intentionally not performed from this branch.

## Entry point

`/audit/seed-production-intelligence/`

## Implemented in this development phase

- Audit selection: Single Drainage, SOC, or Both.
- Combined or separate report preference when Both is selected.
- Shared administrator sign-in using the existing authorised Single Drainage account/session.
- On page load, revalidates and reuses the existing `sda_session` from `/audit/` when opened in the same browser tab and origin; otherwise prompts for sign-in. The same configured `AUTHORIZED_USER_ID` check applies.
- Existing project selection and optional project registration.
- KML-only field intake: no manual field attributes, Excel/CSV, photos, GPS visits or mobile data capture.
- Original KML preservation in the existing private evidence bucket.
- Browser-side SHA-256, Polygon/MultiPolygon parsing and geometry preview.
- Automatic field reference from KML metadata, or from the source hash when KML has no field code.
- Versioned boundary registration using the existing PostGIS validation trigger and authoritative area calculation.
- Immutable audit-event record including the same Data Governance, Preservation & Ownership acknowledgement used by the Single Drainage Workbench.
- SOC request schema migration draft, linked to the shared project/field/boundary and optionally to an SDE run.
- SOC report generator and report centre.
- Separate report path uses the existing Single Drainage PDF generator plus the SOC PDF generator.
- Combined PDF composition retains distinct Single Drainage and SOC evidence sections; the existing SDE generator and workbench are not modified.

## SOC analytical design carried into this branch

- Annual assessment, 0–30 cm.
- OpenLandMap-soildb SOC density baseline.
- 30 m mean SOC-density asset, area-weighted by KML/pixel intersection.
- Minimum 95% valid-data coverage; lower coverage blocks the baseline result.
- Provider p16/p84 uncertainty assets are 120 m and must remain separately labelled; do not invent 30 m uncertainty.
- RothC is a candidate model for annual modelled change, subject to input-source and local validation gates.
- KML is the only user-provided field input. Climate, soil, vegetation and other model inputs must be system-sourced and provenance-recorded.

## Not yet implemented or activated

- SOC SQL migration has been committed as a draft only; it has not been applied to Supabase.
- The report centre now includes an administrator-triggered OpenLandMap baseline run using the registered KML boundary. It saves the area-weighted 30 m mean-layer result and processing/source provenance to the SOC baseline table. This browser-side run is gated by the SOC database migration and depends on live browser ESM, STAC/COG CORS and HTTP range support; it remains unverified until a live test.
- The report centre now includes a fail-closed RothC input-readiness assessment. It checks the expected static and 12-month inputs, units, source URI, SHA-256, quality status, duplicate periods and basic value ranges, then records missing inputs and limitations against the model-run record. A separate NASA POWER adapter retrieves monthly rainfall and mean air temperature for the previous complete calendar year, using a representative KML-derived point coordinate; it persists source provenance and explicit missing values. This is not a field-polygon climate average. A SoilGrids WCS adapter retrieves the 250 m clay mean layers at 0–5, 5–15 and 15–30 cm, applies area-weighted KML/pixel intersections, depth-weights the three means to 0–30 cm and blocks coverage below 95%. Both adapters remain unverified against live provider CORS/response metadata. Neither adapter fills open-pan evaporation or management-derived carbon inputs, and RothC execution remains unimplemented.\n- Live system-side monthly input adapters, field-area aggregation, validated initial carbon-pool derivation and RothC model execution remain unimplemented.
- End-to-end live integration test against the SOC tables and report centre.

The SOC engine includes a versioned RothC input contract and deterministic test fixtures. NASA POWER is only a candidate for monthly rainfall and temperature; its polygon aggregation and parameter mapping are not connected. ISRIC currently reports the SoilGrids REST API paused. Copernicus NDVI is retained as supporting vegetation evidence only, not as verified plant cover, residue input or manure data. The input contract is described in the SOC engine README.\n\nThe static workbench HTML now declares a version-pinned import map for the SOC engine's browser dependencies using esm.sh. This is a documented no-build ESM delivery approach, but still requires live browser/CORS verification. The engine is not yet wired to the intake workflow or a server-side processing job. The frontend handles a missing SOC table by preserving the KML first and clearly reporting that SOC request registration is pending. It does not claim that an SOC analysis or report has been generated. Report buttons remain disabled until the required saved SOC baseline and completed model outputs exist; a combined report also requires a completed SDE run.

## Preservation boundary

All new development files are under `/audit/seed-production-intelligence/`. Existing files directly under `/audit/` are not modified.
