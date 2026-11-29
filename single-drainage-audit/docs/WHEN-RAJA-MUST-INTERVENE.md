# Owner intervention register

The owner does not need to approve routine engineering choices. The following are the only planned intervention gates.

## Intervention required before real-field audit runs

1. Upload the pilot KML files to the standalone workbench and confirm which are synthetic/demo versus real field boundaries.
2. Supply or confirm field identity, village, district, state, crop, season, planting/transplanting date and harvest/crop-cycle-end date. These facts cannot be inferred safely from filenames or polygon geometry.
3. Supply the applicable project's approved Project Description and Monitoring Plan, or confirm that this workbench is initially a non-project-specific research/pilot tool.
4. Identify the intended VVB/project methodology applicability basis if the report is to be used in a named carbon project.

## Intervention required before final evidence thresholds are frozen

5. Provide independent field-reference observations if available (water level / field inundation / irrigation-drainage log / field photographs with time and location). Without reference observations, the model remains exploratory and grade-capped.
6. Review any agronomic crop-stage windows proposed from the project calendar. The system can ingest dates, but cannot invent field-specific planting/harvest history.

## Intervention required before production or public deployment

7. Approve production deployment of the revised Cloudflare Workers. Existing Workers and secrets will not be changed without this explicit approval.
8. Approve any paid data provider, paid geocoding, paid boundary source or service that could incur charges. Current design uses no newly approved paid provider.
9. Obtain legal/privacy review before collecting and retaining full client IP addresses or using personal data for approximate IP geolocation. Default design should avoid storing full IP unless the retention purpose, notice, access and retention period are approved.
10. Obtain legal review of copyright/licensing language and any statement implying VVB acceptance or Verra compliance.

## No intervention required for

- Choosing the database schema and code organization.
- Implementing deterministic validation and unit tests.
- Keeping orbits separate until normalization is demonstrated.
- Preserving original files and hashing source evidence.
- Adding quality flags and provenance fields.
- Maintaining draft-only status until release gates pass.
- Using CHIRPS v3 as contextual rainfall only, with attribution and licence metadata, subject to source validation.

## Current owner action

**None required immediately.** Continue with schema reconciliation and non-production engineering. The next owner intervention will be requested only when the real pilot evidence and project-specific monitoring documents are needed.
