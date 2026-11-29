# SageHarvest — Seed Production Monitor
## Platform Solution Architecture v2.0

Status: design baseline prepared from the approved AI Crop Monitoring Platform PRS v1.0 and an inspection of the current repository and connected Supabase project on 29 November 2026.

This document is a target architecture, not a claim that every described capability is already implemented or production-certified. Implementation status is recorded separately in the delivery roadmap.

## 1. Product definition

SageHarvest — Seed Production Monitor is a multi-company seed-production operations platform. It connects leadership planning, target allocation, parent-seed distribution, grower onboarding, field execution, inspections, production, lot genealogy, quality, satellite/weather intelligence and climate evidence.

The system should capture operational information once, retain its source and history, and reuse it across workflow, analytics, traceability and audit evidence.

### Product principles

1. Operational workflow before disconnected analytics.
2. One canonical field and season identity across all modules.
3. Tenant and geographic authorization enforced by the backend, never by UI visibility alone.
4. Satellite and weather signals are supporting evidence, not automatic proof of field activity, disease, genetic purity, drainage or compliance.
5. Preserve original records and source documents; never silently overwrite reported values with derived values.
6. Distinguish reported, measured, imported, provider-derived, model-derived and human-verified values.
7. AI recommendations are explainable and advisory; consequential decisions require an authorized human.
8. Keep the field experience mobile-first and usable with unreliable connectivity.
9. Build incrementally on the existing application and database; do not replace functioning modules without a tested migration path.
10. Treat public GitHub Pages content as a demonstration only. Real company data must remain behind authenticated services and private storage.

## 2. Current implementation baseline

The repository is a static HTML/CSS/JavaScript application with a separate company Beta workspace under beta/. The current backend is Supabase PostgreSQL 17 with PostGIS, Supabase Auth, RLS, storage and Edge Functions.

Observed in the connected project on 29 November 2026:
- Core company, membership, geography, grower, crop, hybrid, field and boundary entities exist.
- Production, inspection, activity, evidence, harvest, processing, quality, satellite, weather, AI prediction, import and traceability tables exist in the schema.
- The database has 36 recorded migrations at the time of inspection.
- RLS is enabled on the listed public tables.
- Existing records include one company, five company memberships, 51 growers and 51 fields; separate Beta field records and environmental evidence tables also contain records.
- Existing application navigation includes Overview, Planning & allocation, Farmer & field roster, Inspections, Production & lots, Reports, GPS Boundary Intelligence, Sentinel-1 Backscatter, a Google + Sentinel-2 viewer, VM0051 audit register and Soil moisture.
- The field-officer experience and several intelligence workbenches are already represented in the repository.

These observations do not prove that every table is connected to the user interface, every workflow is end-to-end, or that the platform is ready for production release.

## 3. Target logical architecture

### Client layer
- Management web application: planning, allocations, master data, oversight, reports, traceability and intelligence.
- Field-officer mobile web/PWA: assigned work, GPS capture, six-stage inspections, evidence and harvest entry.
- Future native Android client only if offline/device requirements cannot be met adequately by the PWA.
- Auditor/read-only workspace: controlled access to evidence packages and review history.

### Application and service layer
- Supabase Auth for identity and sessions.
- PostgreSQL/PostGIS as the authoritative transactional and geospatial store.
- Row Level Security for tenant, role and geographic authorization.
- Supabase Storage private buckets for original uploads, KML, photographs, inspection evidence and generated reports.
- Edge Functions or equivalent trusted server-side services for privileged workflows, integrations, provider credentials, scheduled jobs and AI orchestration.
- A job/queue pattern for long-running satellite retrieval, document processing, exports and model execution. Do not hold browser requests open for long-running jobs.
- API contracts versioned independently of user-interface screens.

### Intelligence and integration layer
- Sentinel-1 SAR and Sentinel-2 optical observation ingestion.
- Weather forecast and historical weather/reanalysis adapters.
- Geospatial preprocessing using saved field polygons and explicit CRS/geometry validation.
- Deterministic rules engine for workflow gates and explainable operational exceptions.
- Model services for crop-stage, risk and yield prediction only after suitable data and validation.
- ERP/SAP, SATHI, laboratory, processing equipment and ANVORA connectors only when supported by confirmed interfaces and credentials.

### Data layer
- PostgreSQL relational tables for canonical business entities and workflow state.
- PostGIS geometries for fields, boundaries and spatial relationships.
- JSONB only for versioned form payloads and provider-specific metadata that do not need to be core relational columns.
- Private object storage for source files and evidence.
- Time-stamped observation tables for satellite and weather series.
- Model registry/version metadata and prediction/outcome records.
- Append-oriented audit events for material state transitions.

## 4. Domain model and canonical relationships

The canonical operational hierarchy is:

Company → Geography → Season → Production Plan → Target Allocation → Parent Seed Lot/Distribution → Grower → Seasonal Field → Field Assignment → Boundary Version → Inspection/Activity/Evidence → Harvest Lot → Processing Lot → Quality Result → Packing Lot → Final Seed Lot → Dispatch.

### Master and authorization entities
- companies: tenant root.
- company_memberships: authenticated user, company, role, status and optional organizational scope.
- geographies: state, district, territory and village/cluster hierarchy.
- user_geography_access: explicit permitted geography where applicable.
- growers: company-scoped grower identity and approved business attributes.
- crops and hybrids: company-controlled crop/hybrid masters.
- crop_seasons / field_seasons: season and field-season relationship.
- fields: canonical company-scoped field identity, grower, geography, declared area and crop/hybrid context.
- field_assignments: assignment history to field officers and territory managers.

### Planning and parent-seed entities
- production_plans: versioned leadership-approved plan with season, crop, hybrid, scope, planned area, productivity, volume, source and approval state.
- target_allocations: allocated target by manager/geography, preserving original target, allocation, balance and revision history.
- parent_seed_lots: parent identity, crop/hybrid, parent type, lot number, source and quality context.
- parent_seed_allocations / distributions: planned, issued, dispatched and received quantities as separate states and transactions.

### Field execution and evidence entities
- field_boundary_versions: immutable boundary versions with geometry, area, method, source file, hash, capture accuracy, actor and timestamp.
- inspection_stage_templates / inspection_checklist_templates: configurable stage definitions and versioned field definitions.
- inspections / inspection_responses: stage instance, field-season, assigned officer, status, form version, submitted values and timestamps.
- farm_activities / activity_inputs / activity_approvals: activity and input records with quantities, units, evidence and review.
- evidence_records / evidence_links / attachments: original evidence metadata and links to business claims.
- audit_events: actor, company, action, entity reference, before/after metadata and event time.

### Production, quality and genealogy entities
- harvest_lots: field/season-derived harvest and quantity.
- processing_lots: processing run and input/output quantities.
- lot_transformations, lot_transformation_inputs and lot_transformation_outputs: explicit many-to-many genealogy across mixing, splitting and reprocessing.
- quality_tests / quality_test_results / quality_standards: test execution, measured values, units, standard version and outcome.
- packing_lots / final_seed_lots: packing and final lot identity.
- dispatch records: destination, quantity, date, challan/STN and shipment references where supported.

### Intelligence and climate entities
- satellite_observations: field, sensor, acquisition, processing version, quality flags and metrics.
- weather_observations: field/grid match, provider, forecast or observed classification, issue time, valid period and variables.
- ai_model_versions: model identity, training data window, feature contract, version, evaluation and approval state.
- ai_predictions / ai_prediction_outcomes: prediction, uncertainty, inputs, human review and subsequent actual.
- recommendations: recommendation text/code, reasons, evidence links, owner, due date and disposition.
- climate_evidence_links: claim-to-evidence relationship and evidence classification.

### Import and integration entities
- data_import_batches, data_import_mappings and data_validation_issues: original upload, mapping version, row status, source values and errors.
- integration_events and sync_operations: idempotency key, direction, provider, request/result status, retry metadata and timestamps.

The live schema already contains many corresponding entities. Before adding a new table, compare the proposed function with the existing table, migration history and in-flight branches. Extend the canonical model rather than creating duplicate concepts.

## 5. Business workflow and state transitions

### Planning-to-field execution
1. Production Manager records a versioned leadership plan.
2. Authorized approver approves and releases the plan.
3. Targets are allocated to Territory Managers; over-allocation and unallocated balances remain visible.
4. Territory Managers plan parent-seed requirements and record parent lots and movements.
5. Authorized user imports the grower/field list. Original file and batch metadata are retained.
6. Import preview identifies duplicates, missing fields, invalid units, unmatched masters and assignment errors.
7. Production Manager reviews and routes valid records.
8. Territory Managers assign fields to Field Officers.
9. Field Officers verify assigned field identity and capture a boundary using GPS walk or approved KML upload.
10. Six crop-configured inspection stages are completed in order. Draft, submitted, review-required and approved are distinct states.
11. Harvest creates harvest-lot records; processing and quality workflows create explicit lot transformations and results.
12. Packing and dispatch complete forward and reverse genealogy.

### Workflow controls
- A draft never unlocks the next inspection stage.
- The backend validates stage progression and authorized transitions.
- A boundary correction creates a new version; it does not overwrite the original.
- Declared, GPS-measured and satellite-derived area remain separate values with provenance.
- Parent seed planned, issued, dispatched and received quantities remain separate.
- A plan's approved volume is never silently replaced by area × productivity.
- Missing data is shown as missing, not interpreted as zero or healthy.
- Corrections are recorded as new events or versions, with the prior value retained.

## 6. Screen-by-screen information architecture

### Management workspace
1. Overview
   - Plan vs actual area and production.
   - Allocation status and unallocated balance.
   - Grower/field onboarding status.
   - Inspection progress by stage.
   - Priority exceptions and overdue actions.
   - Forecast cards only where validated model output exists.
2. Planning & allocation
   - Leadership plans and approval versions.
   - Crop/hybrid/season planning.
   - Territory allocation and reconciliation.
   - Parent-seed requirement and distribution oversight.
3. Farmer & field roster
   - Grower master and seasonal field list.
   - Bulk Excel/CSV import, mapping, validation and review.
   - Assignment to territory and field officer.
   - Declared area, measured area, boundary versions and variance.
   - Parent-seed lot references.
4. Inspections
   - Six-stage progress board.
   - Stage submissions, evidence and review queue.
   - Isolation and other rule flags requiring human review.
   - Corrective action, owner, due date and closure evidence.
5. Production & lots
   - Harvest planning and actuals.
   - Harvest and processing lots.
   - Quantity reconciliation and transformations.
   - Quality tests, packing and final seed lots.
   - Forward/reverse genealogy and dispatch references.
6. Reports
   - Grower, field, hybrid, season, territory and state summaries.
   - Target vs actual and variance.
   - Inspection completion and exception aging.
   - Yield and production outlook with model/version disclosure.
   - Exportable reports with source and generation metadata.
7. GPS Boundary Intelligence
   - Field map and boundary history.
   - KML upload review and polygon validation.
   - GPS track quality, area and perimeter.
   - Declared vs measured area comparison.
8. Satellite Intelligence
   - Field selector and observation timeline.
   - Sentinel-1 VV/VH and Sentinel-2 indices where available.
   - Acquisition date, sensor, cloud/coverage quality and processing version.
   - Spatial/temporal anomalies with explicit uncertainty.
9. Weather & Crop Intelligence
   - Field-specific forecast and observed weather.
   - Provider, issue time, valid period and spatial match.
   - Stage-aware alerts only when agronomy-reviewed rules are configured.
10. Soil Moisture
    - Ground-reference observations, sensor/model source, field average and coverage.
    - Calibration and validation metrics.
    - Explicit distinction between field-average estimate and pixel/area fraction.
11. Climate Evidence / ANVORA
    - Claim register, source evidence, provenance class and completeness.
    - Evidence export and reviewer trail.
    - No automatic compliance assertion from satellite signal alone.
12. Administration
    - Company, users, memberships and geographic scope.
    - Crop/hybrid masters, season, inspection templates and quality standards.
    - Import mappings, integrations and audit logs.

### Field-officer mobile workspace
Persistent primary navigation:
- Today: assigned work, due inspections, priority follow-ups and route suggestions.
- Fields: assigned grower/field selection, field summary and boundary status.
- Inspections: six-stage navigator, stage forms, draft/submission state and evidence capture.
- Ask Ram: contextual help and conversational assistant. Voice and AI services remain unavailable until securely connected and tested.
- More: satellite observation report, completed-season summary, sync status, help and account.

Field flow:
Sign in → assigned farmer/field → verify identity → GPS boundary capture or review → select current inspection stage → answer conditional questions → attach evidence → save draft or submit → manager review/corrective action → next stage unlock only after approved workflow condition → harvest and final summary.

### Auditor/read-only workspace
- Authorized evidence package list.
- Claim and evidence graph.
- Source document, timestamp, location, processing/model version and reviewer.
- Corrections and audit trail.
- Downloadable report with clear limitations and scope.

## 7. Recommended technology baseline

Preserve the current static HTML/CSS/JavaScript application during the current beta. Do not introduce a wholesale frontend framework migration as a prerequisite.

| Concern | Recommended baseline | Reason |
|---|---|---|
| Management UI | Existing HTML/CSS/JavaScript app | Protect existing workflows and reduce rewrite risk |
| Field UI | Existing mobile-first web/PWA path | Reuse same identity and API contracts |
| Authentication | Supabase Auth | Already integrated in the beta |
| Transactional database | Supabase PostgreSQL 17 | Existing connected project |
| Spatial data | PostGIS | Existing geometry and boundary workflows |
| Authorization | PostgreSQL RLS + server-side role checks | Tenant and geographic isolation |
| File storage | Supabase private Storage buckets | Preserve original KML, documents and evidence |
| Server-side workflows | Supabase Edge Functions / trusted services | Keep privileged keys and integrations out of clients |
| Long-running processing | Asynchronous job/queue pattern | Satellite, document and model jobs can outlive web requests |
| Satellite | Sentinel-1 SAR and Sentinel-2 optical first | Existing work and satellite-first product direction |
| Weather | Provider adapter with source/freshness metadata | Avoid coupling screens to one provider |
| AI/ML | Versioned model services and deterministic rules | Separate predictions from workflow rules |
| Testing | Existing GitHub Actions + database contract/security tests | Reuse current CI foundation |
| Hosting | Current static hosting for demo; secured application hosting for live use | Public Pages must not host real company data |

Specific provider, cloud-host and mobile packaging choices should be made only after usage, cost, latency, data residency and service-level requirements are confirmed. Do not create new paid infrastructure without owner approval.

## 8. Security, privacy and governance

- Every tenant-owned row has a company ownership path and RLS policy.
- Geographic access is enforced on the server for field and territory users.
- Client-supplied company IDs, role labels or hidden navigation are not authorization.
- Never expose service-role or secret keys in browser bundles.
- Private buckets require tenant-scoped Storage policies.
- Sensitive farmer personal and financial data is minimized, masked and restricted to authorized roles.
- Audit sensitive reads where required and all material writes/status changes.
- Use idempotency for uploads and integrations.
- Use short-lived signed URLs for private files.
- Record model version, input snapshot, source date, confidence/uncertainty and human disposition.
- Separate synthetic demo data from real company records.
- Test positive and negative access across two companies, multiple territories and all roles before production use.

## 9. Non-functional requirements

- Reliability: safe retries, idempotent writes, observable job status and recoverable sync.
- Offline: queue field submissions locally with explicit pending/synced/conflict states; never claim a pending item is server-saved.
- Performance: paginated roster and time-series queries; spatial indexes for boundary lookups; avoid loading all records into the browser.
- Auditability: source, actor, timestamp, version and correction history for material data.
- Accessibility: large touch targets, clear labels, keyboard access in management UI and readable field forms.
- Localization: separate translated labels from stable field keys and canonical units.
- Observability: structured logs with correlation IDs, without personal or sensitive field data.
- Backup/recovery: tested database and object-storage recovery before production go-live.

## 10. Architecture decisions still requiring validation

- Exact expected users, concurrent sessions, data volumes and uptime target beyond the currently recorded small beta.
- Hosting and cost model for asynchronous satellite processing and model workloads.
- Approved integration contracts for SAP, SATHI, laboratory, processing equipment and ANVORA.
- Offline conflict policy and device/browser support matrix.
- Customer-specific data retention, privacy and data residency requirements.
- Crop-specific inspection and quality standards.
- Whether the existing beta schema should be extended or a separate production schema boundary is needed for future customer rollout.

## 11. Release principle

A capability is called operational only after the complete path is implemented and verified: authenticated user → authorized request → persisted data → observable result → audit evidence → tested recovery/error path. A screen, schema table, draft pull request or successful deployment by itself is not end-to-end acceptance.
