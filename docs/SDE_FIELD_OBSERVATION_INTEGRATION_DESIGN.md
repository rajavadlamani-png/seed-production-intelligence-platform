# ANVORA / Single Drainage Audit — Field Observation & Evidence Integration Design

**Status:** Design proposal  
**Target branch:** `sde-evidence-report-v2`  
**Scope:** Add a structured field-observation register to the existing `/audit/` workbench without changing the live `main` branch or existing satellite extraction behaviour.

## 1. Purpose

The Damrudhi field observations are not yet consolidated. The platform must therefore support prospective capture now and controlled historical import later.

The feature will connect three separately identifiable evidence streams:

1. **Satellite evidence:** existing Sentinel-1 acquisition observations and Sentinel-2 P5D composites.
2. **Field evidence:** observations entered by authorised field personnel, with optional photographs, documents, GPS and voice-note transcription.
3. **Auditor evidence:** independent review, discrepancy notes, assessment and sign-off.

The platform may show temporal or spatial relationships between these streams. It must not automatically treat one stream as validation of another.

## 2. Existing application baseline reviewed

The current audit interface already provides:

- Administrator authentication and a dedicated audit Supabase configuration.
- Project register, field register and immutable KML boundary versions.
- Original KML preservation, SHA-256 hash, geometry preview and location status.
- Satellite extraction through the existing Sentinel-1 and Sentinel-2 edge functions.
- Saved audit runs and acquisition/composite observations.
- A PDF report generator with explicit scientific limitations.

The current browser code reads `audit_fields`, `audit_boundaries`, `audit_runs` and `audit_observations`, and stores original KML objects in the private `audit-evidence` bucket. The README describes this as a dedicated Single Drainage Audit Supabase project. The root repository's general Supabase migrations must not be assumed to be the schema source for that separate project.

**Implementation constraint:** before adding SQL, inspect the live dedicated audit project's schema, policies, storage rules and migration history. Do not infer that root-level seed-production tables are available to the audit project.



### Authentication constraint discovered during code review

The current `audit/app.js` contains a hard-coded single-user authorization check: `getCurrentUser()` rejects any authenticated user whose ID differs from `AUTHORIZED_USER_ID` in `audit/config.js`. Therefore, the current workbench is not yet a field-officer multi-user capture application.

**This is a Phase 0 blocker for direct field-team capture.** Before enabling field staff, decide and implement a controlled user model for the dedicated audit Supabase project:

- authorised users and active/inactive status;
- roles such as submitter, reviewer and administrator;
- field/project assignment scope;
- server-side authorization and RLS for observation rows, review rows and storage objects;
- audit trail for role and assignment changes.

Do not simply remove the `AUTHORIZED_USER_ID` check or rely on client-side role controls. The existing single-admin flow must continue to work until the replacement authorization model is tested. If the first pilot remains administrator-only, the UI can still be built and tested with synthetic observations, but it must not be represented as ready for field-team use.

## 3. Navigation and screens

Add one main navigation item: **Field Observations**.

### 3.1 Observation register

A searchable register with filters for:

- Project
- Field code
- Observation date range
- Observation category
- Submitted by
- Review status
- Evidence attachment presence

Each row shows observation reference, field, observation time, category, submitter, location-capture status, attachment count and review status.

### 3.2 Capture an observation

A guided form with these fields:

**Required**
- Registered field
- Observation date and time (capture timestamp stored separately)
- Observation category
- What was observed (plain-language narrative)
- Observer identity from authenticated session
- Source type: direct field observation / farmer-reported / record-derived / imported historical record
- Confirmation that the entry is accurate to the observer's knowledge

**Optional, where available**
- Crop stage
- Water condition: standing water / saturated / moist / visibly dry / not assessed
- Drainage activity: observed / farmer-reported / not observed / unknown
- Drainage method or description (free text; no assumed controlled vocabulary)
- Water-level measurement and unit
- Soil-moisture / VWC measurement, value, unit, instrument and method
- Rainfall amount, period and source
- Irrigation or other water-management activity
- GPS coordinates and reported GPS accuracy
- Photos, video, documents and voice note
- Related activity or external reference
- Observer notes

Do not make drainage activity a mandatory answer. “Not observed” and “unknown” must remain distinct.

### 3.3 Observation detail

Show the submitted record, original attachments, provenance, location map, any correction/supersession history and review history. Display satellite observations in a separate panel by date; do not merge or overwrite the original field observation.

### 3.4 Review queue

Reviewer actions:
- Accept as recorded
- Return for clarification
- Flag discrepancy
- Mark duplicate
- Reject with reason

Review is an assessment of the submitted record's completeness and consistency, not proof that the reported event occurred. The reviewer must not edit the observer's original narrative.

## 4. Observation categories

Use a controlled category list with an “Other” option:

- Field water condition
- Drainage / water removal activity
- Irrigation / water addition
- Rainfall / weather observation
- Soil moisture / VWC measurement
- Crop stage / crop condition
- Field visit / inspection
- Farmer statement
- Photograph / document evidence only
- Other

Store both the stable category code and the displayed label so future label changes do not rewrite historical records.

## 5. Data model proposal

Names below are conceptual until checked against the dedicated audit database's actual conventions.

### 5.1 `audit_field_observations`

- `id` UUID primary key
- `field_id` FK to `audit_fields.id`
- `project_id` nullable FK to `audit_projects.id` (must be consistent with field's project)
- `observation_ref` unique human-readable reference
- `observed_at` timestamptz — when the field event/condition was observed
- `recorded_at` timestamptz — server-side record creation time
- `category_code`
- `source_type`
- `narrative`
- `crop_stage` nullable
- `water_condition` nullable
- `drainage_activity_status` nullable
- `drainage_description` nullable
- `water_level_value`, `water_level_unit`
- `soil_moisture_value`, `soil_moisture_unit`, `soil_moisture_method`, `instrument_reference`
- `rainfall_value`, `rainfall_unit`, `rainfall_period_start`, `rainfall_period_end`, `rainfall_source`
- `latitude`, `longitude`, `gps_accuracy_m`, `location_capture_method`
- `submitted_by` authenticated user ID
- `entry_channel` (web / mobile / import)
- `historical_import_batch_id` nullable
- `supersedes_observation_id` nullable self-reference for a correction/new version
- `created_at` server timestamp

Original submissions should be append-only. A correction creates a new linked record; it does not silently alter the original.

### 5.2 `audit_observation_attachments`

- `id` UUID
- `observation_id` FK
- `storage_path` private object path
- `original_filename`, `mime_type`, `file_size_bytes`
- `sha256`
- `captured_at` nullable (EXIF/device metadata is untrusted until checked)
- `uploaded_at` server timestamp
- `uploaded_by`
- `attachment_type` (photo / video / document / audio)
- `metadata` JSONB for extracted metadata, with extraction method and status

Never modify an uploaded original. Derived thumbnails, OCR text or transcriptions are separate derived assets linked to the original hash.

### 5.3 `audit_observation_reviews`

- `id`, `observation_id`
- `review_status` (pending / accepted_as_recorded / clarification_requested / discrepancy_flagged / duplicate / rejected)
- `reviewer_id`, `reviewed_at`
- `reason_code`, `reviewer_notes`
- `related_observation_id` nullable

Review history is append-only. A later review creates a new review event.

### 5.4 `audit_observation_import_batches`

- `id`, source filename, source SHA-256, source file path
- `imported_by`, `imported_at`
- `source_description`
- `row_count_total`, `row_count_imported`, `row_count_rejected`
- `mapping_version`, `import_status`
- `import_notes`

A staging table should retain original row payloads and row-level validation errors before records are promoted into the observation register.

### 5.5 Audit events

Every create, attachment upload, review, import, correction and export should create an audit event with actor, timestamp, entity, action and relevant metadata. Avoid storing secrets or unnecessary personal data in event payloads.

## 6. Provenance and evidence classifications

Every value must be identifiable as one of:

- Directly observed by field staff
- Reported by farmer / grower
- Transcribed from a source document
- Imported from historical register
- Device / GPS metadata
- Satellite-derived
- AI-extracted or AI-generated
- Reviewer assessment
- Not supplied / unknown

Do not convert farmer-reported activity into directly observed activity. Do not convert an AI-extracted date or GPS EXIF field into a verified fact.

For each attachment preserve original bytes, filename, upload timestamp, uploader and SHA-256. Record EXIF/OCR/transcription output as derived metadata with its own method/version and confidence, not as original source content.

## 7. Evidence correlation with satellite records

A separate **Evidence Timeline** should display:

- Sentinel-1 actual acquisition timestamps and VV/VH measurements.
- Sentinel-2 P5D aggregation intervals (clearly labelled as intervals, not scene timestamps).
- Field observation timestamps.
- Attachment capture timestamps where available and clearly distinguished from upload time.
- Rainfall or water-level records only when a source is actually connected.

The user may select a candidate radar transition and see nearby field observations within a configurable time window. The interface must show the exact date/time difference and the source of each item.

Do not label a field observation as “corroborating” solely because it is temporally close. Use neutral wording such as **temporally associated evidence — review required**. Conflicts and missing evidence must be visible.

## 8. Historical data consolidation workflow

Historical Damrudhi records can be imported in controlled batches after they are collected.

1. Upload original Excel/CSV and supporting files.
2. Preserve the original workbook/file and calculate SHA-256.
3. Create an import batch; do not immediately write rows to the live register.
4. Preview sheets, headers, row counts and candidate field references.
5. Map source columns to the canonical observation fields.
6. Flag ambiguous dates, units, field IDs, duplicate rows and missing values.
7. Require human confirmation for field matching and any ambiguous mapping.
8. Import valid rows with source file, sheet name and source row number retained.
9. Retain rejected rows and reasons for remediation.
10. Generate a batch reconciliation report.

AI may suggest mappings or extract text, but it must not silently invent missing dates, units, field identities, GPS coordinates or drainage status.

## 9. Security, privacy and retention

- Reuse the authenticated audit workspace only after verifying its current authorization model.
- Enforce field/project access on the server/database, not only by hiding UI controls.
- Keep attachments in private storage; use short-lived signed URLs for viewing.
- Validate file type, size and content; do not trust browser-provided MIME type alone.
- Apply RLS to every new table and storage policy to every new object path.
- Record consent/authority for submitting farmer images and personal data.
- Define retention, correction, export and deletion rules before production use. Do not automatically extend the existing KML-specific non-withdrawal terms to photographs, audio or personal data.
- Do not expose farmer names or sensitive personal information in public URLs or report filenames.

## 10. PDF report integration

Add report sections:

1. Field and boundary identity (existing)
2. Satellite observation summary (existing)
3. Field observations in chronological order
4. Attachment register with file hash and metadata provenance
5. Evidence timeline around each candidate transition
6. Conflicts, gaps and unresolved questions
7. Reviewer notes and review status
8. Explicit limitations and independent auditor assessment

Separate:
- submitted observation
- attachment metadata
- machine-extracted metadata
- satellite observation
- reviewer assessment

The report must not call a candidate event “confirmed drainage” based solely on satellite signatures or a farmer-reported statement.

## 11. Delivery phases

### Phase 0 — Schema and governance verification
- Inspect dedicated audit Supabase tables, RLS, storage policies and edge functions.
- Confirm project/field relationships and authenticated user model.
- Agree file types, maximum sizes, consent and retention.
- Produce a migration plan with rollback strategy.

### Phase 1 — Prospective capture MVP
- Field Observations navigation.
- Observation capture and register.
- Private attachment upload with SHA-256.
- Append-only audit history and review workflow.
- Field-level access enforcement.
- No AI interpretation.

### Phase 2 — Timeline and PDF
- Link observations to the registered field.
- Display satellite and field evidence as separate tracks.
- Add observation and attachment sections to PDF.
- Add evidence completeness checks.

### Phase 3 — Historical import
- Staging, column mapping, row validation and reconciliation.
- Import Damrudhi historical records only after source files are assembled.
- Preserve row-level provenance and rejected rows.

### Phase 4 — Assisted extraction
- OCR and voice transcription as optional draft assistance.
- Human confirmation required before extracted content becomes a submitted observation.
- No automated event confirmation.

## 12. Acceptance criteria for Phase 1

- A signed-in authorised user can create an observation for an existing registered field.
- The observation stores event time separately from server record time.
- “Not observed” and “unknown” are distinct states.
- Original attachments are stored privately and have a verifiable SHA-256.
- A correction does not overwrite the original record.
- A reviewer can add an independent review event without changing the submitter's entry.
- Users outside the authorised scope cannot read or upload records or attachments.
- All records can be traced to actor, field, timestamp and source.
- Existing KML registration and Sentinel extraction continue to work unchanged.
- No screen or report claims that satellite or submitted field observations independently prove methodology compliance or carbon-credit eligibility.

## 13. Decisions required before implementation

The following are deliberately unresolved and should be confirmed with the project owner:

1. Is Damrudhi the exact project name/reference already registered in the current project register, or is this a field/cluster label?
2. Which field roles may submit observations, and who may review/approve them?
3. Should photo capture be mobile-first with offline queueing in the first release, or is desktop upload sufficient for the pilot?
4. Which measurement units and instruments are actually used in the field? Do not impose VWC or water-level thresholds until the measurement protocol is supplied.
5. What consent, retention and withdrawal policy applies to farmer photographs, voice recordings and personal information?

**Recommended first implementation:** Phase 0 followed by Phase 1. Do not start with AI scoring or alter the current radar event classifier until field protocols and sufficient labelled observations exist.
