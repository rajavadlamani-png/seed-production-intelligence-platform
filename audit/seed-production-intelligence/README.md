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

## SOC prototype analytical design

- Annual reporting scope, 0–30 cm depth.
- OpenLandMap-soildb 30 m mean SOC-density baseline, area-weighted to the registered KML polygon, with a 95% valid-coverage gate and no-data safeguards.
- Copernicus Global Land Service NDVI 300 m, 10-daily, version 3 is the selected satellite source for an indicative vegetation-greenness trend.
- The annual NDVI trend calculator is implemented using quality-screened annual medians and a Theil-Sen slope. Synthetic tests are authored but have not been executed.
- Copernicus NDVI V3 source contract is now documented in `soc-engine/copernicus-ndvi.js`: confirmed BYOC collection ID, band scale/offset and no-data values, QFLAG/NOBS quality screening, and a geometry-scoped Process API request builder. Source-specific tests are authored but not executed.
- End-to-end retrieval is still pending: Sentinel Hub BYOC/Process access is authenticated, so a secure server-side token broker/proxy is required. No client secret is stored in the browser or repository, and no proxy has been deployed.
- Field/pixel spatial aggregation, provenance persistence and browser integration remain pending. Reports state this clearly and do not report an SOC-change number until this pipeline is connected.
- NDVI is contextual vegetation evidence only. It is not converted into SOC stock change, t C/ha, CO2e or carbon-credit quantities.
- KML is the only user-provided field input. No crop-cover, residue, plant-carbon, FYM or open-pan evaporation questionnaire is part of the prototype.
- NASA POWER and SoilGrids adapters remain optional supporting source components, not mandatory RothC readiness gates.

## Not yet implemented or activated

- SOC SQL migration is committed as a draft only; it has not been applied to Supabase.
- OpenLandMap baseline browser execution remains unverified against live STAC/COG CORS and HTTP range support.
- Copernicus NDVI authenticated retrieval, server-side token broker/proxy, field-area aggregation, persistence and report-centre integration remain to be implemented and live-tested.
- SOC-specific tests are authored but have not been executed.
- No RothC execution, calibrated SOC-change output, sequestration, CO2e or carbon-credit eligibility is produced.
- End-to-end live integration test against the SOC tables and report centre remains pending.

## Preservation boundary

All new development files are under `/audit/seed-production-intelligence/`. Existing files directly under `/audit/` are not modified.
