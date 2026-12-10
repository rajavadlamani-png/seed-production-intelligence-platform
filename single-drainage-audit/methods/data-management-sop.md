# Data Management SOP — Single Drainage Audit Workbench

**Status:** draft SOP for VVB review. Project-specific monitoring-plan requirements take precedence where they are stricter.

## 1. Purpose and scope

Define how original field boundaries, satellite observations, rainfall context, field annotations, derived features, screening results and report artifacts are captured, processed, reviewed and preserved. The workbench provides screening and traceability; it does not independently establish a farmer's drainage action, subsurface soil dryness or carbon-credit eligibility.

## 2. Roles

- **Project administrator:** uploads original source records, supplies field/project identifiers, approves source corrections and exports.
- **Automated connector:** retrieves public provider data using server-side credentials and records request/response provenance.
- **Screening engine:** applies a frozen, versioned rule/model configuration.
- **Independent reviewer/VVB:** receives the evidence bundle or specifically authorized read-only access, performs spot checks and records review findings.
- **System operator:** maintains software versions, security controls and processing logs.

The initial deployment has one authorized project administrator. No additional upload accounts are enabled.

## 3. Source intake

1. Accept the original KML without editing it.
2. Compute SHA-256 before parsing.
3. Preserve the exact original file in the private evidence bucket.
4. Record original filename, uploader, UTC upload time, byte size, MIME type and hash.
5. Parse Polygon/MultiPolygon geometry; validate ring closure and coordinate ranges.
6. Validate polygon topology using PostGIS; compute area, bbox and vertex count from the stored geometry.
7. Assign an immutable boundary version. A correction creates a new version and does not overwrite the prior geometry.
8. Record the field code, crop, source-record village/district/state, project reference and synthetic/demo flag separately from the filename.

## 4. Provider data capture

For each provider request, retain:
- exact request body and connector version;
- provider endpoint and collection;
- request time and response time (UTC);
- HTTP status and request/correlation ID;
- original response body and SHA-256;
- product identifiers, acquisition/sensing timestamps and provider metadata;
- processing configuration, resampling, masking, units and aggregation interval;
- explicit missing/invalid/ambiguous metadata flags.

Do not label a statistical interval timestamp as an individual scene acquisition time. Do not attach relative-orbit metadata to Sentinel-1 observations unless the extraction route proves the observation belongs to that acquisition/orbit.

## 5. Processing and derived data

1. Preserve raw provider evidence separately from normalized observations.
2. Record exact units and any linear-to-dB conversion.
3. Retain pixel counts, valid-pixel fraction, no-data count and spread statistics.
4. Keep Sentinel-1 relative orbit, direction and platform series separate until cross-orbit normalization is validated.
5. For Sentinel-2, record SCL exclusions, valid-pixel coverage and resampling method. Masked pixels must not contribute artificial zero values.
6. Record CHIRPS pentad totals as the primary rainfall context. If daily CHIRPS is used, record whether it is rnl or sat and its disaggregation source; do not count it as independent daily station evidence.
7. Every derived record references the source observations, processing version and frozen configuration hash.

## 6. Screening configuration and model

1. A run references an immutable configuration version and model version.
2. Configuration hash and source-code hash are retained.
3. Any change to thresholds, feature definitions, state logic, date windows, orbit policy or grade rules creates a new version.
4. No unvalidated model may be run on a non-synthetic field. The database currently enforces this gate.
5. Synthetic-only tests are labelled as such and cannot be presented as field accuracy or independent validation.

## 7. Quality assurance and exception handling

The workbench records at least:
- geometry invalidity and small-field/mixed-pixel risk;
- acquisition interval gaps and unexpected revisit;
- orbit/platform mixing and unresolved acquisition attribution;
- noise-floor and low-signal concerns;
- valid-pixel coverage and cloud/shadow gaps;
- ambiguous, unmatched and vegetation-dominated observations;
- missing crop calendar or field annotations;
- rainfall temporal support and source limitations;
- location mismatch or unable-to-verify status;
- threshold/model sensitivity and unresolved alternatives.

For each exception, record the flag code, severity, observed value, expected range/threshold, rationale, reviewer decision and any override reason. Do not silently substitute or suppress an out-of-range value.

## 8. Independent verification and spot checks

The evidence package should enable a VVB to:
- retrieve the original KML and verify its SHA-256;
- inspect the source product names, timestamps and raw provider responses;
- reproduce the normalized observations and index calculations;
- inspect the frozen configuration, model card and source-code hash;
- rerun the screening sequence;
- compare field records, farmer logbooks and public datasets with remote-sensing results;
- independently spot-check selected fields and observations.

Public remote-sensing datasets are preferred. If proprietary data are introduced, the project proponent must ensure the VVB can access the data required for verification.

## 9. Export and integrity

Every report/export records:
- report reference and export UTC timestamp;
- authenticated user ID and application version;
- run ID, boundary version, model version and configuration version;
- data, configuration, manifest and final-file SHA-256 values;
- source manifest, provider versions and data coverage;
- exceptions, limitations, location status and review status.

The evidence bundle is immutable after export. A correction creates a new report version with a new hash and a link to the superseded export.

## 10. Privacy and IP logging

The current design stores masked client IP and approximate IP geolocation only. Full IP storage is withheld pending an approved privacy notice, purpose/retention decision and legal review. IP geolocation must be labelled approximate and must never be confused with field location.

## 11. Retention and change control

Retention periods must be set in the project's monitoring plan and privacy policy. Original source evidence, raw provider responses, processing logs, configurations, model cards, exceptions and report versions must remain available for the applicable project verification and record-retention period. Do not delete or overwrite evidence to correct a mistake.
