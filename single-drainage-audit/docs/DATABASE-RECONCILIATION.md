# Standalone database reconciliation

**Supabase project:** sixohrerrhocotvlnzaq  
**Observed state:** ACTIVE_HEALTHY, PostgreSQL 17  
**Inspection date:** 29 November 2026

## Applied migration history observed

The project reported 18 pre-existing migrations. One additional migration was then applied and verified, bringing the observed total to 19:

- 20261129093041 create_single_admin_authorization
- 20261129093705 lock_admin_identity_and_private_audit_storage
- 20261129100336 create_single_drainage_audit_evidence_schema
- 20261129100444 protect_audit_record_deletion_and_run_ingestion
- 20261129100759 tighten_audit_table_grants_and_fk_indexes
- 20261129100846 register_methodology_and_environmental_data_sources
- 20261129101501 enable_postgis_and_validate_audit_boundary_geometry
- 20261129101551 limit_private_audit_evidence_bucket
- 20261129101744 add_rainfall_temporal_support_and_correct_chirps_metadata
- 20261129101959 log_field_and_run_status_changes
- 20261129102516 add_findings_quality_sensitivity_and_location_evidence_tables
- 20261129102540 guard_findings_and_index_location_evidence
- 20261129102605 validate_and_apply_location_check_results
- 20261129102629 add_project_level_methodology_and_vcs_transition_register
- 20261129102654 freeze_project_context_in_audit_runs
- 20261129102808 add_model_registry_and_validation_evidence
- 20261129102933 enforce_model_validation_status_for_audit_runs
- 20261129102956 extend_exports_for_vvb_evidence_packages
- 20261129103123 index_model_and_project_methodology_foreign_keys
- 20261129105717 create_audit_field_boundary_ingestion_rpc

Note: the tool reported 18 entries in its migration history; the list above contains the observed names and versions. Re-check the list before any migration operation.

## Observed public audit tables

audit_annotations, audit_boundaries, audit_configs, audit_event_log, audit_exports, audit_fields, audit_findings, audit_location_checks, audit_methodology_refs, audit_model_registry, audit_model_validation_runs, audit_observations, audit_projects, audit_quality_checks, audit_rainfall, audit_runs, audit_sensitivity_results, audit_source_registry.

## Observed evidence storage

- Bucket: audit-evidence
- Public: false
- Maximum object size: 26,214,400 bytes (25 MiB)
- Allowed types include KML, KMZ, ZIP, XML, JSON, CSV, PDF, DOCX and XLSX.

## Observed reference data

- 3 methodology/program references, marked REFERENCE_ONLY.
- 8 source registry entries, including Sentinel-1, Sentinel-2, CHIRPS v3, GPM IMERG, Survey of India and LGD.
- 2 configurations, both marked VALIDATION_ONLY.
- 1 model registry record, status SYNTHETIC_TESTED.
- 1 validation record, status SYNTHETIC_TEST_ONLY, with WH-SYN-026 regression metrics.

## Observed empty operational tables

At the time of inspection, estimated row counts were zero for audit_fields, audit_boundaries, audit_observations, audit_runs, audit_findings, audit_quality_checks, audit_rainfall, audit_sensitivity_results, audit_location_checks, audit_projects, audit_exports, audit_annotations and audit_event_log. These were PostgreSQL planner estimates, not an exact count query.

## KML ingestion RPC

An additive migration created public.create_audit_field_with_boundary. It is SECURITY INVOKER, uses an empty search_path, checks audit_private.is_authorized_admin(), requires a lowercase 64-character SHA-256, accepts only GeoJSON Polygon/MultiPolygon, inserts the field and boundary in one database transaction, and grants EXECUTE only to authenticated (plus owner/service roles). The existing PostGIS BEFORE trigger validates polygon topology and calculates geometry metadata. The RPC was applied to the standalone project and its definition/privileges were inspected. A runtime positive/negative authenticated-session test has not yet been performed.

## Access controls

- RLS was enabled on the public audit tables.
- Policies were scoped to authenticated users and the private single-administrator authorization function.
- The evidence bucket was private.
- The authorized user record existed and email confirmation was populated.
- A security advisor warning remains: leaked-password protection is disabled.
- Signup/anonymous-auth settings and live positive/negative client-session access tests have not been independently verified.

## Migration-source warning

The main repository's current migration directory does not contain this standalone project's 18 migration files. A generated TypeScript schema snapshot is included at src/database.types.ts, but this is not a substitute for migration SQL. Before any further DDL, reconstruct and review the exact migration source from the applied history, then store the canonical SQL in version control. Do not reapply or recreate the existing schema blindly.
