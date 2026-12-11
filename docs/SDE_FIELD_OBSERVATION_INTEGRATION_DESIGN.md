# ANVORA / Single Drainage Audit — SDE Date & Photograph Evidence Integration

**Status:** Revised design proposal  
**Target branch:** `sde-evidence-report-v2`  
**Scope:** Integrate the limited field evidence actually available for a Single Drainage Event (SDE) into the existing audit workbench. This replaces the earlier broad field-observation proposal.

## 1. Confirmed source evidence and scope

The available Damrudhi field evidence consists only of:

1. The date recorded for a Single Drainage Event for a field.
2. One or more timestamped photographs associated with that event.

No other field observations or measurements have been confirmed as available. The design must not assume or require narrative inspection reports, crop-stage records, water-level measurements, soil-moisture/VWC readings, rainfall records, irrigation logs, drainage-method descriptions, GPS tracks or voice notes.

The Damrudhi records are not yet consolidated. The platform should therefore support a controlled, minimal evidence intake when the source records are assembled. It should not fabricate missing values or delay the satellite workflow.

## 2. Existing application baseline

The current `/audit/` workbench already contains:

- Project and field registers.
- Field boundary versions and original KML preservation.
- Sentinel-1 acquisition-level observations.
- Sentinel-2 five-day composite observations.
- Audit runs and a PDF evidence report.

The browser code uses the audit-specific tables `audit_fields`, `audit_boundaries`, `audit_runs` and `audit_observations`. The dedicated audit Supabase schema, RLS and storage policies must be inspected before creating new tables or buckets. Do not assume that the root repository's general seed-production database is the same project.

### Authentication constraint

The existing `audit/app.js` enforces a single authorised user through `AUTHORIZED_USER_ID`. It is not yet a multi-user field-team application. Do not remove this check without designing and testing server-side roles, field access, RLS and storage policies. The first intake can remain administrator-operated if that is the approved pilot arrangement.

## 3. Minimal user experience

Add a focused navigation item: **SDE Field Evidence**.

### 3.1 Register

Show one row per field event with:

- Field code / Field ID
- Project reference
- Reported SDE date
- Number of photographs
- Photograph timestamp availability
- Evidence intake status
- Satellite audit run reference, when available

Allow filtering by project, field and SDE date. Do not add unrelated inspection categories or measurement fields.

### 3.2 Register an SDE event

The intake form should require only:

- Existing registered field
- Reported SDE date
- At least one original photograph, if photographs are available for that record

Generate a unique event reference. The person registering the record and the server-side registration timestamp are captured automatically from the authenticated session.

If the current source records have no photograph for an event, allow the date record to be saved with an explicit **photograph not supplied** status. Do not invent an image or block recording the known date.

### 3.3 Photograph handling

For each original photograph, preserve:

- Original file bytes
- Original filename
- SHA-256 hash
- Upload timestamp
- Uploader identity
- File type and size
- Capture timestamp, only if it can be reliably extracted from embedded metadata
- GPS coordinates, only if present in embedded metadata
- Metadata extraction status and method

The original image must never be overwritten or silently altered. Any preview, thumbnail, OCR result or metadata extraction is a derivative linked to the original file hash.

A timestamp visible within the photograph and a timestamp embedded in EXIF are different evidence types. If both exist, record them separately. Do not treat upload time as capture time. Do not infer that EXIF metadata is independently verified or tamper-proof.

## 4. Minimal conceptual data model

Final table and column names must follow inspection of the live dedicated audit database.

### 4.1 SDE event record

Conceptual table: `audit_sde_events`

- `id` UUID
- `field_id` FK to the existing audit field register
- `project_id` where applicable, validated against the field's project
- `event_ref` unique generated reference
- `reported_sde_date` date — exactly the date supplied in the source record
- `registered_at` server-generated timestamp
- `registered_by` authenticated user ID
- `source_record_reference` nullable, for the original register/file reference
- `photograph_status` (attached / not supplied / pending intake)
- `import_batch_id` nullable for future historical consolidation

Do not add event start time, event end time, drainage duration, water status or a narrative unless a source later supplies them.

### 4.2 Photograph evidence

Conceptual table: `audit_sde_photographs`

- `id` UUID
- `sde_event_id` FK
- `storage_path` private object path
- `original_filename`
- `mime_type`
- `file_size_bytes`
- `sha256`
- `uploaded_at` server timestamp
- `uploaded_by`
- `capture_timestamp_exif` nullable
- `visible_timestamp_text` nullable, only if separately transcribed/verified by a human
- `gps_latitude`, `gps_longitude` nullable, only if embedded in source
- `metadata_extraction_status`
- `metadata_extraction_method`

Keep original image bytes immutable. Store derived thumbnails or extracted metadata separately and retain their relationship to the original hash.

### 4.3 Historical import batch

When Damrudhi files are consolidated, create an import batch that preserves the original source file and hash, importer, import timestamp, source row/file reference, mapping version and row-level outcome. Stage and validate records before importing them into the event register. Do not assume a spreadsheet format before seeing the actual source.

## 5. Relationship to satellite evidence

Each SDE event is linked to its registered field. Satellite observations remain in their existing tables and are associated through the field and the relevant audit run.

The evidence view should place these items on a common timeline without conflating them:

- Reported SDE date (date-only unless source provides a time).
- Photograph capture timestamp from EXIF, if present.
- Timestamp visibly shown in the photograph, if separately recorded.
- Photograph upload timestamp.
- Sentinel-1 acquisition timestamps.
- Sentinel-2 five-day aggregation start and end dates.

For Sentinel-2, display the actual composite interval, not a fabricated single-scene timestamp.

The interface may show temporal proximity and discrepancies for review. It must not automatically conclude that a photograph proves drainage, that a reported event date is correct, or that a satellite transition independently confirms the event. Use neutral labels such as **temporally associated — review required**.

## 6. Audit trail and evidence integrity

- Preserve source SDE date as supplied; do not silently normalize or overwrite it.
- Preserve original photograph bytes and compute SHA-256 at intake.
- Keep reported event date, capture time and upload time distinct.
- Log event registration, photograph upload, metadata extraction, import and report generation.
- Corrections must be represented as traceable amendments or superseding records, not silent edits.
- Keep evidence in private storage with database-enforced access controls.
- Do not extend KML-specific data ownership or non-withdrawal terms to photographs or personal data without an explicit policy decision.

## 7. Revised report section

Add a concise **Field-Reported SDE and Photograph Register** to the existing audit report:

1. Field ID and boundary reference.
2. Reported SDE date and source reference.
3. Photograph inventory: filename, SHA-256, upload time and available capture metadata.
4. Timeline juxtaposing the reported date, photo timestamps and satellite observations.
5. Missing metadata, date conflicts and unresolved questions.
6. Clear statement that the register records supplied evidence; it is not itself an independent verification of drainage or methodology compliance.

## 8. Delivery sequence

### Phase 0 — Verify source and database
- Inspect the actual Damrudhi source records when provided.
- Inspect the dedicated audit Supabase schema, RLS and private storage policies.
- Confirm whether the pilot is administrator-only or requires field-user accounts.
- Finalize exact date semantics: whether the source date is described as event date, reported date or another label. Preserve the source's original label if ambiguous.

### Phase 1 — Minimal SDE evidence intake
- Add the SDE Field Evidence register.
- Register field + reported date.
- Upload and preserve original timestamped photographs.
- Compute hashes and extract available EXIF metadata without treating it as verified fact.
- Provide evidence detail and traceable audit history.

### Phase 2 — Satellite timeline and report
- Link the event to existing field satellite runs.
- Display reported date, photo timestamps and satellite acquisitions/composites on one timeline.
- Add the field evidence register to the PDF.
- Flag temporal mismatches and missing data for human review.

### Phase 3 — Historical Damrudhi consolidation
- Inspect the actual source files before designing import mappings.
- Preserve source files and row/file references.
- Stage, validate and reconcile records before import.
- Retain rejected/ambiguous records with reasons; never guess missing field IDs or dates.

## 9. Acceptance criteria

- An SDE event can be registered using only an existing field and the supplied SDE date.
- One or more original photographs can be linked to that event.
- A known SDE date can be retained even when a photograph has not yet been supplied.
- Original images are preserved privately and have verifiable hashes.
- EXIF capture time, visible timestamp and upload time are separate values.
- Missing metadata remains missing; the system does not infer it.
- Satellite data remains a separate evidence stream.
- The timeline exposes temporal associations and conflicts without asserting proof.
- Existing KML intake and Sentinel extraction continue to work unchanged.
- The report accurately describes the source and limitations of every evidence item.

## 10. Explicit exclusions

The current scope does **not** include:

- General-purpose field observation forms.
- Crop stage, crop health or agronomic inspection.
- New in-field soil-moisture, VWC or water-level measurements. Existing remote/model-derived soil-moisture context is covered separately in Section 12.
- Rainfall or irrigation records.
- GPS field walks or new boundary capture.
- Audio, voice notes or AI-generated field narratives.
- AI drainage classification or automatic SDE validation.
- Carbon-credit eligibility or methodology-compliance conclusions.

These can be considered only if actual source data and a validated protocol become available.


## 11. Remote rainfall context — separate environmental data layer

Remote rainfall may be retrieved for the registered field polygon and displayed in the SDE evidence report. It is **not a field observation**, is not entered by a field officer, and must not be stored in the SDE event or photograph records. It is a separate, externally sourced environmental-data stream linked to the field boundary version and report run.

### 11.1 Intended use

For each field polygon, calculate a polygon-level rainfall time series and contextual accumulations around the reported SDE date. The report may show:
- Daily polygon-average rainfall in millimetres.
- Cumulative rainfall over clearly labelled windows before and after the reported SDE date (for example, preceding 1, 3, 7 and 14 days).
- The daily series and cumulative totals on a chart, with the reported SDE date marked separately.
- Spatial resolution, product/version, time convention, data availability/latency, retrieval timestamp and quality/availability flags.

Use area-weighted zonal statistics over the grid cells intersecting the field polygon. Record the aggregation method and the number/fraction of valid cells. Do not imply that a coarse grid resolves rainfall at an individual plot or field scale. If the polygon is much smaller than a grid cell, explicitly label the result as a grid-based estimate representative of the surrounding area, not a field-gauge measurement.

### 11.2 Candidate data sources and selection

- **NASA GPM IMERG:** global precipitation estimates at 0.1° (roughly 10 km) and 30-minute native temporal resolution. Early/Late products support lower-latency use; Final is a later research/production product. Select the run appropriate to the report's purpose and record its version and run type. NASA documentation describes Early Run latency of about four hours and notes that Final is delayed while gauge data are incorporated. Do not mix run types in a time series without labelling them.
- **IMD daily gridded rainfall:** India-wide daily grid at 0.25° (roughly 25–28 km), with daily accumulation ending at 08:30 IST. This is a useful India-specific reference, but the Earth Engine catalogue states non-commercial availability and says commercial reproduction requires permission from IMD. Do not use it in a commercial report or production service until the applicable permission/licence is confirmed.
- **CHIRPS:** an additional 0.05° gridded rainfall dataset suitable for historical/seasonal context. Confirm the current version, latency, licence and exact temporal definition before production use.

A practical initial approach is to evaluate IMERG for the operational time series and assess CHIRPS as a secondary historical/context source. Use IMD only after rights for the intended use are confirmed. Dataset selection and production access must be validated before implementation; this design does not assert that credentials or API access are already configured.

### 11.3 Date alignment and calculations

Keep the reported SDE date as the source-supplied date. Each rainfall product has its own accumulation period and time convention. Store and display the product's actual interval and timezone/UTC convention; do not silently align a rainfall day to a calendar day if the product defines a different accumulation window.

For each event, calculate explicitly defined windows relative to the reported date. State whether the event date is included in each window. Do not infer rainfall at the exact event time from daily totals. If event time is unknown, use date-level comparisons only.

### 11.4 Provenance and data model

Use a separate conceptual data model, finalized only after the selected provider and implementation are confirmed:
- field_id and exact boundary_version_id used for extraction.
- Dataset/provider, product, version and processing run (e.g. IMERG Early/Late/Final).
- Grid resolution and native temporal interval.
- Observation interval start/end and time convention.
- Retrieval timestamp and source asset/request identifier.
- Polygon aggregation method, valid-cell count/coverage and returned statistic.
- Value, unit (mm) and quality/availability flags.
- Processing-code/version reference.

Retain enough provenance to reproduce the reported values. Do not write rainfall values into field-observation, SDE event or photograph tables.

### 11.5 Report presentation and interpretation

Add a separate report subsection titled **Remote Rainfall Context (Gridded Product)**. Present the daily series and selected cumulative windows with source, resolution, interval definition and caveats. Keep it visually and structurally distinct from **Field-Reported SDE and Photograph Register**.

Use neutral interpretation such as: “Gridded rainfall estimate for the field area during the stated period; contextual information only.” Do not state that rainfall proves drainage, proves ponding, validates the reported SDE date, or establishes field-level water conditions. Rainfall is not equivalent to standing water, soil moisture, runoff or drainage.

### 11.6 Acceptance criteria

- Rainfall is retrieved from an identified remote gridded dataset, not entered as a field observation.
- Each result is tied to the exact field boundary version used.
- Daily and cumulative values use documented accumulation intervals and units.
- Polygon aggregation and valid spatial coverage are recorded.
- Source/version, retrieval time, resolution and limitations appear in the report.
- Missing data and product latency are explicit; no values are interpolated or fabricated without a separately documented method.
- Rainfall remains a contextual data stream and is never treated as proof of an SDE.

**Recommended implementation:** verify the dedicated audit database and source format, then build the minimal event-date + original-photograph intake. Do not build a broader field data collection system around evidence that does not exist.


## 12. Historical soil-moisture / VWC context — reuse existing application APIs

The SDE platform should bring the available historical soil-moisture capability into the same field/event evidence view and PDF report. Do not introduce a new provider or a new field data-entry workflow for this phase.

### 12.1 Existing code capability verified

The existing general VWC daily-capture Edge Function already contains:

- An Open-Meteo Forecast API request for hourly `soil_moisture_9_to_27cm`.
- An Open-Meteo Historical Archive API request using `start_date`, `end_date`, `models=era5_land` and `daily=soil_moisture_7_to_28cm_mean`.
- A Sentinel-1 Statistics API request over a date range using the registered field boundary/bounds and daily aggregation intervals.
- A provisional Sentinel-1 VV/VH-to-soil-moisture alignment model, trained against the Open-Meteo ERA5-Land archive values when sufficient matched records exist.

This confirms that historical archive retrieval is already implemented in the general VWC capture function. It does **not** establish that the SDE workbench currently exposes a user-selectable historical date-range control or that the general VWC database is available to the dedicated audit Supabase project. Those integration points must be inspected before implementation.

### 12.2 Keep the data streams distinct

Display the following as separate series and identify the source on every chart, table and report page:

1. **Open-Meteo ERA5-Land historical soil-moisture reference:** daily `soil_moisture_7_to_28cm_mean`, returned for a coordinate rounded to two decimal places by the existing function. This is a gridded/model-derived reference estimate, not a field measurement and not a polygon-average extraction.
2. **Open-Meteo forecast soil moisture:** hourly `soil_moisture_9_to_27cm`. Keep forecast values visibly separate from historical archive values; do not splice forecast and archive series into one unlabeled continuous observation series.
3. **Sentinel-1 VV/VH:** actual radar backscatter statistics for the field boundary and available acquisition intervals. These are satellite observables, not VWC measurements.
4. **Sentinel-1 model-derived VWC:** provisional estimates from the existing VV/VH alignment model. Show only when the model is available and label the model version, training-pair count, training-field count and alignment RMSE. Do not label these values as measured VWC.
5. **Sentinel-2 indices, where already available in the SDE workbench:** show optical indices and their actual five-day composite intervals separately. They are vegetation/surface reflectance indicators, not direct soil-moisture measurements.

The existing archive function uses a point coordinate rounded to 0.01 degrees. Do not describe its output as polygon-average VWC. If a polygon-level spatial statistic is later required, it must be implemented using a source that returns spatially resolved cells/pixels and an explicit area-weighted zonal calculation, with valid-area coverage reported. Do not imply that the existing point archive request performs this calculation.

### 12.3 Scientific interpretation and limitations

- Preserve the provider's variable name, depth interval, model/source, units and returned grid metadata. Confirm the API response units before display; do not silently convert or relabel depth intervals.
- ERA5-Land archive soil moisture at 7–28 cm and the forecast variable at 9–27 cm are similar but not identical depth definitions. Show their depth labels separately and do not treat them as interchangeable without a documented harmonisation method.
- The archive value is a reanalysis/model estimate at a representative grid location. It is not a direct observation of the registered field's soil profile, ponding, standing water, drainage flow or water-table depth.
- Sentinel-1 VV/VH backscatter is affected by more than soil moisture, including vegetation structure, surface roughness, incidence/acquisition geometry and water conditions. It cannot independently prove drainage or quantify VWC without a validated calibration.
- The existing Sentinel-1 VWC alignment model uses ERA5-Land archive values as its reference target. Therefore the model output is not independent validation against in-situ ground truth. Report this dependency prominently; do not present the model and its ERA5-Land reference as two independent corroborating measurements.
- Record missing dates, missing acquisitions, cloud/quality gaps, invalid values, model unavailability and spatial coverage. Do not interpolate or fill gaps unless a separately documented method is approved and clearly labelled.
- Do not apply universal wet/dry or drainage thresholds as scientific conclusions. Any threshold must be justified for the soil, crop, depth, season and intended inference, and must be labelled as a screening criterion if not field-calibrated.
- A temporal association between a reported SDE date and a change in a remote estimate is a review signal only. It is not proof that drainage occurred or that the event date is correct.

### 12.4 Single SDE platform presentation

Add a **Soil Moisture & VWC Context** section to the existing SDE event detail and PDF report. It should include:

- Historical date-range selector linked to the SDE event and registered field.
- Daily ERA5-Land reference series, with source and 7–28 cm depth label.
- Sentinel-1 acquisition-level VV/VH series and actual acquisition dates.
- Provisional Sentinel-1 model-derived VWC series, only where model output exists.
- Forecast series in a visually separate panel/line, never merged silently with historical values.
- Event-date marker and clearly stated date windows before/after the reported SDE date.
- A compact data-quality/provenance table: provider, product/model, variable, depth, units, spatial reference/grid, temporal interval, retrieval time, valid/missing observations, model version and calibration dependency.

The report should interpret trends descriptively (for example, increase, decrease, stable or insufficient data) and explain what each indicator can and cannot support. It must not automatically classify the SDE as verified, successful or compliant.

### 12.5 Integration and security sequence

1. Confirm whether the SDE audit environment can securely access the existing VWC observations/function and whether the two Supabase projects are separate.
2. Reuse the existing Open-Meteo archive and Sentinel-1 extraction logic rather than creating a parallel provider implementation.
3. Add a date-range extraction path to the SDE workbench, using the existing field boundary and event date.
4. Persist source response/provenance and derived summaries in the SDE platform's approved data store only after its schema, RLS and access rules are inspected. Do not assume cross-project table access.
5. Generate the SDE PDF from the same stored extraction run so charts, tables and interpretation are reproducible.

### 12.6 Acceptance criteria

- Historical retrieval accepts a field and explicit start/end dates.
- The report identifies the existing Open-Meteo ERA5-Land archive as a model-derived point/grid reference, not polygon-average or ground-measured VWC.
- Sentinel-1 backscatter and model-derived VWC are separate, with the model's ERA5-Land calibration dependency disclosed.
- Forecast and historical data are not conflated.
- The event date is marked without implying causal proof.
- All charts and interpretations show data gaps, depth, units, temporal interval and provenance.
- No new field measurement fields or additional field data-entry burden are introduced.
- All historical evidence and report outputs remain within the SDE platform's access controls and audit trail.



## 13. Implementation record — 11 December 2026

The first integrated SDE event and historical-context implementation has been added to the development branch and the active single-drainage-audit Supabase project.

### 13.1 Implemented

- Added `audit_sde_events`, linked to the existing registered field and boundary version. The reported SDE date is a date-only field; an event can be registered without a photograph.
- Added `audit_sde_photographs` with original filename, MIME type, file size, original-file SHA-256, upload timestamp/uploader, optional EXIF capture time and GPS, metadata extraction status, and separately transcribed visible timestamp.
- Original JPEG, PNG and WebP bytes are stored in the existing private `audit-evidence` bucket. The bucket remains private and existing administrator-only storage policies are retained. The application does not rewrite or resize the preserved source image.
- Browser-side JPEG EXIF extraction records the camera-local timestamp without assuming a timezone. EXIF metadata is not tamper-proof. PNG/WebP images are preserved, but their EXIF extraction is not currently implemented.
- Added the secured `sde-moisture-context` Edge Function. It retrieves daily Open-Meteo ERA5-Land `soil_moisture_7_to_28cm_mean` and `precipitation_sum` for an explicit date range (maximum 365 days), and persists the returned series, request parameters, grid metadata, boundary reference, retrieval time, processing version and normalized-response SHA-256.
- Added SDE event intake and historical-context controls to the existing Satellite Evidence view. The report generator now includes event dates, photograph metadata, available original images, historical moisture/precipitation context, existing Sentinel-1 and Sentinel-2 observations, and any rainfall rows already linked to the audit run.

### 13.2 Current spatial and scientific limits

- ERA5-Land is sampled at the centroid of the first exterior ring of the registered geometry, rounded to 0.01 degree. For a MultiPolygon, this implementation currently uses the first polygon component only. The result is a representative grid reference, not a polygon-average, pixel-weighted zonal statistic or field measurement.
- The archive variable is at 7–28 cm. It must not be silently merged with the separate forecast variable at 9–27 cm.
- ERA5-Land soil moisture is a model-derived reference, not measured field VWC. The Sentinel-1 VWC alignment workflow uses ERA5-Land as its calibration reference; these are not independent corroborating measurements.
- The separate provisional Sentinel-1 model-derived VWC series is not transferred into this report yet. Its calibration and processing compatibility with the SDE Sentinel-1 extraction stream have not been validated. No synthetic replacement values are generated.
- The audit project's `audit_rainfall` table currently contains zero observations. The new ERA5-Land precipitation series is labelled as model-derived daily grid context; it is not represented as CHIRPS, a field rain gauge or a polygon-average rainfall measurement.
- Original image files remain in private storage. The PDF embeds up to eight JPEG/PNG images when each file is no larger than 4 MB; all photograph records and hashes remain listed even when an image is not embedded. WebP is retained in storage but not embedded in the PDF.

### 13.3 Deployment and acceptance status

- Additive database objects and the Edge Function are deployed to the active `single-drainage-audit` Supabase project. Existing field, boundary, run and observation records were not rewritten.
- Front-end files and migration/function source are versioned on branch `sde-evidence-report-v2`; the change is held in pull request #130. The production `main` branch has not been changed.
- Static page smoke tests and JavaScript syntax checks have passed on the latest tested commits. Full live workflow testing still requires the UI branch to be deployed and a signed-in administrator to submit a real SDE date/photo and run the historical retrieval.
