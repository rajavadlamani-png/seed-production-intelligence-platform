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
- Existing project selection and optional project registration.
- KML-only field intake: no manual field attributes, Excel/CSV, photos, GPS visits or mobile data capture.
- Original KML preservation in the existing private evidence bucket.
- Browser-side SHA-256, Polygon/MultiPolygon parsing and geometry preview.
- Automatic field reference from the KML hash when a matching boundary does not already exist.
- SOC request record creation through the new SOC-specific table contract.
- Existing Single Drainage Workbench remains the destination for the SDE extraction and its existing PDF report.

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
- OpenLandMap COG download/window read and polygon-intersection processing.
- System-side monthly RothC inputs and model execution.
- SOC PDF report generation.
- Combined PDF composition and separate SOC/SDE report orchestration.
- End-to-end live integration test against the SOC tables.

The frontend handles a missing SOC table by preserving the KML first and clearly reporting that SOC request registration is pending. It does not claim that an SOC analysis or report has been generated.

## Preservation boundary

All new development files are under `/audit/seed-production-intelligence/`. Existing files directly under `/audit/` are not modified.
